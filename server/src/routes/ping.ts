import { Router, type Request, type Response } from "express";
import { supabase } from "../supabase.ts";
import { notifyUser } from "../alerts.ts";

const router = Router();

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

function extractMessage(req: Request): string | null {
  const fromBody =
    req.body && typeof req.body.message === "string"
      ? req.body.message.trim()
      : "";
  const fromQuery =
    typeof req.query.msg === "string" ? req.query.msg.trim() : "";
  const raw = fromBody || fromQuery;
  return raw ? raw.slice(0, 500) : null;
}

async function handlePing(req: Request, res: Response) {
  try {
    const token =
      typeof req.params.token === "string" ? req.params.token.trim() : "";
    if (!token) {
      return res.status(400).json({ error: "Missing heartbeat token" });
    }

    const { data: heartbeat, error: fetchError } = await supabase
      .from("heartbeats")
      .select(
        "id, user_id, name, interval_seconds, grace_seconds, status, next_expected_at"
      )
      .eq("token", token)
      .maybeSingle();

    if (fetchError) {
      console.error("Ping lookup error:", fetchError);
      return res.status(500).json({ error: "Failed to process ping" });
    }
    if (!heartbeat) {
      return res.status(404).json({ error: "Heartbeat not found" });
    }
    if (heartbeat.status === "PAUSED") {
      return res.status(200).json({ ok: true, status: "PAUSED", ignored: true });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const nextExpectedIso = new Date(
      nowMs + (heartbeat.interval_seconds + heartbeat.grace_seconds) * 1000
    ).toISOString();

    const { error: updateError } = await supabase
      .from("heartbeats")
      .update({
        status: "UP",
        last_ping_at: nowIso,
        next_expected_at: nextExpectedIso,
        updated_at: nowIso,
      })
      .eq("id", heartbeat.id);

    if (updateError) {
      console.error("Ping update error:", updateError);
      return res.status(500).json({ error: "Failed to record ping" });
    }

    await supabase.from("heartbeat_pings").insert({
      heartbeat_id: heartbeat.id,
      event_type: "PING",
      method: req.method,
      user_agent: req.get("user-agent")?.slice(0, 200) ?? null,
      message: extractMessage(req),
    });

    if (heartbeat.status === "DOWN") {
      const missedAtMs = heartbeat.next_expected_at
        ? new Date(heartbeat.next_expected_at).getTime()
        : null;
      const overdueSeconds = missedAtMs
        ? Math.max(0, Math.round((nowMs - missedAtMs) / 1000))
        : null;

      try {
        await notifyUser(supabase, heartbeat.user_id, {
          type: "RECOVERED",
          monitorName: `[Cron] ${heartbeat.name}`,
          monitorUrl: `${HEARTBEATS_DASHBOARD_URL}/${heartbeat.id}`,
          downtimeDuration:
            overdueSeconds !== null
              ? formatDuration(overdueSeconds)
              : undefined,
        });
      } catch (alertErr) {
        console.error("Cron recovery alert failed:", alertErr);
      }
    }

    return res.status(200).json({
      ok: true,
      status: "UP",
      last_ping_at: nowIso,
      next_expected_at: nextExpectedIso,
    });
  } catch (err) {
    console.error("Ping handler crash:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

async function handleFail(req: Request, res: Response) {
  try {
    const token =
      typeof req.params.token === "string" ? req.params.token.trim() : "";
    if (!token) {
      return res.status(400).json({ error: "Missing heartbeat token" });
    }

    const { data: heartbeat, error: fetchError } = await supabase
      .from("heartbeats")
      .select("id, user_id, name, status")
      .eq("token", token)
      .maybeSingle();

    if (fetchError) {
      return res.status(500).json({ error: "Failed to process failure ping" });
    }
    if (!heartbeat) {
      return res.status(404).json({ error: "Heartbeat not found" });
    }
    if (heartbeat.status === "PAUSED") {
      return res.status(200).json({ ok: true, status: "PAUSED", ignored: true });
    }

    const nowIso = new Date().toISOString();
    const failMessage = extractMessage(req) ?? "Job explicitly reported failure";

    const { error: updateError } = await supabase
      .from("heartbeats")
      .update({
        status: "DOWN",
        next_expected_at: null,
        updated_at: nowIso,
      })
      .eq("id", heartbeat.id);

    if (updateError) {
      return res.status(500).json({ error: "Failed to record failure" });
    }

    await supabase.from("heartbeat_pings").insert({
      heartbeat_id: heartbeat.id,
      event_type: "FAIL",
      method: req.method,
      user_agent: req.get("user-agent")?.slice(0, 200) ?? null,
      message: failMessage,
    });

    // Only alert if it wasn't already marked DOWN
    if (heartbeat.status !== "DOWN") {
      try {
        await notifyUser(supabase, heartbeat.user_id, {
          type: "DOWN",
          monitorName: `[Cron] ${heartbeat.name}`,
          monitorUrl: `${HEARTBEATS_DASHBOARD_URL}/${heartbeat.id}`,
          errorMessage: failMessage,
        });
      } catch (alertErr) {
        console.error("Cron fail alert error:", alertErr);
      }
    }

    return res.status(200).json({ ok: true, status: "DOWN", recorded: "FAIL" });
  } catch (err) {
    console.error("Fail handler crash:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

router.get("/:token/fail", handleFail);
router.post("/:token/fail", handleFail);
router.get("/:token", handlePing);
router.post("/:token", handlePing);

export default router;
