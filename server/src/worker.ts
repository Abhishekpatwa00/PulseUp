import { Queue, Worker } from "bullmq";
import { connection } from "./redis.ts";
import { supabase } from "./supabase.ts";
import { notifyUser } from "./alerts.ts";

interface PingJobData {
  url: string;
  monitorId: string;
}

const HEARTBEATS_DASHBOARD_URL = `${(
  process.env.FRONTEND_URL || "https://pulseup.dev"
).replace(/\/$/, "")}/dashboard/heartbeats`;

function formatDuration(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

async function sweepOverdueHeartbeats() {
  const nowIso = new Date().toISOString();

  // Atomically claim overdue UP heartbeats so each outage alerts exactly once
  const { data: overdue, error } = await supabase
    .from("heartbeats")
    .update({
      status: "DOWN",
      updated_at: nowIso,
    })
    .eq("status", "UP")
    .lt("next_expected_at", nowIso)
    .select("id, user_id, name, interval_seconds, grace_seconds");

  if (error) {
    console.error("Heartbeat sweep query failed:", error.message);
    throw error;
  }

  if (!overdue || overdue.length === 0) {
    return;
  }

  for (const hb of overdue) {
    const reason = `Missed expected ping (schedule: every ${formatDuration(
      hb.interval_seconds
    )} + ${formatDuration(hb.grace_seconds)} grace)`;

    // Record the missed deadline in ping history
    const { error: logError } = await supabase.from("heartbeat_pings").insert({
      heartbeat_id: hb.id,
      event_type: "MISSED",
      method: "SWEEPER",
      message: reason,
    });

    if (logError) {
      console.error(
        `Failed to log MISSED event for ${hb.name}:`,
        logError.message
      );
    }

    // Fire DOWN alert across Discord, Email, and Custom Webhook
    try {
      const alertResult = await notifyUser(supabase, hb.user_id, {
        type: "DOWN",
        monitorName: `[Cron] ${hb.name}`,
        monitorUrl: `${HEARTBEATS_DASHBOARD_URL}/${hb.id}`,
        errorMessage: reason,
      });
      console.log(`Cron DOWN alert for ${hb.name}:`, alertResult);
    } catch (alertErr) {
      console.error(
        `Cron DOWN alert failed for ${hb.name}:`,
        alertErr instanceof Error ? alertErr.message : alertErr
      );
    }
  }
}

const worker = new Worker<PingJobData | Record<string, never>>(
  "ping-queue",
  async (job) => {
    // 0. Handle the 30-second cron/heartbeat deadline sweeper
    if (job.name === "sweep-heartbeats") {
      await sweepOverdueHeartbeats();
      return;
    }

    const { url, monitorId } = job.data as PingJobData;
    const startTime = performance.now();

    let status: "UP" | "DOWN" = "DOWN";
    let statusCode: number | null = null;
    let errorMessage: string | null = null;

    // 1. Ping the target URL
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(10000),
      });
      statusCode = response.status;
      status = response.ok ? "UP" : "DOWN";
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : "Unknown error";
    }

    const latencyMs = Math.round(performance.now() - startTime);

    // 2. Save raw ping result to monitor_checks
    const { error: checkError } = await supabase.from("monitor_checks").insert({
      monitor_id: monitorId,
      status,
      status_code: statusCode,
      latency_ms: latencyMs,
      error_message: errorMessage,
    });

    if (checkError) {
      console.error(`DB insert failed for job ${job.id}:`, checkError.message);
      throw checkError;
    }

    // 3. Read previous monitor state
    const { data: monitor, error: fetchError } = await supabase
      .from("monitors")
      .select("user_id, name, url, consecutive_failures")
      .eq("id", monitorId)
      .single();

    if (fetchError || !monitor) {
      console.error(
        `Monitor lookup failed for ${monitorId}:`,
        fetchError?.message
      );
      throw fetchError ?? new Error("Monitor not found");
    }

    const previousFailures = monitor.consecutive_failures ?? 0;
    const nextFailures = status === "UP" ? 0 : previousFailures + 1;

    // 4. Sync latest status and failure count back to monitors
    const { error: updateError } = await supabase
      .from("monitors")
      .update({
        status,
        consecutive_failures: nextFailures,
        last_checked_at: new Date().toISOString(),
      })
      .eq("id", monitorId);

    if (updateError) {
      console.error(
        `Monitor update failed for ${monitorId}:`,
        updateError.message
      );
      throw updateError;
    }

    // 5A. Incident opened (exact 2nd consecutive failure)
    if (status === "DOWN" && nextFailures === 2) {
      const incidentReason =
        errorMessage ?? (statusCode ? `HTTP ${statusCode}` : "Unknown error");

      const { error: incidentInsertError } = await supabase
        .from("incidents")
        .insert({
          monitor_id: monitorId,
          error_message: incidentReason,
        });

      if (incidentInsertError) {
        console.error(
          `Failed to open incident for ${monitorId}:`,
          incidentInsertError.message
        );
      }

      try {
        const alertResult = await notifyUser(supabase, monitor.user_id, {
          type: "DOWN",
          monitorName: monitor.name,
          monitorUrl: monitor.url ?? url,
          statusCode,
          errorMessage: incidentReason,
        });
        console.log(`DOWN alert result for ${monitor.name}:`, alertResult);
      } catch (alertErr) {
        console.error(
          `Down alert failed for ${monitor.name}:`,
          alertErr instanceof Error ? alertErr.message : alertErr
        );
      }
    }

    // 5B. Incident resolved (recovered after 2 or more failures)
    if (status === "UP" && previousFailures >= 2) {
      const resolvedAt = new Date().toISOString();

      const { data: resolvedIncidents, error: resolveError } = await supabase
        .from("incidents")
        .update({ resolved_at: resolvedAt })
        .eq("monitor_id", monitorId)
        .is("resolved_at", null)
        .select("started_at");

      if (resolveError) {
        console.error(
          `Failed to resolve incident for ${monitorId}:`,
          resolveError.message
        );
      }

      const startedAt = resolvedIncidents?.[0]?.started_at;
      const downtimeSeconds = startedAt
        ? Math.max(
            0,
            Math.round(
              (new Date(resolvedAt).getTime() - new Date(startedAt).getTime()) /
                1000
            )
          )
        : null;

      try {
        const alertResult = await notifyUser(supabase, monitor.user_id, {
          type: "RECOVERED",
          monitorName: monitor.name,
          monitorUrl: monitor.url ?? url,
          statusCode,
          downtimeDuration:
            downtimeSeconds !== null
              ? formatDuration(downtimeSeconds)
              : undefined,
        });
        console.log(`RECOVERED alert result for ${monitor.name}:`, alertResult);
      } catch (alertErr) {
        console.error(
          `Recovery alert failed for ${monitor.name}:`,
          alertErr instanceof Error ? alertErr.message : alertErr
        );
      }
    }

    console.log(`Saved check for job ${job.id}:`, {
      url,
      status,
      statusCode,
      latencyMs,
      errorMessage,
      consecutiveFailures: nextFailures,
    });
  },
  {
    connection,
    removeOnComplete: { count: 0 },
    removeOnFail: { count: 50 },
  }
);

worker.on("completed", (job) => {
  if (job.name !== "sweep-heartbeats") {
    console.log(`Job ${job.id} completed`);
  }
});

worker.on("failed", (job, err) => {
  console.error(`Job ${job?.id} (${job?.name}) failed:`, err.message);
});

worker.on("error", (err) => {
  console.error("Worker error:", err);
});

// Register the single 30-second repeatable sweeper job on boot
const pingQueue = new Queue("ping-queue", { connection });

pingQueue
  .add(
    "sweep-heartbeats",
    {},
    {
      repeat: { every: 30_000 },
      removeOnComplete: true,
      removeOnFail: 20,
    }
  )
  .then(() => {
    console.log("Heartbeat 30s sweeper registered on ping-queue");
  })
  .catch((err) => {
    console.error("Failed to register heartbeat sweeper:", err);
  });

console.log("Worker is running and listening to ping-queue...");
