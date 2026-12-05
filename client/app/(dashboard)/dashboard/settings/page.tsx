"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  RefreshCw,
  Send,
  Webhook,
} from "lucide-react";
import { useUser } from "@/context/user-context";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";

interface AlertSettings {
  discord_webhook_url: string;
  email_alerts_enabled: boolean;
  alert_email: string;
  custom_webhook_url: string;
  webhook_secret: string;
}

const VERIFICATION_SNIPPET = `import crypto from "node:crypto";

app.post("/webhooks/pulseup", express.raw({ type: "application/json" }), (req, res) => {
  const sig = req.headers["x-pulseup-signature"];
  const expected = "sha256=" + crypto
    .createHmac("sha256", process.env.PULSEUP_WEBHOOK_SECRET)
    .update(req.body)
    .digest("hex");

  if (!sig || sig !== expected) {
    return res.status(401).json({ error: "Invalid signature" });
  }

  const { event, monitor, details } = JSON.parse(req.body.toString());
  if (event === "monitor.down") {
    // Notify your users or enable maintenance mode
    console.log(monitor.name, "is down:", details.error_message);
  }
  res.json({ received: true });
});`;

export default function SettingsPage() {
  const { user, loading: authLoading } = useUser();

  const [discordUrl, setDiscordUrl] = useState("");
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [alertEmail, setAlertEmail] = useState("");
  const [customWebhookUrl, setCustomWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSnippet, setShowSnippet] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user) return;

    async function loadSettings() {
      try {
        const res = await apiFetch<{ settings: AlertSettings }>("/settings");
        setDiscordUrl(res.settings.discord_webhook_url || "");
        setEmailEnabled(res.settings.email_alerts_enabled);
        setAlertEmail(res.settings.alert_email || user?.email || "");
        setCustomWebhookUrl(res.settings.custom_webhook_url || "");
        setWebhookSecret(res.settings.webhook_secret || "");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load settings"
        );
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, [authLoading, user]);

  async function saveSettings(regenerateSecret = false) {
    if (regenerateSecret) {
      setRegenerating(true);
    } else {
      setSaving(true);
    }
    setError(null);
    setMessage(null);

    try {
      const res = await apiFetch<{ settings: AlertSettings }>("/settings", {
        method: "PUT",
        body: JSON.stringify({
          discord_webhook_url: discordUrl.trim(),
          email_alerts_enabled: emailEnabled,
          alert_email: alertEmail.trim(),
          custom_webhook_url: customWebhookUrl.trim(),
          regenerate_secret: regenerateSecret,
        }),
      });
      setWebhookSecret(res.settings.webhook_secret || "");
      setMessage(
        regenerateSecret
          ? "Webhook signing secret regenerated."
          : "Alert settings saved."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
      setRegenerating(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await saveSettings(false);
  }

  async function handleCopySecret() {
    if (!webhookSecret) return;
    await navigator.clipboard.writeText(webhookSecret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleTest() {
    setTesting(true);
    setError(null);
    setMessage(null);

    try {
      const res = await apiFetch<{
        results: { discord: string; email: string; webhook?: string };
      }>("/settings/test", { method: "POST" });

      const parts: string[] = [];
      if (res.results.discord !== "skipped") {
        parts.push(`Discord: ${res.results.discord}`);
      }
      if (res.results.email !== "skipped") {
        parts.push(`Email: ${res.results.email}`);
      }
      if (res.results.webhook && res.results.webhook !== "skipped") {
        parts.push(`Webhook: ${res.results.webhook}`);
      }
      setMessage(`Test result — ${parts.join(" • ")}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send test alert"
      );
    } finally {
      setTesting(false);
    }
  }

  if (loading || authLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href="/dashboard">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Monitors
        </Link>
      </Button>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">Alert Settings</h1>
        <p className="text-sm text-muted-foreground">
          Choose where PulseUp notifies you when a monitor goes down or
          recovers.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-4 w-4 text-primary" />
            Notification Channels
          </CardTitle>
          <CardDescription>
            Alerts trigger after 2 consecutive failed checks and again when the
            endpoint recovers.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSave} className="space-y-6">
            {error && (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            )}

            {message && (
              <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{message}</span>
              </div>
            )}

            {/* Discord Webhook */}
            <div className="space-y-2">
              <Label htmlFor="discord-webhook">Discord Webhook URL</Label>
              <Input
                id="discord-webhook"
                type="url"
                placeholder="https://discord.com/api/webhooks/..."
                value={discordUrl}
                onChange={(e) => setDiscordUrl(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                In Discord: Server Settings → Integrations → Webhooks → New
                Webhook → Copy Webhook URL.
              </p>
            </div>

            {/* Email Alerts */}
            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="email-toggle" className="text-sm font-medium">
                    Email Notifications
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Receive DOWN and RECOVERED incident summaries by email.
                  </p>
                </div>
                <Switch
                  id="email-toggle"
                  checked={emailEnabled}
                  onCheckedChange={setEmailEnabled}
                />
              </div>

              {emailEnabled && (
                <div className="space-y-2 pt-2">
                  <Label htmlFor="alert-email">Alert Email Address</Label>
                  <Input
                    id="alert-email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={alertEmail}
                    onChange={(e) => setAlertEmail(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* Custom Outbound Webhook */}
            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex items-center gap-2">
                <Webhook className="h-4 w-4 text-primary" />
                <Label htmlFor="custom-webhook" className="text-sm font-medium">
                  Custom Outbound Webhook
                </Label>
              </div>
              <p className="text-xs text-muted-foreground">
                Receive signed JSON{" "}
                <code className="rounded bg-muted px-1 py-0.5">POST</code>{" "}
                events (<code>monitor.down</code>,{" "}
                <code>monitor.recovered</code>) on a backup server or serverless
                route to trigger custom notifications or maintenance banners.
              </p>

              <Input
                id="custom-webhook"
                type="url"
                placeholder="https://your-backup-service.com/webhooks/pulseup"
                value={customWebhookUrl}
                onChange={(e) => setCustomWebhookUrl(e.target.value)}
              />

              {webhookSecret && (
                <div className="space-y-2 pt-1">
                  <Label htmlFor="webhook-secret" className="text-xs">
                    Signing Secret (<code>X-PulseUp-Signature</code>)
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="webhook-secret"
                      readOnly
                      value={webhookSecret}
                      className="font-mono text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={handleCopySecret}
                      title="Copy signing secret"
                    >
                      {copied ? (
                        <Check className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={regenerating || saving}
                      onClick={() => saveSettings(true)}
                      title="Regenerate signing secret"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${regenerating ? "animate-spin" : ""}`}
                      />
                    </Button>
                  </div>
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => setShowSnippet((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  {showSnippet ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      Hide Express receiver example
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      Show Express receiver example
                    </>
                  )}
                </button>

                {showSnippet && (
                  <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">
                    <code>{VERIFICATION_SNIPPET}</code>
                  </pre>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving || regenerating}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Settings
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={handleTest}
                disabled={testing || saving || regenerating}
              >
                {testing ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Send className="mr-2 h-4 w-4" />
                )}
                Send Test Alert
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
