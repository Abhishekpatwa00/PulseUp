import { Router } from "express";
import { supabase } from "../supabase.ts";
import { requireAuth } from "../middleware/auth.ts";
import { notifyUser } from "../alerts.ts";

const router = Router();
router.use(requireAuth);

const DISCORD_WEBHOOK_REGEX =
  /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+$/;

// GET /settings
router.get("/", async (req: any, res) => {
  // Inside GET /settings
  const userId = req.user?.id ?? req.userId;



  const { data, error } = await supabase
    .from("user_settings")
    .select("discord_webhook_url, email_alerts_enabled, alert_email")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("GET /settings error:", error);
    return res.status(500).json({ error: error.message });
  }

  return res.json({
    settings: {
      discord_webhook_url: data?.discord_webhook_url ?? "",
      email_alerts_enabled: data?.email_alerts_enabled ?? false,
      alert_email: data?.alert_email ?? req.user.email ?? "",
    },
  });
});

// PUT /settings
router.put("/", async (req: any, res) => {
  const userId = req.user?.id ?? req.userId;
  const { discord_webhook_url, email_alerts_enabled, alert_email } = req.body;

  const cleanWebhook =
    typeof discord_webhook_url === "string" ? discord_webhook_url.trim() : "";
  const cleanEmail =
    typeof alert_email === "string" ? alert_email.trim() : "";

  if (cleanWebhook && !DISCORD_WEBHOOK_REGEX.test(cleanWebhook)) {
    return res.status(400).json({
      error: "Invalid Discord webhook URL (must start with https://discord.com/api/webhooks/...)",
    });
  }

  if (email_alerts_enabled && !cleanEmail) {
    return res.status(400).json({
      error: "Please enter an alert email address when email alerts are enabled",
    });
  }

  const { data, error } = await supabase
    .from("user_settings")
    .upsert(
      {
        user_id: userId,
        discord_webhook_url: cleanWebhook || null,
        email_alerts_enabled: Boolean(email_alerts_enabled),
        alert_email: cleanEmail || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
    .select("discord_webhook_url, email_alerts_enabled, alert_email")
    .single();

  if (error) {
    console.error("PUT /settings error:", error);
    return res.status(500).json({ error: error.message });
  }

  return res.json({ settings: data });
});

// POST /settings/test
router.post("/test", async (req: any, res) => {
  const userId = req.user.id;

  const results = await notifyUser(supabase, userId, {
    type: "TEST",
    monitorName: "PulseUp Test Monitor",
    monitorUrl: "https://pulseup.dev",
  });

  if (results.discord === "skipped" && results.email === "skipped") {
    return res.status(400).json({
      error: "Save a Discord webhook or enable email alerts before testing",
    });
  }

  return res.json({ results });
});

export default router;
