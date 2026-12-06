import { Router, type Response } from "express";
import crypto from "node:crypto";
import { supabase } from "../supabase.ts";
import { requireAuth, type AuthRequest } from "../middleware/auth.ts";
import { notifyUser } from "../alerts.ts";

const router = Router();
router.use(requireAuth);

const DISCORD_WEBHOOK_REGEX =
  /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+$/;

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const RESERVED_SLUGS = new Set([
  "api",
  "dashboard",
  "login",
  "signup",
  "settings",
  "status",
  "admin",
  "health",
  "ping",
  "heartbeats",
  "monitors",
]);

const SETTINGS_COLUMNS =
  "discord_webhook_url, email_alerts_enabled, alert_email, custom_webhook_url, webhook_secret, status_page_slug, status_page_title";

function isValidPublicWebhookUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }

    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host === "[::1]" ||
      host === "169.254.169.254" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith(".local")
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

// GET /settings
router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { data, error } = await supabase
      .from("user_settings")
      .select(SETTINGS_COLUMNS)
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
        alert_email: data?.alert_email ?? "",
        custom_webhook_url: data?.custom_webhook_url ?? "",
        webhook_secret: data?.webhook_secret ?? "",
        status_page_slug: data?.status_page_slug ?? "",
        status_page_title: data?.status_page_title ?? "",
      },
    });
  } catch (err) {
    console.error("GET /settings crash:", err);
    return res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to load alert settings",
    });
  }
});

// PUT /settings
router.put("/", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const {
      discord_webhook_url,
      email_alerts_enabled,
      alert_email,
      custom_webhook_url,
      status_page_slug,
      status_page_title,
      regenerate_secret,
    } = req.body ?? {};

    const cleanDiscord =
      typeof discord_webhook_url === "string" ? discord_webhook_url.trim() : "";
    const cleanEmail =
      typeof alert_email === "string" ? alert_email.trim() : "";
    const cleanCustomWebhook =
      typeof custom_webhook_url === "string" ? custom_webhook_url.trim() : "";
    const cleanSlug =
      typeof status_page_slug === "string"
        ? status_page_slug.trim().toLowerCase()
        : "";
    const cleanPageTitle =
      typeof status_page_title === "string"
        ? status_page_title.trim().slice(0, 80)
        : "";

    if (cleanDiscord && !DISCORD_WEBHOOK_REGEX.test(cleanDiscord)) {
      return res.status(400).json({
        error:
          "Invalid Discord webhook URL (must start with https://discord.com/api/webhooks/...)",
      });
    }

    if (cleanCustomWebhook && !isValidPublicWebhookUrl(cleanCustomWebhook)) {
      return res.status(400).json({
        error:
          "Invalid Custom Webhook URL (must be a public http:// or https:// endpoint)",
      });
    }

    if (email_alerts_enabled && !cleanEmail) {
      return res.status(400).json({
        error:
          "Please enter an alert email address when email alerts are enabled",
      });
    }

    if (cleanSlug) {
      if (
        cleanSlug.length < 3 ||
        cleanSlug.length > 40 ||
        !SLUG_REGEX.test(cleanSlug)
      ) {
        return res.status(400).json({
          error:
            "Slug must be 3–40 lowercase letters, numbers, or hyphens (e.g. my-app)",
        });
      }

      if (RESERVED_SLUGS.has(cleanSlug)) {
        return res
          .status(400)
          .json({ error: "That status page slug is reserved" });
      }
    }

    // Preserve existing signing secret unless first save or user clicked Regenerate
    const { data: existing, error: existingError } = await supabase
      .from("user_settings")
      .select("webhook_secret")
      .eq("user_id", userId)
      .maybeSingle();

    if (existingError) {
      console.error("PUT /settings lookup error:", existingError);
      return res.status(500).json({ error: existingError.message });
    }

    let nextSecret: string | null = existing?.webhook_secret ?? null;

    if (cleanCustomWebhook) {
      if (!nextSecret || Boolean(regenerate_secret)) {
        nextSecret = `whsec_${crypto.randomBytes(24).toString("hex")}`;
      }
    } else {
      nextSecret = null;
    }

    const { data, error } = await supabase
      .from("user_settings")
      .upsert(
        {
          user_id: userId,
          discord_webhook_url: cleanDiscord || null,
          email_alerts_enabled: Boolean(email_alerts_enabled),
          alert_email: cleanEmail || null,
          custom_webhook_url: cleanCustomWebhook || null,
          webhook_secret: nextSecret,
          status_page_slug: cleanSlug || null,
          status_page_title: cleanPageTitle || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
      .select(SETTINGS_COLUMNS)
      .single();

    if (error) {
      if (error.code === "23505") {
        return res
          .status(409)
          .json({ error: "That status page slug is already taken" });
      }
      console.error("PUT /settings error:", error);
      return res.status(500).json({ error: error.message });
    }

    return res.json({
      settings: {
        discord_webhook_url: data.discord_webhook_url ?? "",
        email_alerts_enabled: data.email_alerts_enabled ?? false,
        alert_email: data.alert_email ?? "",
        custom_webhook_url: data.custom_webhook_url ?? "",
        webhook_secret: data.webhook_secret ?? "",
        status_page_slug: data.status_page_slug ?? "",
        status_page_title: data.status_page_title ?? "",
      },
    });
  } catch (err) {
    console.error("PUT /settings crash:", err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to save settings",
    });
  }
});

// POST /settings/test
router.post("/test", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const results = await notifyUser(supabase, userId, {
      type: "TEST",
      monitorName: "PulseUp Test Monitor",
      monitorUrl: `${(
        process.env.FRONTEND_URL || "https://pulseup.dev"
      ).replace(/\/$/, "")}/dashboard`,
    });

    if (
      results.discord === "skipped" &&
      results.email === "skipped" &&
      results.webhook === "skipped"
    ) {
      return res.status(400).json({
        error: "Configure at least one alert channel before testing",
      });
    }

    return res.json({ results });
  } catch (err) {
    console.error("POST /settings/test crash:", err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to send test alert",
    });
  }
});

export default router;
