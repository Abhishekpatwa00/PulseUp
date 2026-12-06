"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Save,
  Trash2,
  XCircle,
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

type HeartbeatStatus = "WAITING" | "UP" | "DOWN" | "PAUSED";
type SnippetTab = "curl" | "node" | "python" | "crontab";

interface Heartbeat {
  id: string;
  user_id: string;
  name: string;
  token: string;
  interval_seconds: number;
  grace_seconds: number;
  status: HeartbeatStatus;
  last_ping_at: string | null;
  next_expected_at: string | null;
  created_at: string;
}

interface HeartbeatPing {
  id: string;
  event_type: "PING" | "FAIL" | "MISSED";
  method: string | null;
  user_agent: string | null;
  message: string | null;
  created_at: string;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  "https://pulseup-vkjg.onrender.com";

const INTERVAL_OPTIONS = [
  { label: "Every 1 minute (testing)", value: 60 },
  { label: "Every 5 minutes", value: 300 },
  { label: "Every 15 minutes", value: 900 },
  { label: "Every 30 minutes", value: 1800 },
  { label: "Every 1 hour", value: 3600 },
  { label: "Every 6 hours", value: 21600 },
  { label: "Every 24 hours", value: 86400 },
];

const GRACE_OPTIONS = [
  { label: "30 seconds (testing)", value: 30 },
  { label: "1 minute", value: 60 },
  { label: "5 minutes", value: 300 },
  { label: "15 minutes", value: 900 },
  { label: "30 minutes", value: 1800 },
];

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`;
  return `${Math.round(seconds / 86400)}d`;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "Never";
  const diffSec = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  const abs = Math.abs(diffSec);
  const unit =
    abs < 60
      ? `${abs}s`
      : abs < 3600
        ? `${Math.floor(abs / 60)}m`
        : abs < 86400
          ? `${Math.floor(abs / 3600)}h`
          : `${Math.floor(abs / 86400)}d`;
  return diffSec >= 0 ? `${unit} ago` : `in ${unit}`;
}

function getStatusBadge(status: HeartbeatStatus) {
  switch (status) {
    case "UP":
      return {
        label: "Healthy",
        classes:
          "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        dot: "bg-emerald-500",
      };
    case "DOWN":
      return {
        label: "Missed / Down",
        classes: "border-destructive/30 bg-destructive/10 text-destructive",
        dot: "bg-destructive",
      };
    case "PAUSED":
      return {
        label: "Paused",
        classes: "border-border bg-muted text-muted-foreground",
        dot: "bg-muted-foreground",
      };
    default:
      return {
        label: "Waiting for first ping",
        classes: "border-primary/30 bg-primary/10 text-primary",
        dot: "bg-primary",
      };
  }
}

function getIntegrationCode(tab: SnippetTab, pingUrl: string): string {
  const failUrl = `${pingUrl}/fail`;

  switch (tab) {
    case "curl":
      return `# Success ping (run at the end of your script)
curl -fsS -m 10 --retry 3 ${pingUrl}

# Explicit failure ping (triggers an immediate DOWN alert)
curl -fsS -m 10 -X POST ${failUrl} \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Backup exited with code 1"}'`;

    case "node":
      return `try {
  await runYourScheduledJob();
  await fetch("${pingUrl}", { method: "POST" });
} catch (err) {
  await fetch("${failUrl}", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: err instanceof Error ? err.message : String(err) }),
  });
  throw err;
}`;

    case "python":
      return `import requests

try:
    run_your_scheduled_job()
    requests.post("${pingUrl}", timeout=10)
except Exception as err:
    requests.post("${failUrl}", json={"message": str(err)}, timeout=10)
    raise`;

    case "crontab":
      return `# Runs every hour; pings PulseUp on success, or /fail if the command errors
0 * * * * /path/to/your-script.sh && curl -fsS -m 10 ${pingUrl} || curl -fsS -m 10 "${failUrl}?msg=cron+command+failed"`;
  }
}

