import type { SupabaseClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

export interface AlertPayload {
  type: "DOWN" | "RECOVERED" | "TEST";
  monitorName: string;
  monitorUrl: string;
  errorMessage?: string | null;
  statusCode?: number | null;
  downtimeDuration?: string;
}

const EMBED_COLORS = {
  DOWN: 0xef4444,      // Red
  RECOVERED: 0x10b981, // Emerald
  TEST: 0x507dbc,      // Glaucous
};

export async function sendDiscordAlert(
  webhookUrl: string,
  payload: AlertPayload
) {
  const title =
    payload.type === "DOWN"
      ? `🔴 Monitor Down: ${payload.monitorName}`
      : payload.type === "RECOVERED"
        ? `🟢 Monitor Recovered: ${payload.monitorName}`
        : `🔔 PulseUp Test Alert`;

  const description =
    payload.type === "DOWN"
      ? `**${payload.monitorName}** failed consecutive health checks.`
      : payload.type === "RECOVERED"
        ? `**${payload.monitorName}** is back online.`
        : `Your Discord webhook is connected to PulseUp and ready to receive outage alerts.`;

  const fields = [
    { name: "Endpoint", value: payload.monitorUrl, inline: false },
  ];

  if (payload.statusCode) {
    fields.push({
      name: "HTTP Status",
      value: String(payload.statusCode),
      inline: true,
    });
  }

  if (payload.errorMessage) {
    fields.push({
      name: "Reason",
      value: payload.errorMessage.slice(0, 200),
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
          description,
          color: EMBED_COLORS[payload.type],
          fields,
          timestamp: new Date().toISOString(),
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Discord webhook failed (${res.status})`);
  }
}

export async function sendEmailAlert(toEmail: string, payload: AlertPayload) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.ALERT_SENDER_EMAIL;

  if (!apiKey || !senderEmail) {
    throw new Error("Email alerts are not configured on the server yet");
  }

  const subject =
    payload.type === "DOWN"
      ? `[DOWN] ${payload.monitorName} is unreachable`
      : payload.type === "RECOVERED"
        ? `[RECOVERED] ${payload.monitorName} is back online`
        : `[PulseUp] Test Alert Confirmed`;

  const accentColor =
    payload.type === "DOWN"
      ? "#ef4444"
      : payload.type === "RECOVERED"
        ? "#10b981"
        : "#507dbc";

  const htmlContent = `
    <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
      <div style="background: ${accentColor}; color: #ffffff; padding: 16px 20px;">
        <h2 style="margin: 0; font-size: 18px;">${subject}</h2>
      </div>
      <div style="padding: 20px; color: #111827; font-size: 14px; line-height: 1.6;">
        <p><strong>Monitor:</strong> ${payload.monitorName}</p>
        <p><strong>URL:</strong> <a href="${payload.monitorUrl}">${payload.monitorUrl}</a></p>
        ${payload.statusCode ? `<p><strong>HTTP Code:</strong> ${payload.statusCode}</p>` : ""}
        ${payload.errorMessage ? `<p><strong>Details:</strong> ${payload.errorMessage}</p>` : ""}
        ${payload.downtimeDuration ? `<p><strong>Downtime Duration:</strong> ${payload.downtimeDuration}</p>` : ""}
        <p style="color: #6b7280; font-size: 12px; margin-top: 20px;">
          Sent by PulseUp at ${new Date().toUTCString()}
        </p>
      </div>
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
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Brevo email failed (${res.status}): ${body}`);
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
    signal: AbortSignal.timeout(5000), // never let a slow user server stall the worker
  });

  if (!res.ok) {
    throw new Error(`Custom webhook returned HTTP ${res.status}`);
  }
}

export async function notifyUser(
  supabase: SupabaseClient,
  userId: string,
  payload: AlertPayload
) {
  const { data: settings, error } = await supabase
    .from("user_settings")
    .select(
      "discord_webhook_url, email_alerts_enabled, alert_email, custom_webhook_url, webhook_secret"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !settings) {
    return { discord: "skipped", email: "skipped", webhook: "skipped" };
  }

  const results = {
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
          results.discord = err.message;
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
          results.email = err.message;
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
          results.webhook = err.message;
        })
    );
  }

  await Promise.all(tasks);
  return results;
}
