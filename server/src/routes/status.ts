import { Router, type Request, type Response } from "express";
import { supabase } from "../supabase.ts";

const router = Router();

interface CheckRow {
  monitor_id: string;
  status: string;
  latency_ms: number | null;
  status_code: number | null;
  checked_at: string;
}

// GET /status/:slug (Public, unauthenticated)
router.get("/:slug", async (req: Request, res: Response) => {
  try {
    const rawSlug =
      typeof req.params.slug === "string"
        ? req.params.slug.trim().toLowerCase()
        : "";

    if (!rawSlug) {
      return res.status(400).json({ error: "Missing status page slug" });
    }

    // 1. Resolve slug -> owner
    const { data: settings, error: settingsError } = await supabase
      .from("user_settings")
      .select("user_id, status_page_slug, status_page_title")
      .ilike("status_page_slug", rawSlug)
      .maybeSingle();

    if (settingsError) {
      console.error("GET /status/:slug lookup error:", settingsError);
      return res.status(500).json({ error: "Failed to load status page" });
    }

    if (!settings) {
      return res.status(404).json({ error: "Status page not found" });
    }

    // 2. Fetch active monitors and non-paused heartbeats in parallel
    const [monitorsRes, heartbeatsRes] = await Promise.all([
      supabase
        .from("monitors")
        .select("id, name, url, status, last_checked_at")
        .eq("user_id", settings.user_id)
        .eq("is_active", true)
        .order("created_at", { ascending: true }),
      supabase
        .from("heartbeats")
        .select("id, name, status, last_ping_at, interval_seconds")
        .eq("user_id", settings.user_id)
        .neq("status", "PAUSED")
        .order("created_at", { ascending: true }),
    ]);

    if (monitorsRes.error) {
      console.error("Status monitors error:", monitorsRes.error);
      return res.status(500).json({ error: "Failed to load monitors" });
    }
    if (heartbeatsRes.error) {
      console.error("Status heartbeats error:", heartbeatsRes.error);
    }

    const monitors = monitorsRes.data ?? [];
    const heartbeats = heartbeatsRes.data ?? [];
    const monitorIds = monitors.map((m) => m.id);

    // 3. Fetch recent checks (checked_at) + recent incidents for those monitors
    const checksByMonitor = new Map<string, CheckRow[]>();
    let incidents: Array<{
      id: string;
      monitor_id: string;
      monitor_name: string;
      error_message: string | null;
      started_at: string;
      resolved_at: string | null;
    }> = [];

    if (monitorIds.length > 0) {
      const monitorNameMap = new Map(monitors.map((m) => [m.id, m.name]));

      const [checksRes, incidentsRes] = await Promise.all([
        supabase
          .from("monitor_checks")
          .select("monitor_id, status, latency_ms, status_code, checked_at")
          .in("monitor_id", monitorIds)
          .order("checked_at", { ascending: false })
          .limit(Math.min(monitorIds.length * 40, 1000)),
        supabase
          .from("incidents")
          .select("id, monitor_id, error_message, started_at, resolved_at")
          .in("monitor_id", monitorIds)
          .order("started_at", { ascending: false })
          .limit(10),
      ]);

      if (checksRes.error) {
        console.error("Status monitor_checks error:", checksRes.error);
      }
      if (incidentsRes.error) {
        console.error("Status incidents error:", incidentsRes.error);
      }

      if (checksRes.data) {
        for (const row of checksRes.data as CheckRow[]) {
          const list = checksByMonitor.get(row.monitor_id) ?? [];
          if (list.length < 30) {
            list.push({
              ...row,
              status:
                String(row.status).toUpperCase() === "UP" ? "UP" : "DOWN",
            });
            checksByMonitor.set(row.monitor_id, list);
          }
        }
      }

      if (incidentsRes.data) {
        incidents = incidentsRes.data.map((inc) => ({
          id: inc.id,
          monitor_id: inc.monitor_id,
          monitor_name: monitorNameMap.get(inc.monitor_id) ?? "Service",
          error_message: inc.error_message,
          started_at: inc.started_at,
          resolved_at: inc.resolved_at,
        }));
      }
    }

    // 4. Build per-monitor summary with chronological 30-bar history
    const enrichedMonitors = monitors.map((m) => {
      const recentDesc = checksByMonitor.get(m.id) ?? [];
      const recentChronological = [...recentDesc].reverse();

      const totalChecks = recentChronological.length;
      const upChecks = recentChronological.filter(
        (c) => c.status === "UP"
      ).length;
      const uptimePercent =
        totalChecks > 0
          ? Number(((upChecks / totalChecks) * 100).toFixed(2))
          : null;

      const latencies = recentChronological
        .map((c) => c.latency_ms)
        .filter((ms): ms is number => typeof ms === "number");
      const avgLatencyMs =
        latencies.length > 0
          ? Math.round(
              latencies.reduce((sum, ms) => sum + ms, 0) / latencies.length
            )
          : null;

      return {
        id: m.id,
        name: m.name,
        url: m.url,
        status: m.status,
        last_checked_at: m.last_checked_at,
        uptime_percent: uptimePercent,
        avg_latency_ms: avgLatencyMs,
        recent_checks: recentChronological.map((c) => ({
          status: c.status as "UP" | "DOWN",
          latency_ms: c.latency_ms,
          status_code: c.status_code,
          created_at: c.checked_at,
          checked_at: c.checked_at,
        })),
      };
    });

    // 5. Compute overall banner state
    const downMonitors = enrichedMonitors.filter(
      (m) => m.status === "DOWN"
    ).length;
    const downHeartbeats = heartbeats.filter((h) => h.status === "DOWN").length;
    const totalServices = enrichedMonitors.length + heartbeats.length;
    const totalDown = downMonitors + downHeartbeats;

    const overallStatus =
      totalDown === 0
        ? "OPERATIONAL"
        : totalDown === totalServices && totalServices > 0
          ? "MAJOR_OUTAGE"
          : "PARTIAL_OUTAGE";

    return res.json({
      page: {
        slug: settings.status_page_slug,
        title: settings.status_page_title || "System Status",
      },
      overall_status: overallStatus,
      monitors: enrichedMonitors,
      heartbeats,
      incidents,
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error("GET /status/:slug crash:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
