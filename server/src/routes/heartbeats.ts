import { Router, type Response } from "express";
import crypto from "node:crypto";
import { supabase } from "../supabase.ts";
import { requireAuth, type AuthRequest } from "../middleware/auth.ts";


const router = Router();
router.use(requireAuth);

// GET /heartbeats
router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { data, error } = await supabase
      .from("heartbeats")
      .select(
        "id, user_id, name, token, interval_seconds, grace_seconds, status, last_ping_at, next_expected_at, created_at"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("GET /heartbeats error:", error);
      return res.status(500).json({ error: error.message });
    }

    return res.json({ heartbeats: data ?? [] });
  } catch (err) {
    console.error("GET /heartbeats crash:", err);
    return res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to load cron monitors",
    });
  }
});

// GET /heartbeats/:id (Single heartbeat + recent 50 events)
router.get("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
    if (!id) {
      return res.status(400).json({ error: "Invalid heartbeat ID" });
    }

    const { data: heartbeat, error: hbError } = await supabase
      .from("heartbeats")
      .select(
        "id, user_id, name, token, interval_seconds, grace_seconds, status, last_ping_at, next_expected_at, created_at"
      )
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();

    if (hbError) {
      console.error("GET /heartbeats/:id error:", hbError);
      return res.status(500).json({ error: hbError.message });
    }

    if (!heartbeat) {
      return res.status(404).json({ error: "Cron monitor not found" });
    }

    const { data: pings, error: pingsError } = await supabase
      .from("heartbeat_pings")
      .select("id, event_type, method, user_agent, message, created_at")
      .eq("heartbeat_id", id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (pingsError) {
      console.error("GET /heartbeats/:id pings error:", pingsError);
      return res.status(500).json({ error: pingsError.message });
    }

    return res.json({ heartbeat, pings: pings ?? [] });
  } catch (err) {
    console.error("GET /heartbeats/:id crash:", err);
    return res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to load cron monitor",
    });
  }
});

// POST /heartbeats
router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { name, interval_seconds, grace_seconds } = req.body ?? {};
    const cleanName = typeof name === "string" ? name.trim() : "";
    const interval = Number(interval_seconds);
    const grace = grace_seconds !== undefined ? Number(grace_seconds) : 300;

    if (!cleanName) {
      return res.status(400).json({ error: "Job name is required" });
    }
    if (!Number.isInteger(interval) || interval < 60) {
      return res
        .status(400)
        .json({ error: "Interval must be at least 60 seconds" });
    }
    if (!Number.isInteger(grace) || grace < 30) {
      return res
        .status(400)
        .json({ error: "Grace period must be at least 30 seconds" });
    }

    const token = `hb_${crypto.randomBytes(16).toString("hex")}`;

    const { data, error } = await supabase
      .from("heartbeats")
      .insert({
        user_id: userId,
        name: cleanName,
        token,
        interval_seconds: interval,
        grace_seconds: grace,
        status: "WAITING",
      })
      .select(
        "id, user_id, name, token, interval_seconds, grace_seconds, status, last_ping_at, next_expected_at, created_at"
      )
      .single();

    if (error) {
      console.error("POST /heartbeats error:", error);
      return res.status(500).json({ error: error.message });
    }

    return res.status(201).json({ heartbeat: data });
  } catch (err) {
    console.error("POST /heartbeats crash:", err);
    return res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to create cron monitor",
    });
  }
});

// PATCH /heartbeats/:id (Pause/Resume or Edit name/interval/grace)
router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
    if (!id) {
      return res.status(400).json({ error: "Invalid heartbeat ID" });
    }

    const { data: existing, error: fetchError } = await supabase
      .from("heartbeats")
      .select("id, name, status, interval_seconds, grace_seconds, last_ping_at")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();

    if (fetchError) {
      return res.status(500).json({ error: fetchError.message });
    }
    if (!existing) {
      return res.status(404).json({ error: "Cron monitor not found" });
    }

    const { name, interval_seconds, grace_seconds, status } = req.body ?? {};
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (name !== undefined) {
      const cleanName = typeof name === "string" ? name.trim() : "";
      if (!cleanName) {
        return res.status(400).json({ error: "Job name cannot be empty" });
      }
      updates.name = cleanName;
    }

    let nextInterval = existing.interval_seconds;
    let nextGrace = existing.grace_seconds;

    if (interval_seconds !== undefined) {
      const parsed = Number(interval_seconds);
      if (!Number.isInteger(parsed) || parsed < 60) {
        return res
          .status(400)
          .json({ error: "Interval must be at least 60 seconds" });
      }
      nextInterval = parsed;
      updates.interval_seconds = parsed;
    }

    if (grace_seconds !== undefined) {
      const parsed = Number(grace_seconds);
      if (!Number.isInteger(parsed) || parsed < 30) {
        return res
          .status(400)
          .json({ error: "Grace period must be at least 30 seconds" });
      }
      nextGrace = parsed;
      updates.grace_seconds = parsed;
    }

    if (status !== undefined) {
      if (status !== "PAUSED" && status !== "UP" && status !== "WAITING") {
        return res.status(400).json({ error: "Invalid status value" });
      }
      updates.status = status;
      updates.next_expected_at =
        status === "UP"
          ? new Date(
              Date.now() + (nextInterval + nextGrace) * 1000
            ).toISOString()
          : null;
    } else if (
      existing.status === "UP" &&
      (interval_seconds !== undefined || grace_seconds !== undefined)
    ) {
      const baseMs = existing.last_ping_at
        ? new Date(existing.last_ping_at).getTime()
        : Date.now();
      updates.next_expected_at = new Date(
        Math.max(Date.now(), baseMs) + (nextInterval + nextGrace) * 1000
      ).toISOString();
    }

    const { data, error } = await supabase
      .from("heartbeats")
      .update(updates)
      .eq("id", id)
      .eq("user_id", userId)
      .select(
        "id, user_id, name, token, interval_seconds, grace_seconds, status, last_ping_at, next_expected_at, created_at"
      )
      .single();

    if (error) {
      console.error("PATCH /heartbeats error:", error);
      return res.status(500).json({ error: error.message });
    }

    return res.json({ heartbeat: data });
  } catch (err) {
    console.error("PATCH /heartbeats crash:", err);
    return res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to update cron monitor",
    });
  }
});

// DELETE /heartbeats/:id
router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
    if (!id) {
      return res.status(400).json({ error: "Invalid heartbeat ID" });
    }

    const { error } = await supabase
      .from("heartbeats")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);

    if (error) {
      console.error("DELETE /heartbeats error:", error);
      return res.status(500).json({ error: error.message });
    }

    return res.json({ deleted: true });
  } catch (err) {
    console.error("DELETE /heartbeats crash:", err);
    return res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to delete cron monitor",
    });
  }
});

export default router;
