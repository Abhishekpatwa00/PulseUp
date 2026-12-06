"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Save,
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
import { Skeleton } from "@/components/ui/skeleton";

interface UserSettings {
  discord_webhook_url: string;
  email_alerts_enabled: boolean;
  alert_email: string;
  custom_webhook_url: string;
  webhook_secret: string;
  status_page_slug: string;
  status_page_title: string;
}

interface TestResults {
  discord: string;
  email: string;
  webhook: string;
}

export default function SettingsPage() {
  const { user, loading: authLoading } = useUser();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [testing, setTesting] = useState(false);

  // Form fields
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState("");
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(false);
  const [alertEmail, setAlertEmail] = useState("");
  const [customWebhookUrl, setCustomWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [statusPageSlug, setStatusPageSlug] = useState("");
  const [savedSlug, setSavedSlug] = useState("");
  const [statusPageTitle, setStatusPageTitle] = useState("");

  // UI state
  const [origin, setOrigin] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<TestResults | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const applySettings = useCallback((s: UserSettings) => {
    setDiscordWebhookUrl(s.discord_webhook_url ?? "");
    setEmailAlertsEnabled(Boolean(s.email_alerts_enabled));
    setAlertEmail(s.alert_email ?? "");
    setCustomWebhookUrl(s.custom_webhook_url ?? "");
    setWebhookSecret(s.webhook_secret ?? "");
    setStatusPageSlug(s.status_page_slug ?? "");
    setSavedSlug(s.status_page_slug ?? "");
    setStatusPageTitle(s.status_page_title ?? "");
  }, []);

  const loadSettings = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<{ settings: UserSettings }>("/settings");
      applySettings(res.settings);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load alert settings"
      );
    } finally {
      setLoading(false);
    }
  }, [applySettings]);

  useEffect(() => {
    if (!authLoading && user) {
      loadSettings();
    }
  }, [authLoading, user, loadSettings]);

  async function saveSettings(regenerateSecret = false) {
    setError(null);
    setSuccess(null);
    setTestResults(null);

    if (regenerateSecret) {
      setRegenerating(true);
    } else {
      setSaving(true);
    }

    try {
      const res = await apiFetch<{ settings: UserSettings }>("/settings", {
        method: "PUT",
        body: JSON.stringify({
          discord_webhook_url: discordWebhookUrl.trim(),
          email_alerts_enabled: emailAlertsEnabled,
          alert_email: alertEmail.trim(),
          custom_webhook_url: customWebhookUrl.trim(),
          status_page_slug: statusPageSlug.trim().toLowerCase(),
          status_page_title: statusPageTitle.trim(),
          regenerate_secret: regenerateSecret,
        }),
      });

      applySettings(res.settings);
      setSuccess(
        regenerateSecret
          ? "Webhook signing secret regenerated."
          : "Settings saved."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
      setRegenerating(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await saveSettings(false);
  }

  async function handleSendTestAlert() {
    setTesting(true);
    setError(null);
    setSuccess(null);
    setTestResults(null);

    try {
      const res = await apiFetch<{ results: TestResults }>("/settings/test", {
        method: "POST",
      });
      setTestResults(res.results);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send test alert"
      );
    } finally {
      setTesting(false);
    }
  }

  async function copyText(key: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  const publicStatusUrl = statusPageSlug
    ? `${origin}/status/${statusPageSlug}`
    : "";
  const isSlugUnsaved = statusPageSlug !== savedSlug;

  if (loading || authLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Button
        render={<Link href="/dashboard" />}
        nativeButton={false}
        variant="ghost"
        size="sm"
        className="-ml-2"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back to Monitors
      </Button>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure your public status page and alert channels for uptime and
          cron monitors.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
          {success}
        </div>
      )}

      {testResults && (
        <div className="space-y-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
          <p className="font-medium">Test alert finished:</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
            <span>
              <strong>Discord:</strong> {testResults.discord}
            </span>
            <span>
              <strong>Email:</strong> {testResults.email}
            </span>
            <span>
              <strong>Webhook:</strong> {testResults.webhook}
            </span>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Public Status Page */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Globe className="h-4 w-4 text-primary" />
              Public Status Page
            </CardTitle>
            <CardDescription>
              Claim a public URL to share live uptime, cron health, and recent
              incidents without requiring a login.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="status-title">Page Title</Label>
                <Input
                  id="status-title"
                  placeholder="PulseUp System Status"
                  value={statusPageTitle}
                  onChange={(e) => setStatusPageTitle(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="status-slug">Custom Slug</Label>
                <Input
                  id="status-slug"
                  placeholder="my-app"
                  value={statusPageSlug}
                  onChange={(e) =>
                    setStatusPageSlug(
                      e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")
                    )
                  }
                />
                <p className="text-xs text-muted-foreground">
                  3–40 lowercase letters, numbers, or hyphens.
                </p>
              </div>
            </div>

            {statusPageSlug && (
              <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <code className="block truncate font-mono text-xs text-foreground">
                    {publicStatusUrl || `/status/${statusPageSlug}`}
                  </code>
                  {isSlugUnsaved && (
                    <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                      Click Save Settings to publish this slug.
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      copyText(
                        "status-url",
                        publicStatusUrl || `/status/${statusPageSlug}`
                      )
                    }
                  >
                    {copiedKey === "status-url" ? (
                      <>
                        <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1.5 h-3.5 w-3.5" />
                        Copy URL
                      </>
                    )}
                  </Button>

                  {savedSlug && !isSlugUnsaved && (
                    <Button
                      render={
                        <Link
                          href={`/status/${savedSlug}`}
                          target="_blank"
                          rel="noreferrer"
                        />
                      }
                      nativeButton={false}
                      size="sm"
                      variant="outline"
                    >
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                      Open
                    </Button>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Email Alerts */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-primary" />
              Email Alerts
            </CardTitle>
            <CardDescription>
              Receive DOWN and RECOVERED notifications directly in your inbox.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Enable Email Alerts</p>
                <p className="text-xs text-muted-foreground">
                  Send incident emails when a monitor or cron job goes down.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={emailAlertsEnabled}
                onClick={() => setEmailAlertsEnabled((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  emailAlertsEnabled ? "bg-primary" : "bg-muted-foreground/30"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-background shadow-xs transition-transform ${
                    emailAlertsEnabled ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2">
              <Label htmlFor="alert-email">Alert Email Address</Label>
              <Input
                id="alert-email"
                type="email"
                placeholder="you@example.com"
                value={alertEmail}
                onChange={(e) => setAlertEmail(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Discord Webhook */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" />
              Discord Notifications
            </CardTitle>
            <CardDescription>
              Paste a Discord channel webhook URL to post rich incident embeds.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Label htmlFor="discord-webhook">Discord Webhook URL</Label>
            <Input
              id="discord-webhook"
              type="url"
              placeholder="https://discord.com/api/webhooks/..."
              value={discordWebhookUrl}
              onChange={(e) => setDiscordWebhookUrl(e.target.value)}
            />
          </CardContent>
        </Card>

        {/* Custom Outbound Webhook */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Webhook className="h-4 w-4 text-primary" />
              Custom Outbound Webhook
            </CardTitle>
            <CardDescription>
              Receive JSON payloads signed with{" "}
              <code className="rounded bg-muted px-1 py-0.5">
                X-PulseUp-Signature
              </code>{" "}
              (HMAC-SHA256) on every outage and recovery.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="custom-webhook">Webhook Endpoint URL</Label>
              <Input
                id="custom-webhook"
                type="url"
                placeholder="https://your-server.com/webhooks/pulseup"
                value={customWebhookUrl}
                onChange={(e) => setCustomWebhookUrl(e.target.value)}
              />
            </div>

            {webhookSecret && (
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 text-xs">
                    <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                    Signing Secret
                  </Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={regenerating || saving}
                    onClick={() => saveSettings(true)}
                    className="h-7 px-2 text-xs"
                  >
                    <RefreshCw
                      className={`mr-1.5 h-3 w-3 ${
                        regenerating ? "animate-spin" : ""
                      }`}
                    />
                    Regenerate
                  </Button>
                </div>

                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded border bg-background px-2.5 py-1.5 font-mono text-xs">
                    {showSecret
                      ? webhookSecret
                      : `${webhookSecret.slice(0, 10)}${"•".repeat(24)}`}
                  </code>

                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    onClick={() => setShowSecret((prev) => !prev)}
                    aria-label={showSecret ? "Hide secret" : "Reveal secret"}
                  >
                    {showSecret ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>

                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    onClick={() => copyText("webhook-secret", webhookSecret)}
                    aria-label="Copy signing secret"
                  >
                    {copiedKey === "webhook-secret" ? (
                      <Check className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Bottom Action Bar */}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={testing || saving || regenerating}
            onClick={handleSendTestAlert}
          >
            {testing ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Send className="mr-2 h-4 w-4" />
            )}
            Send Test Alert
          </Button>

          <Button type="submit" disabled={saving || regenerating}>
            {saving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
