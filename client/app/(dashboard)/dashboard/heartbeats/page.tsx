"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  X,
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

export type HeartbeatStatus = "WAITING" | "UP" | "DOWN" | "PAUSED";
type FilterStatus = "ALL" | HeartbeatStatus;

export interface Heartbeat {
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
        label: "Missed",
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
        label: "Waiting",
        classes:
          "border-primary/30 bg-primary/10 text-primary",
        dot: "bg-primary",
      };
  }
}

export default function HeartbeatsPage() {
  const { user, loading: authLoading } = useUser();

  const [heartbeats, setHeartbeats] = useState<Heartbeat[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterStatus>("ALL");

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [name, setName] = useState("");
  const [intervalSeconds, setIntervalSeconds] = useState(3600);
  const [graceSeconds, setGraceSeconds] = useState(300);
  const [creating, setCreating] = useState(false);

  // Per-card action state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadHeartbeats = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);

    try {
      const res = await apiFetch<{ heartbeats: Heartbeat[] }>("/heartbeats");
      setHeartbeats(res.heartbeats);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load cron monitors"
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      loadHeartbeats();
    }
  }, [authLoading, user, loadHeartbeats]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    setCreating(true);
    setError(null);

    try {
      const res = await apiFetch<{ heartbeat: Heartbeat }>("/heartbeats", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          interval_seconds: intervalSeconds,
          grace_seconds: graceSeconds,
        }),
      });
      setHeartbeats((prev) => [res.heartbeat, ...prev]);
      setName("");
      setShowCreateForm(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create cron monitor"
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleTogglePause(hb: Heartbeat) {
    setBusyId(hb.id);
    setError(null);

    const nextStatus: HeartbeatStatus =
      hb.status === "PAUSED"
        ? hb.last_ping_at
          ? "UP"
          : "WAITING"
        : "PAUSED";

    try {
      const res = await apiFetch<{ heartbeat: Heartbeat }>(
        `/heartbeats/${hb.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      setHeartbeats((prev) =>
        prev.map((item) => (item.id === hb.id ? res.heartbeat : item))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update cron monitor"
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setError(null);

    try {
      await apiFetch(`/heartbeats/${id}`, { method: "DELETE" });
      setHeartbeats((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete cron monitor"
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleTestPing(hb: Heartbeat) {
    setBusyId(hb.id);
    setError(null);

    try {
      const res = await fetch(`${API_BASE}/ping/${hb.token}`, {
        method: "POST",
      });
      if (!res.ok) {
        throw new Error(`Ping returned HTTP ${res.status}`);
      }
      await loadHeartbeats(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send test ping");
    } finally {
      setBusyId(null);
    }
  }

  async function copyText(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  const total = heartbeats.length;
  const upCount = heartbeats.filter((h) => h.status === "UP").length;
  const downCount = heartbeats.filter((h) => h.status === "DOWN").length;
  const waitingCount = heartbeats.filter((h) => h.status === "WAITING").length;
  const pausedCount = heartbeats.filter((h) => h.status === "PAUSED").length;

  const filtered = heartbeats.filter((h) =>
    filter === "ALL" ? true : h.status === filter
  );

  return (
    <div className="space-y-6">
      <Button render={<Link href="/dashboard"/>} variant="ghost" size="sm" className="-ml-2">

          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to Monitors

      </Button>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Cron &amp; Heartbeat Monitors
          </h1>
          <p className="text-sm text-muted-foreground">
            Monitor scheduled jobs and background scripts—get alerted when an
            expected ping never arrives.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => loadHeartbeats(true)}
            disabled={refreshing || loading}
            aria-label="Refresh cron monitors"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
          </Button>
          <Button onClick={() => setShowCreateForm((prev) => !prev)}>
            {showCreateForm ? (
              <>
                <X className="mr-2 h-4 w-4" />
                Cancel
              </>
            ) : (
              <>
                <Plus className="mr-2 h-4 w-4" />
                New Cron Monitor
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Inline Create Form */}
      {showCreateForm && (
        <Card className="border-primary/30">
          <CardHeader>
            <CardTitle className="text-base">Create Cron Monitor</CardTitle>
            <CardDescription>
              PulseUp will generate a unique ping URL. Call it at the end of
              your cron job or script.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2 sm:col-span-1">
                  <Label htmlFor="hb-name">Job Name</Label>
                  <Input
                    id="hb-name"
                    required
                    placeholder="Nightly Postgres Backup"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="hb-interval">Expected Interval</Label>
                  <select
                    id="hb-interval"
                    value={intervalSeconds}
                    onChange={(e) => setIntervalSeconds(Number(e.target.value))}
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
                  <Label htmlFor="hb-grace">Grace Period</Label>
                  <select
                    id="hb-grace"
                    value={graceSeconds}
                    onChange={(e) => setGraceSeconds(Number(e.target.value))}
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

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowCreateForm(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={creating}>
                  {creating && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Create Monitor
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Jobs
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{total}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Healthy
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {upCount}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Missed / Down
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-destructive">
            {downCount}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Waiting / Paused
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-muted-foreground">
            {waitingCount + pausedCount}
          </CardContent>
        </Card>
      </div>

      {/* Filter Pills */}
      {heartbeats.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "ALL", label: `All (${total})` },
              { key: "UP", label: `Healthy (${upCount})` },
              { key: "DOWN", label: `Missed (${downCount})` },
              { key: "WAITING", label: `Waiting (${waitingCount})` },
              { key: "PAUSED", label: `Paused (${pausedCount})` },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.key}
              variant={filter === tab.key ? "default" : "outline"}
              size="sm"
              onClick={() => setFilter(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Heartbeats List */}
      {loading || authLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : heartbeats.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Activity className="mb-3 h-8 w-8 text-muted-foreground" />
            <p className="font-medium">No cron monitors yet</p>
            <p className="mt-1 mb-4 max-w-md text-sm text-muted-foreground">
              Create a heartbeat URL for your backups, billing scripts, or
              workers. If a job misses its schedule, PulseUp alerts you across
              Discord, Email, and Webhooks.
            </p>
            <Button onClick={() => setShowCreateForm(true)}>
              <Plus className="mr-2 h-4 w-4" />
              New Cron Monitor
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No cron monitors match the selected filter.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((hb) => {
            const badge = getStatusBadge(hb.status);
            const pingUrl = `${API_BASE}/ping/${hb.token}`;
            const curlCmd = `curl -fsS -m 10 --retry 3 ${pingUrl}`;
            const isBusy = busyId === hb.id;

            return (

                <Card key={hb.id}>
                  <CardContent className="space-y-4 pt-6">
                    {/* Top Row: Name, Status, Actions */}
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Link
                          href={`/dashboard/heartbeats/${hb.id}`}
                          className="text-base font-semibold hover:underline"
                        >
                          <h3 className="text-base font-semibold">{hb.name}</h3>
                        </Link>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.classes}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${badge.dot}`}
                            />
                            {badge.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Every {formatDuration(hb.interval_seconds)} (+
                            {formatDuration(hb.grace_seconds)} grace)
                          </span>
                          <span>
                            Last ping:{" "}
                            <strong className="font-medium text-foreground">
                              {formatRelativeTime(hb.last_ping_at)}
                            </strong>
                          </span>
                          {hb.status === "UP" && hb.next_expected_at && (
                            <span>
                              Deadline:{" "}
                              <strong className="font-medium text-foreground">
                                {formatRelativeTime(hb.next_expected_at)}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy || hb.status === "PAUSED"}
                          onClick={() => handleTestPing(hb)}
                        >
                          {isBusy ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Activity className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          Send Ping
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleTogglePause(hb)}
                        >
                          {hb.status === "PAUSED" ? (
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
                          size="icon"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => handleDelete(hb.id)}
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={`Delete ${hb.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Copyable Ping URL + curl */}
                    <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <code className="truncate font-mono text-xs text-foreground">
                        {pingUrl}
                      </code>

                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => copyText(`url-${hb.id}`, pingUrl)}
                        >
                          {copiedKey === `url-${hb.id}` ? (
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

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => copyText(`curl-${hb.id}`, curlCmd)}
                        >
                          {copiedKey === `curl-${hb.id}` ? (
                            <>
                              <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Terminal className="mr-1.5 h-3.5 w-3.5" />
                              Copy cURL
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>


            );
          })}
        </div>
      )}
    </div>
  );
}
