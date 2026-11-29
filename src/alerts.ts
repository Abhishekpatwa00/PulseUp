import "dotenv/config"

interface DownAlertPayload {
  monitorName: string;
  url: string;
  reason: string;
}

interface RecoveryAlertPayload{
  monitorName: string;
  url: string;
  downtimeSeconds: number | null;
}

function formatDowntime(seconds: number | null): string {
  if (seconds === null) return "Unknown";
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
}

async function sendDiscordEmbed(embed: Record<string, unknown>) {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL
  if (!webhookUrl) {
      console.warn("[Alert skipped] DISCORD_WEBHOOK_URL is not set:", embed.title);
      return;
  }

  const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ embeds: [embed] }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`Discord webhook failed with HTTP ${response.status}`);
    }
}

export async function sendDownAlert({
  monitorName,
  url,
  reason,
}: DownAlertPayload) {

  await sendDiscordEmbed({
    title: `🔴 Monitor DOWN: ${monitorName}`,
    color: 0xef4444, // Red
    fields: [
      { name: "URL", value: url, inline: false },
      { name: "Reason", value: reason, inline: false },
    ],
    timestamp: new Date().toISOString(),
  })
}

  export async function sendRecoveryAlert({
    monitorName,
    url,
    downtimeSeconds,
  }: RecoveryAlertPayload) {
    await sendDiscordEmbed({
      title: `🟢 Monitor RECOVERED: ${monitorName}`,
      color: 0x22c55e, // Green
      fields: [
        { name: "URL", value: url, inline: false },
        { name: "Total Downtime", value: formatDowntime(downtimeSeconds), inline: true },
      ],
      timestamp: new Date().toISOString(),
    });
  }