export default function HeartbeatDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading: authLoading } = useUser();

  const id = Array.isArray(params.id) ? params.id[0] : params.id;

  const [heartbeat, setHeartbeat] = useState<Heartbeat | null>(null);
  const [pings, setPings] = useState<HeartbeatPing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Edit form state
  const [editName, setEditName] = useState("");
  const [editInterval, setEditInterval] = useState(3600);
  const [editGrace, setEditGrace] = useState(300);
  const [savingEdit, setSavingEdit] = useState(false);

  // Snippets state
  const [snippetTab, setSnippetTab] = useState<SnippetTab>("curl");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (isRefresh = false) => {
      if (!id) return;
      if (isRefresh) setRefreshing(true);
      setError(null);

      try {
        const res = await apiFetch<{
          heartbeat: Heartbeat;
          pings: HeartbeatPing[];
        }>(`/heartbeats/${id}`);

        setHeartbeat(res.heartbeat);
        setPings(res.pings);
        setEditName(res.heartbeat.name);
        setEditInterval(res.heartbeat.interval_seconds);
        setEditGrace(res.heartbeat.grace_seconds);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load cron monitor"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  useEffect(() => {
    if (!authLoading && user && id) {
      loadDetail();
    }
  }, [authLoading, user, id, loadDetail]);

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!heartbeat || !editName.trim()) return;

    setSavingEdit(true);
    setError(null);
    setSavedNotice(null);

    try {
      const res = await apiFetch<{ heartbeat: Heartbeat }>(
        `/heartbeats/${heartbeat.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            name: editName.trim(),
            interval_seconds: editInterval,
            grace_seconds: editGrace,
          }),
        }
      );
      setHeartbeat(res.heartbeat);
      setSavedNotice("Schedule updated.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update schedule"
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleTrigger(kind: "ping" | "fail") {
    if (!heartbeat) return;
    setBusy(true);
    setError(null);

    try {
      const url =
        kind === "fail"
          ? `${API_BASE}/ping/${heartbeat.token}/fail`
          : `${API_BASE}/ping/${heartbeat.token}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message:
            kind === "fail"
              ? "Manual test failure from dashboard"
              : "Manual test ping from dashboard",
        }),
      });
      if (!res.ok) {
        throw new Error(`Endpoint returned HTTP ${res.status}`);
      }
      await loadDetail(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePause() {
    if (!heartbeat) return;
    setBusy(true);
    setError(null);

    const nextStatus: HeartbeatStatus =
      heartbeat.status === "PAUSED"
        ? heartbeat.last_ping_at
          ? "UP"
          : "WAITING"
        : "PAUSED";

    try {
      const res = await apiFetch<{ heartbeat: Heartbeat }>(
        `/heartbeats/${heartbeat.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      setHeartbeat(res.heartbeat);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!heartbeat) return;
    setBusy(true);

    try {
      await apiFetch(`/heartbeats/${heartbeat.id}`, { method: "DELETE" });
      router.push("/dashboard/heartbeats");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete monitor");
      setBusy(false);
    }
  }

  async function copyText(key: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  if (loading || authLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (!heartbeat) {
    return (
      <div className="space-y-4">
        <Button
          render={<Link href="/dashboard/heartbeats" />}
          nativeButton={false}
          variant="ghost"
          size="sm"
          className="-ml-2"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Cron Jobs
        </Button>
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {error ?? "Cron monitor not found."}
          </CardContent>
        </Card>
      </div>
    );
  }

  const badge = getStatusBadge(heartbeat.status);
  const pingUrl = `${API_BASE}/ping/${heartbeat.token}`;
  const snippetCode = getIntegrationCode(snippetTab, pingUrl);

  return (
    <div className="space-y-6">
      <Button
        render={<Link href="/dashboard/heartbeats" />}
        nativeButton={false}
        variant="ghost"
        size="sm"
        className="-ml-2"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back to Cron Jobs
      </Button>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">
              {heartbeat.name}
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.classes}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
              {badge.label}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Expected every {formatDuration(heartbeat.interval_seconds)} with a{" "}
            {formatDuration(heartbeat.grace_seconds)} grace period.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => loadDetail(true)}
            disabled={refreshing || busy}
            aria-label="Refresh details"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || heartbeat.status === "PAUSED"}
            onClick={() => handleTrigger("ping")}
          >
            <Activity className="mr-1.5 h-3.5 w-3.5" />
            Send Ping
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || heartbeat.status === "PAUSED"}
            onClick={() => handleTrigger("fail")}
          >
            <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
            Test Fail
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={handleTogglePause}
          >
            {heartbeat.status === "PAUSED" ? (
              <>
                <Play className="mr-1.5 h-3.5 w-3.5" />
                Resume
              </>
            ) : (
              <>
                <Pause className="mr-1.5 h-3.5 w-3.5" />
                Pause
              </>
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={busy}
            onClick={handleDelete}
            className="text-muted-foreground hover:text-destructive"
            aria-label="Delete cron monitor"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Last Ping
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold">
            {formatRelativeTime(heartbeat.last_ping_at)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Next Deadline
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold">
            {heartbeat.status === "UP"
              ? formatRelativeTime(heartbeat.next_expected_at)
              : "—"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Schedule
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold">
            {formatDuration(heartbeat.interval_seconds)}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              (+{formatDuration(heartbeat.grace_seconds)})
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Recent Events
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold">{pings.length}</CardContent>
        </Card>
      </div>

      {/* Integration Snippets */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Integration Snippets</CardTitle>
          <CardDescription>
            Call the ping URL when your job succeeds, or append{" "}
            <code className="rounded bg-muted px-1 py-0.5">/fail</code> to
            trigger an immediate outage alert.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "curl", label: "cURL" },
                  { id: "node", label: "Node.js" },
                  { id: "python", label: "Python" },
                  { id: "crontab", label: "Crontab" },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={snippetTab === tab.id ? "default" : "outline"}
                  onClick={() => setSnippetTab(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => copyText("snippet", snippetCode)}
            >
              {copiedKey === "snippet" ? (
                <>
                  <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy Snippet
                </>
              )}
            </Button>
          </div>

          <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-4 font-mono text-xs leading-relaxed">
            <code>{snippetCode}</code>
          </pre>
        </CardContent>
      </Card>

      {/* Edit Schedule */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Schedule Settings</CardTitle>
          <CardDescription>
            Adjust the job name, expected interval, or grace buffer without
            changing your ping URL.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="edit-name">Job Name</Label>
                <Input
                  id="edit-name"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-interval">Expected Interval</Label>
                <select
                  id="edit-interval"
                  value={editInterval}
                  onChange={(e) => setEditInterval(Number(e.target.value))}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-grace">Grace Period</Label>
                <select
                  id="edit-grace"
                  value={editGrace}
                  onChange={(e) => setEditGrace(Number(e.target.value))}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {GRACE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-emerald-600 dark:text-emerald-400">
                {savedNotice ?? ""}
              </span>
              <Button type="submit" size="sm" disabled={savingEdit}>
                {savingEdit ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                )}
                Save Changes
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Ping & Event History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-primary" />
            Recent Ping History
          </CardTitle>
          <CardDescription>
            Last 50 pings, explicit script failures, and missed deadlines.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pings.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
              No pings recorded yet. Click <strong>Send Ping</strong> above or
              run the cURL snippet to log your first check-in.
            </div>
          ) : (
            <div className="divide-y rounded-lg border">
              {pings.map((item) => {
                const isPing = item.event_type === "PING";
                const isFail = item.event_type === "FAIL";

                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-2.5">
                      {isPing ? (
                        <Activity className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      ) : isFail ? (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                      )}

                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          <span>
                            {isPing
                              ? "Ping Received"
                              : isFail
                                ? "Failure Reported"
                                : "Deadline Missed"}
                          </span>
                          {item.method && (
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-normal text-muted-foreground">
                              {item.method}
                            </span>
                          )}
                        </div>
                        {item.message && (
                          <p className="text-xs text-muted-foreground">
                            {item.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-xs text-muted-foreground sm:text-right">
                      <div>{formatRelativeTime(item.created_at)}</div>
                      <div className="text-[11px]">
                        {new Date(item.created_at).toLocaleString()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
