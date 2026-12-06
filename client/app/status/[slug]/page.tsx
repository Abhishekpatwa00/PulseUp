"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface PublicCheck {
  status: "UP" | "DOWN";
  latency_ms: number | null;
  status_code: number | null;
  created_at: string;
}

interface PublicMonitor {
  id: string;
  name: string;
  url: string;
  status: "UP" | "DOWN" | string;
  last_checked_at: string | null;
  uptime_percent: number | null;
  avg_latency_ms: number | null;
  recent_checks: PublicCheck[];
}

interface PublicHeartbeat {
  id: string;
  name: string;
  status: "WAITING" | "UP" | "DOWN";
  last_ping_at: string | null;
  interval_seconds: number;
}

interface PublicIncident {
  id: string;
  monitor_name: string;
  error_message: string | null;
  started_at: string;
  resolved_at: string | null;
}

interface StatusPageData {
  page: {
    slug: string;
    title: string;
  };
  overall_status: "OPERATIONAL" | "PARTIAL_OUTAGE" | "MAJOR_OUTAGE";
  monitors: PublicMonitor[];
  heartbeats: PublicHeartbeat[];
  incidents: PublicIncident[];
  generated_at: string;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  "https://pulseup-vkjg.onrender.com";

function formatRelative(iso: string | null): string {
  if (!iso) return "Never";
  const sec = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

function formatIncidentDuration(start: string, end: string | null): string {
  const endMs = end ? new Date(end).getTime() : Date.now();
  const sec = Math.max(0, Math.round((endMs - new Date(start).getTime()) / 1000));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export default function PublicStatusPage() {
  const params = useParams();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;

  const [data, setData] = useState<StatusPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(
    async (isRefresh = false) => {
      if (!slug) return;
      if (isRefresh) setRefreshing(true);
      setError(null);
      setNotFound(false);

      try {
        const res = await fetch(`${API_BASE}/status/${encodeURIComponent(slug)}`, {
          cache: "no-store",
        });

        if (res.status === 404) {
          setNotFound(true);
          setData(null);
          return;
        }

        if (!res.ok) {
          throw new Error(`Server returned HTTP ${res.status}`);
        }

        const json: StatusPageData = await res.json();
        setData(json);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load status page"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [slug]
  );

  useEffect(() => {
    loadStatus();
    const timer = setInterval(() => loadStatus(true), 60_000);
    return () => clearInterval(timer);
  }, [loadStatus]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-12">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 text-center">
        <Activity className="mb-4 h-10 w-10 text-muted-foreground" />
        <h1 className="text-2xl font-bold">Status Page Not Found</h1>
        <p className="mt-2 mb-6 text-sm text-muted-foreground">
          No public status page exists at{" "}
          <code className="rounded bg-muted px-1.5 py-0.5">/status/{slug}</code>.
        </p>
        <Button render={<Link href="/" />} nativeButton={false} variant="outline">
          Go to PulseUp
        </Button>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-sm text-destructive">{error ?? "Unable to load status."}</p>
        <Button onClick={() => loadStatus(true)} variant="outline" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const isOperational = data.overall_status === "OPERATIONAL";
  const isMajor = data.overall_status === "MAJOR_OUTAGE";

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl space-y-8 px-4 py-10">
        {/* Top Bar */}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {data.page.title}
            </h1>
            <p className="text-xs text-muted-foreground">
              Live uptime &amp; incident status · Updated{" "}
              {formatRelative(data.generated_at)}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadStatus(true)}
            disabled={refreshing}
          >
            <RefreshCw
              className={`mr-2 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </header>

        {/* Overall Banner */}
        <div
          className={`flex items-center gap-3 rounded-xl border p-5 ${
            isOperational
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : isMajor
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
          }`}
        >
          {isOperational ? (
            <CheckCircle2 className="h-6 w-6 shrink-0" />
          ) : isMajor ? (
            <XCircle className="h-6 w-6 shrink-0" />
          ) : (
            <AlertTriangle className="h-6 w-6 shrink-0" />
          )}
          <div>
            <p className="text-base font-semibold">
              {isOperational
                ? "All Systems Operational"
                : isMajor
                  ? "Major System Outage"
                  : "Partial System Outage"}
            </p>
            <p className="text-xs opacity-85">
              Monitoring {data.monitors.length} endpoint
              {data.monitors.length === 1 ? "" : "s"}
              {data.heartbeats.length > 0
                ? ` and ${data.heartbeats.length} scheduled job${data.heartbeats.length === 1 ? "" : "s"}`
                : ""}
              .
            </p>
          </div>
        </div>

        {/* Monitored Endpoints */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Services</CardTitle>
            <CardDescription>
              Each bar represents a recent automated check (oldest to newest).
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {data.monitors.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No active monitors configured yet.
              </p>
            ) : (
              data.monitors.map((monitor) => {
                const isUp = monitor.status === "UP";
                const bars = monitor.recent_checks;
                const emptySlots = Math.max(0, 30 - bars.length);

                return (
                  <div key={monitor.id} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{monitor.name}</span>
                        <a
                          href={monitor.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-muted-foreground hover:text-foreground"
                          aria-label={`Open ${monitor.name}`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>

                      <div className="flex items-center gap-3 text-xs">
                        {monitor.avg_latency_ms !== null && (
                          <span className="text-muted-foreground">
                            {monitor.avg_latency_ms}ms avg
                          </span>
                        )}
                        {monitor.uptime_percent !== null && (
                          <span className="font-mono font-medium">
                            {monitor.uptime_percent}%
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-medium ${
                            isUp
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {isUp ? "Operational" : "Down"}
                        </span>
                      </div>
                    </div>

                    {/* 30-check uptime bar */}
                    <div className="flex h-7 items-stretch gap-1">
                      {Array.from({ length: emptySlots }).map((_, idx) => (
                        <div
                          key={`empty-${idx}`}
                          className="flex-1 rounded-xs bg-muted/60"
                          title="No check recorded"
                        />
                      ))}
                      {bars.map((check, idx) => (
                        <div
                          key={`${monitor.id}-${idx}`}
                          className={`flex-1 rounded-xs transition-opacity hover:opacity-80 ${
                            check.status === "UP"
                              ? "bg-emerald-500"
                              : "bg-destructive"
                          }`}
                          title={`${check.status}${check.status_code ? ` (HTTP ${check.status_code})` : ""}${check.latency_ms ? ` · ${check.latency_ms}ms` : ""} · ${new Date(check.created_at).toLocaleString()}`}
                        />
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Scheduled Cron Jobs (only shown if user has active heartbeats) */}
        {data.heartbeats.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-primary" />
                Background Jobs &amp; Crons
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y">
              {data.heartbeats.map((hb) => (
                <div
                  key={hb.id}
                  className="flex items-center justify-between py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-medium">{hb.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Last check-in: {formatRelative(hb.last_ping_at)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      hb.status === "UP"
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : hb.status === "DOWN"
                          ? "bg-destructive/10 text-destructive"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {hb.status === "UP"
                      ? "Healthy"
                      : hb.status === "DOWN"
                        ? "Missed"
                        : "Waiting"}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Recent Incidents */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent Incidents</CardTitle>
          </CardHeader>
          <CardContent>
            {data.incidents.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No incidents recorded.
              </p>
            ) : (
              <div className="divide-y">
                {data.incidents.map((inc) => {
                  const resolved = Boolean(inc.resolved_at);
                  return (
                    <div
                      key={inc.id}
                      className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">
                            {inc.monitor_name}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              resolved
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                : "bg-destructive/10 text-destructive"
                            }`}
                          >
                            {resolved ? "Resolved" : "Ongoing"}
                          </span>
                        </div>
                        {inc.error_message && (
                          <p className="text-xs text-muted-foreground">
                            {inc.error_message}
                          </p>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground sm:text-right">
                        <div>
                          Duration:{" "}
                          {formatIncidentDuration(inc.started_at, inc.resolved_at)}
                        </div>
                        <div className="text-[11px]">
                          {new Date(inc.started_at).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <footer className="pt-4 text-center text-xs text-muted-foreground">
          Powered by{" "}
          <Link href="/" className="font-medium text-foreground hover:underline">
            PulseUp
          </Link>
        </footer>
      </div>
    </div>
  );
}
