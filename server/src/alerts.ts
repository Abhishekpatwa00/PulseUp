import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AlertPayload {
  type: "DOWN" | "RECOVERED" | "TEST";
  monitorName: string;
  monitorUrl: string;
  statusCode?: number | null;
  errorMessage?: string | null;
  downtimeDuration?: string;
}

export interface AlertResults {
  discord: string;
  email: string;
  webhook: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendDiscordAlert(
  webhookUrl: string,
  payload: AlertPayload
) {
  const isDown = payload.type === "DOWN";
  const isRecovered = payload.type === "RECOVERED";

  const title = isDown
    ? `🔴 Monitor Down: ${payload.monitorName}`
    : isRecovered
      ? `🟢 Monitor Recovered: ${payload.monitorName}`
      : `🔔 PulseUp Test Alert`;

  const color = isDown ? 0xef4444 : isRecovered ? 0x22c55e : 0x3b82f6;

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: "URL", value: payload.monitorUrl, inline: false },
  ];

  if (payload.statusCode !== undefined && payload.statusCode !== null) {
    fields.push({
      name: "Status Code",
      value: String(payload.statusCode),
      inline: true,
    });
  }

  if (payload.errorMessage) {
    fields.push({
      name: "Error",
      value: payload.errorMessage,
      inline: true,
    });
  }

  if (payload.downtimeDuration) {
    fields.push({
      name: "Downtime Duration",
      value: payload.downtimeDuration,
      inline: true,
    });
  }

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "PulseUp",
      embeds: [
        {
          title,
          color,
          fields,
          timestamp: new Date().toISOString(),
          footer: { text: "PulseUp Uptime Monitoring" },
        },
      ],
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    throw new Error(`Discord returned HTTP ${res.status}`);
  }
}

export async function sendEmailAlert(toEmail: string, payload: AlertPayload) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.ALERT_SENDER_EMAIL;

  if (!apiKey || !senderEmail) {
    throw new Error("Email alerts are not configured on the server yet");
  }

  const isDown = payload.type === "DOWN";
  const isRecovered = payload.type === "RECOVERED";

  const subject = isDown
    ? `[DOWN] ${payload.monitorName} is unreachable`
    : isRecovered
      ? `[RECOVERED] ${payload.monitorName} is back online`
      : `[TEST] PulseUp email alerts are working`;

  const badgeColor = isDown ? "#dc2626" : isRecovered ? "#16a34a" : "#2563eb";
  const statusLabel = isDown
    ? "DOWN"
    : isRecovered
      ? "RECOVERED"
      : "TEST ALERT";

  const safeName = escapeHtml(payload.monitorName);
  const safeUrl = escapeHtml(payload.monitorUrl);
  const safeError = payload.errorMessage
    ? escapeHtml(payload.errorMessage)
    : null;
  const safeDuration = payload.downtimeDuration
    ? escapeHtml(payload.downtimeDuration)
    : null;

  const htmlContent = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #111827;">
      <div style="display: inline-block; padding: 4px 10px; border-radius: 999px; background: ${badgeColor}; color: #ffffff; font-size: 12px; font-weight: 600; letter-spacing: 0.04em;">
        ${statusLabel}
      </div>
      <h2 style="margin: 16px 0 8px; font-size: 20px;">${safeName}</h2>
      <p style="margin: 0 0 16px; color: #4b5563; font-size: 14px;">
        <strong>URL:</strong> <a href="${safeUrl}" style="color: #2563eb;">${safeUrl}</a>
      </p>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px; border: 1px solid #e5e7eb; border-radius: 8px;">
        ${
          payload.statusCode !== undefined && payload.statusCode !== null
            ? `<tr><td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Status Code</td><td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-weight: 600;">${payload.statusCode}</td></tr>`
            : ""
        }
        ${
          safeError
            ? `<tr><td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Details</td><td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb;">${safeError}</td></tr>`
            : ""
        }
        ${
          safeDuration
            ? `<tr><td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Downtime Duration</td><td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-weight: 600;">${safeDuration}</td></tr>`
            : ""
        }
        <tr>
          <td style="padding: 10px 12px; color: #6b7280;">Timestamp (UTC)</td>
          <td style="padding: 10px 12px;">${new Date().toISOString()}</td>
        </tr>
      </table>
      <p style="margin-top: 20px; font-size: 12px; color: #9ca3af;">
        Sent by PulseUp Uptime Monitoring
      </p>
    </div>
  `;

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify({
      sender: { name: "PulseUp Alerts", email: senderEmail },
      to: [{ email: toEmail }],
      subject,
      htmlContent,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`Brevo returned HTTP ${res.status}${errBody ? `: ${errBody}` : ""}`);
  }
}

export async function sendCustomWebhook(
  webhookUrl: string,
  secret: string | null,
  payload: AlertPayload
) {
  const event =
    payload.type === "DOWN"
      ? "monitor.down"
      : payload.type === "RECOVERED"
        ? "monitor.recovered"
        : "monitor.test";

  const bodyString = JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    monitor: {
      name: payload.monitorName,
      url: payload.monitorUrl,
    },
    details: {
      status_code: payload.statusCode ?? null,
      error_message: payload.errorMessage ?? null,
      downtime_duration: payload.downtimeDuration ?? null,
    },
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "PulseUp-Webhook/1.0",
    "X-PulseUp-Event": event,
  };

  if (secret) {
    const signature = crypto
      .createHmac("sha256", secret)
      .update(bodyString)
      .digest("hex");
    headers["X-PulseUp-Signature"] = `sha256=${signature}`;
  }

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers,
    body: bodyString,
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    throw new Error(`Custom webhook returned HTTP ${res.status}`);
  }
}

export async function notifyUser(
  supabase: SupabaseClient,
  userId: string,
  payload: AlertPayload
): Promise<AlertResults> {
  const { data: settings, error } = await supabase
    .from("user_settings")
    .select(
      "discord_webhook_url, email_alerts_enabled, alert_email, custom_webhook_url, webhook_secret"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("Failed to load user_settings for alerts:", error.message);
    return { discord: "skipped", email: "skipped", webhook: "skipped" };
  }

  if (!settings) {
    return { discord: "skipped", email: "skipped", webhook: "skipped" };
  }

  const results: AlertResults = {
    discord: "skipped",
    email: "skipped",
    webhook: "skipped",
  };

  const tasks: Promise<void>[] = [];

  if (settings.discord_webhook_url) {
    tasks.push(
      sendDiscordAlert(settings.discord_webhook_url, payload)
        .then(() => {
          results.discord = "sent";
        })
        .catch((err) => {
          console.error("Discord alert error:", err);
          results.discord = err instanceof Error ? err.message : "Failed";
        })
    );
  }

  if (settings.email_alerts_enabled && settings.alert_email) {
    tasks.push(
      sendEmailAlert(settings.alert_email, payload)
        .then(() => {
          results.email = "sent";
        })
        .catch((err) => {
          console.error("Email alert error:", err);
          results.email = err instanceof Error ? err.message : "Failed";
        })
    );
  }

  if (settings.custom_webhook_url) {
    tasks.push(
      sendCustomWebhook(
        settings.custom_webhook_url,
        settings.webhook_secret,
        payload
      )
        .then(() => {
          results.webhook = "sent";
        })
        .catch((err) => {
          console.error("Custom webhook error:", err);
          results.webhook = err instanceof Error ? err.message : "Failed";
        })
    );
  }

  await Promise.all(tasks);
  return results;
}
