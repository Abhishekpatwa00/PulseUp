import "dotenv/config";
import express, { type Express, type Request, type Response } from "express";
import cors from "cors";
import { pingQueue } from "./queue.ts";
import { supabase } from "./supabase.ts";
import { requireAuth, type AuthRequest } from "./middleware/auth.ts";
import settingsRouter from "./routes/settings.ts";
import heartbeatsRouter from "./routes/heartbeats.ts";
import pingRouter from "./routes/ping.ts";
import statusRouter from "./routes/status.ts";

// Match whatever prefix your monitors route uses:

const app: Express = express();
const PORT = process.env.PORT || 4000;

const allowedOrigins = [
  "http://localhost:3000",
  process.env.FRONTEND_URL?.replace(/\/$/, ""),
].filter(Boolean) as string[];

app.use(
  cors({
    origin: allowedOrigins, // keep whatever origin config you already have
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/heartbeats", heartbeatsRouter);
app.use("/ping", pingRouter);
app.use("/settings", settingsRouter);
app.use("/status", statusRouter);


// Public health check
app.get("/", (req: Request, res: Response) => {
  res.send({ status: "ok" });
});

// Protect all /monitors routes
app.use("/monitors", requireAuth);

app.post("/monitors", async (req: AuthRequest, res: Response) => {
  try {
    const { name, url, interval_seconds = 60 } = req.body;

    if (!name || !url) {
      return res.status(400).json({ error: "Name and URL are required" });
    }

    if (typeof interval_seconds !== "number" || interval_seconds < 30) {
      return res
        .status(400)
        .json({ error: "interval_seconds must be at least 30" });
    }

    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return res
          .status(400)
          .json({ error: "URL must start with http:// or https://" });
      }
    } catch {
      return res.status(400).json({ error: "Invalid URL format" });
    }

    const { data, error } = await supabase
      .from("monitors")
      .insert({ name, url, interval_seconds, user_id: req.userId })
      .select()
      .single();

    if (error || !data) {
      console.error("Supabase insert error:", error?.message);
      return res.status(500).json({ error: "Failed to save monitor" });
    }

    await pingQueue.upsertJobScheduler(
      data.id,
      { every: data.interval_seconds * 1000 },
      {
        name: "ping-site",
        data: { monitorId: data.id, url: data.url },
      }
    );

    return res.status(201).json({
      message: "Monitor created and scheduled",
      monitor: data,
    });
  } catch (err) {
    console.error("POST /monitors error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/monitors", async (req: AuthRequest, res: Response) => {
  try {
    const { data, error } = await supabase
      .from("monitors")
      .select("*")
      .eq("user_id", req.userId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Supabase select error:", error.message);
      return res.status(500).json({ error: "Failed to fetch monitors" });
    }

    return res.status(200).json({ monitors: data });
  } catch (err) {
    console.error("GET /monitors error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/monitors/:id", async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    // 1. Verify the monitor exists and belongs to this user
    const { data: monitor, error: monitorError } = await supabase
      .from("monitors")
      .select("*")
      .eq("id", id)
      .eq("user_id", req.userId)
      .single();

    if (monitorError) {
      if (monitorError.code === "22P02") {
        return res.status(400).json({ error: "Invalid monitor ID format" });
      }
      if (monitorError.code === "PGRST116") {
        return res.status(404).json({ error: "Monitor not found" });
      }
      console.error("Monitor fetch error:", monitorError.message);
      return res.status(500).json({ error: "Failed to fetch monitor" });
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // 2. Run recent checks, 24h window, and incident queries in parallel
    const [recentChecksRes, checks24hRes, incidentsRes] = await Promise.all([
      supabase
        .from("monitor_checks")
        .select("id, status, status_code, latency_ms, error_message, checked_at")
        .eq("monitor_id", id)
        .order("checked_at", { ascending: false })
        .limit(50),

      supabase
        .from("monitor_checks")
        .select("status, latency_ms")
        .eq("monitor_id", id)
        .gte("checked_at", since24h),

      supabase
        .from("incidents")
        .select("id, started_at, resolved_at, error_message")
        .eq("monitor_id", id)
        .order("started_at", { ascending: false })
        .limit(20),
    ]);

    if (recentChecksRes.error || checks24hRes.error || incidentsRes.error) {
      console.error("Monitor detail query error:", {
        recentChecks: recentChecksRes.error?.message,
        checks24h: checks24hRes.error?.message,
        incidents: incidentsRes.error?.message,
      });
      return res
        .status(500)
        .json({ error: "Failed to fetch monitor analytics" });
    }

    // 3. Compute 24h uptime % and average latency (UP checks only)
    const checks24h = checks24hRes.data ?? [];
    const totalChecks24h = checks24h.length;
    const upChecks24h = checks24h.filter((c) => c.status === "UP");

    const uptime24h =
      totalChecks24h > 0
        ? Number(((upChecks24h.length / totalChecks24h) * 100).toFixed(2))
        : null;

    const avgLatencyMs =
      upChecks24h.length > 0
        ? Math.round(
            upChecks24h.reduce((sum, c) => sum + (c.latency_ms ?? 0), 0) /
              upChecks24h.length
          )
        : null;

    return res.status(200).json({
      monitor,
      stats: {
        uptime24h,
        avgLatencyMs,
        totalChecks24h,
      },
      recentChecks: recentChecksRes.data ?? [],
      incidents: incidentsRes.data ?? [],
    });
  } catch (err) {
    console.error("GET /monitors/:id error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.patch("/monitors/:id", async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    if (typeof is_active !== "boolean") {
      return res.status(400).json({ error: "is_active must be a boolean" });
    }

    const { data: monitor, error: fetchError } = await supabase
      .from("monitors")
      .select("*")
      .eq("id", id)
      .eq("user_id", req.userId)
      .single();

    if (fetchError) {
      if (fetchError.code === "22P02") {
        return res.status(400).json({ error: "Invalid monitor ID format" });
      }
      if (fetchError.code === "PGRST116") {
        return res.status(404).json({ error: "Monitor not found" });
      }
      console.error("PATCH fetch error:", fetchError.message);
      return res.status(500).json({ error: "Failed to fetch monitor" });
    }

    if (is_active) {
      await pingQueue.upsertJobScheduler(
        monitor.id,
        { every: monitor.interval_seconds * 1000 },
        {
          name: "ping-site",
          data: { monitorId: monitor.id, url: monitor.url },
        }
      );
    } else {
      await pingQueue.removeJobScheduler(monitor.id);

      await supabase
        .from("incidents")
        .update({ resolved_at: new Date().toISOString() })
        .eq("monitor_id", monitor.id)
        .is("resolved_at", null);
    }

    const updatePayload = is_active
      ? { is_active: true, consecutive_failures: 0 }
      : { is_active: false };

    const { data: updated, error: updateError } = await supabase
      .from("monitors")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", req.userId)
      .select()
      .single();

    if (updateError) {
      console.error("PATCH update error:", updateError.message);
      return res.status(500).json({ error: "Failed to update monitor" });
    }

    return res.status(200).json({
      message: is_active ? "Monitor resumed" : "Monitor paused",
      monitor: updated,
    });
  } catch (err) {
    console.error("PATCH /monitors/:id error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.delete("/monitors/:id", async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("monitors")
      .delete()
      .eq("id", id)
      .eq("user_id", req.userId)
      .select();

    if (error) {
      if (error.code === "22P02") {
        return res.status(400).json({ error: "Invalid monitor ID format" });
      }
      console.error("Supabase delete error:", error.message);
      return res.status(500).json({ error: "Failed to delete monitor" });
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: "Monitor not found" });
    }

    const schedulerRemoved = await pingQueue.removeJobScheduler(id);

    return res.status(200).json({
      message: "Monitor deleted",
      id,
      schedulerRemoved,
    });
  } catch (err) {
    console.error("DELETE /monitors/:id error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
