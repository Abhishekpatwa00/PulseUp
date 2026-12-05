import { Worker } from "bullmq";
import { connection } from "./redis.ts";
import { supabase } from "./supabase.ts";
import { notifyUser } from "./alerts.ts";

interface PingJobData {
  url: string;
  monitorId: string;
}

function formatDuration(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

const worker = new Worker<PingJobData>(
  "ping-queue",
  async (job) => {
    const { url, monitorId } = job.data;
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

    // 3. Read previous monitor state (include user_id and url for alerts)
    const { data: monitor, error: fetchError } = await supabase
      .from("monitors")
      .select("user_id, name, url, consecutive_failures")
      .eq("id", monitorId)
      .single();

    if (fetchError || !monitor) {
      console.error(`Monitor lookup failed for ${monitorId}:`, fetchError?.message);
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
      console.error(`Monitor update failed for ${monitorId}:`, updateError.message);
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
            downtimeSeconds !== null ? formatDuration(downtimeSeconds) : undefined,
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
  console.log(`Job ${job.id} completed`);
});

worker.on("failed", (job, err) => {
  console.error(`Job ${job?.id} failed:`, err.message);
});

worker.on("error", (err) => {
  console.error("Worker error:", err);
});

console.log("Worker is running and listening to ping-queue...");
