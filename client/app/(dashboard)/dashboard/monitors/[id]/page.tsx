"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useUser } from "@/context/user-context";
import {
  apiFetch,
  type Monitor,
  type MonitorCheck,
  type MonitorDetailResponse,
} from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const CHECKS_PER_PAGE = 10;

type CheckWithTimestamp = MonitorCheck & {
  checked_at?: string;
  timestamp?: string;
};

function getCheckTimestamp(check: CheckWithTimestamp): string | null {
  return check.checked_at ?? check.created_at ?? check.timestamp ?? null;
}

function formatShortTime(iso: string | null) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatFullTime(iso: string | null) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

function formatDuration(startedAt: string, resolvedAt: string | null) {
  const start = new Date(startedAt).getTime();
  const end = resolvedAt ? new Date(resolvedAt).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end)) return "—";
  const totalSec = Math.max(0, Math.floor((end - start) / 1000));

  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export default function MonitorDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useUser();

  const [data, setData] = useState<MonitorDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"checks" | "incidents">("checks");
  const [checksPage, setChecksPage] = useState(1);

  const loadDetail = useCallback(
    async (isRefresh = false) => {
      if (!params.id) return;
      if (isRefresh) setRefreshing(true);
      setError(null);

      try {
        const res = await apiFetch<MonitorDetailResponse>(
          `/monitors/${params.id}`
        );
        setData(res);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load monitor details"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [params.id]
  );

  useEffect(() => {
    if (!authLoading && user) {
      loadDetail();
    }
  }, [authLoading, user, loadDetail]);

  async function handleToggle(checked: boolean) {
    if (!data) return;
    setToggling(true);
    try {
      const res = await apiFetch<{ monitor: Monitor }>(
        `/monitors/${data.monitor.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ is_active: checked }),
        }
      );
      setData((prev) => (prev ? { ...prev, monitor: res.monitor } : prev));
      loadDetail(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update monitor");
    } finally {
      setToggling(false);
    }
  }

  async function handleDelete() {
    if (!data) return;
    setDeleting(true);
    try {
      await apiFetch(`/monitors/${data.monitor.id}`, { method: "DELETE" });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete monitor");
      setDeleting(false);
    }
  }

  const chronologicalChecks = useMemo<CheckWithTimestamp[]>(
    () => (data ? ([...data.recentChecks].reverse() as CheckWithTimestamp[]) : []),
    [data]
  );

  const chartMeta = useMemo(() => {
    const width = 800;
    const height = 180;
    const padY = 16;
    const usableH = height - padY * 2;

    const latencies = chronologicalChecks.map((c) => c.latency_ms ?? 0);
    const maxLatency = Math.max(...latencies, 100);
    const minLatency = latencies.length > 0 ? Math.min(...latencies) : 0;

    const points = chronologicalChecks.map((c, idx) => {
      const x =
        chronologicalChecks.length === 1
          ? width / 2
          : (idx / (chronologicalChecks.length - 1)) * width;
      const val = c.latency_ms ?? 0;
      const y = padY + usableH - (val / maxLatency) * usableH;
      return { x, y, check: c };
    });

    const linePath = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");

    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height} L ${points[0].x.toFixed(1)} ${height} Z`
        : "";

    return { width, height, maxLatency, minLatency, points, linePath, areaPath };
  }, [chronologicalChecks]);

  if (loading || authLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Button render={<Link href="/dashboard" className="flex gap-2 items-center"/>} variant="ghost" size="sm">

            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Monitors

        </Button>
        <Card className="border-destructive/30">
          <CardContent className="py-10 text-center">
            <p className="font-medium text-destructive">
              {error || "Monitor not found"}
            </p>
            <Button render={<Link href="/dashboard"/>} variant="outline" className="mt-4">
              Return to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { monitor, stats, recentChecks, incidents } = data;
  const typedRecentChecks = recentChecks as CheckWithTimestamp[];
  const ongoingCount = incidents.filter((i) => !i.resolved_at).length;

  // Pagination math for Recent Checks table
  const totalPages = Math.max(
    1,
    Math.ceil(typedRecentChecks.length / CHECKS_PER_PAGE)
  );
  const currentPage = Math.min(checksPage, totalPages);
  const startIndex = (currentPage - 1) * CHECKS_PER_PAGE;
  const paginatedChecks = typedRecentChecks.slice(
    startIndex,
    startIndex + CHECKS_PER_PAGE
  );

  // Emerald when operational, slate when paused, red only when down
  const chartColor = !monitor.is_active
    ? "#64748b"
    : monitor.status === "DOWN"
      ? "#ef4444"
      : "#10b981";

  function renderStatusBadge() {
    if (!monitor.is_active) {
      return <Badge variant="secondary">Paused</Badge>;
    }
    if (monitor.status === "UP") {
      return (
        <Badge className="bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400">
          Operational
        </Badge>
      );
    }
    if (monitor.status === "DOWN") {
      return <Badge variant="destructive">Down</Badge>;
    }
    return <Badge variant="outline">Pending</Badge>;
  }

  return (
    <div className="space-y-6">
      {/* Back Button */}
      <Button render={<Link href="/dashboard" className="flex gap-2 items-center" />} variant="ghost" size="sm" className="-ml-2">

          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Monitors
      </Button>

      {/* Header & Controls */}
      <div className="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {monitor.name}
            </h1>
            {renderStatusBadge()}
          </div>
          <a
            href={monitor.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline"
          >
            <span className="truncate">{monitor.url}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-xs">
            <span className="text-muted-foreground">
              {monitor.is_active ? "Active" : "Paused"}
            </span>
            <Switch
              checked={monitor.is_active}
              disabled={toggling}
              onCheckedChange={handleToggle}
              aria-label={`Toggle ${monitor.name}`}
            />
          </div>

          <Button
            variant="outline"
            size="icon"
            onClick={() => {
              setChecksPage(1);
              loadDetail(true);
            }}
            disabled={refreshing}
            aria-label="Refresh monitor"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
          </Button>

          <AlertDialog>
            <AlertDialogTrigger render={
              <Button
                variant="outline"
                size="icon"
                className="text-muted-foreground hover:text-destructive"
                disabled={deleting}
                aria-label="Delete monitor"
                />
            }>

                <Trash2 className="h-4 w-4" />

            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {monitor.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  This permanently removes the monitor, stops scheduled checks,
                  and deletes its check and incident history.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDelete}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {/* 24h Stats Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              24h Uptime
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {stats.uptime24h !== null ? `${stats.uptime24h.toFixed(2)}%` : "—"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Avg Latency
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {stats.avgLatencyMs !== null
              ? `${Math.round(stats.avgLatencyMs)} ms`
              : "—"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Checks (24h)
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {stats.totalChecks24h}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Interval
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            Every {monitor.interval_seconds}s
          </CardContent>
        </Card>
      </div>

      {/* Heartbeat Strip + Response Time Chart */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Heartbeat &amp; Response Time
              </CardTitle>
              <CardDescription>
                Last {typedRecentChecks.length} checks
                {chronologicalChecks.length > 0 &&
                  ` • Min ${chartMeta.minLatency}ms / Peak ${chartMeta.maxLatency}ms`}
              </CardDescription>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                Up
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-destructive" />
                Down
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {chronologicalChecks.length === 0 ? (
            <div className="flex h-44 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
              Waiting for the first check to complete...
            </div>
          ) : (
            <>
              {/* Heartbeat Strip */}
              <div className="space-y-1.5">
                <div className="flex h-8 w-full items-stretch gap-1">
                  {chronologicalChecks.map((check) => (
                    <div
                      key={check.id}
                      title={`${check.status} • ${
                        check.latency_ms !== null
                          ? `${check.latency_ms}ms`
                          : "N/A"
                      } • ${formatShortTime(getCheckTimestamp(check))}${
                        check.error_message ? ` • ${check.error_message}` : ""
                      }`}
                      className={`flex-1 rounded-xs transition-opacity hover:opacity-75 ${
                        check.status === "UP"
                          ? "bg-emerald-500"
                          : "bg-destructive"
                      }`}
                    />
                  ))}
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>
                    {formatShortTime(getCheckTimestamp(chronologicalChecks[0]))}
                  </span>
                  <span>
                    {formatShortTime(
                      getCheckTimestamp(
                        chronologicalChecks[chronologicalChecks.length - 1]
                      )
                    )}
                  </span>
                </div>
              </div>

              {/* Latency Chart */}
              <div className="w-full overflow-hidden rounded-lg border bg-muted/20 p-3">
                <svg
                  viewBox={`0 0 ${chartMeta.width} ${chartMeta.height}`}
                  preserveAspectRatio="none"
                  className="h-44 w-full"
                  role="img"
                  aria-label="Response latency chart"
                >
                  <defs>
                    <linearGradient
                      id="pulseLatencyFill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor={chartColor}
                        stopOpacity="0.25"
                      />
                      <stop
                        offset="100%"
                        stopColor={chartColor}
                        stopOpacity="0"
                      />
                    </linearGradient>
                  </defs>

                  {[0.25, 0.5, 0.75].map((ratio) => (
                    <line
                      key={ratio}
                      x1={0}
                      x2={chartMeta.width}
                      y1={chartMeta.height * ratio}
                      y2={chartMeta.height * ratio}
                      stroke="var(--border)"
                      strokeDasharray="4 4"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}

                  {chartMeta.areaPath && (
                    <path
                      d={chartMeta.areaPath}
                      fill="url(#pulseLatencyFill)"
                    />
                  )}

                  {chartMeta.points.length > 1 ? (
                    <path
                      d={chartMeta.linePath}
                      fill="none"
                      stroke={chartColor}
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                    />
                  ) : (
                    <circle
                      cx={chartMeta.points[0].x}
                      cy={chartMeta.points[0].y}
                      r="5"
                      fill={chartColor}
                    />
                  )}
                </svg>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Tabs: Recent Checks / Incidents */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b pb-3">
          <Button
            size="sm"
            variant={activeTab === "checks" ? "default" : "outline"}
            onClick={() => setActiveTab("checks")}
          >
            Recent Checks ({typedRecentChecks.length})
          </Button>
          <Button
            size="sm"
            variant={activeTab === "incidents" ? "default" : "outline"}
            onClick={() => setActiveTab("incidents")}
            className="gap-2"
          >
            <span>Incidents ({incidents.length})</span>
            {ongoingCount > 0 && (
              <span className="h-2 w-2 rounded-full bg-destructive" />
            )}
          </Button>
        </div>

        {activeTab === "checks" ? (
          typedRecentChecks.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No checks logged yet.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-lg border bg-card">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">HTTP Code</th>
                      <th className="px-4 py-3 font-medium">Latency</th>
                      <th className="px-4 py-3 font-medium">Details</th>
                      <th className="px-4 py-3 text-right font-medium">
                        Checked At
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {paginatedChecks.map((check) => (
                      <tr
                        key={check.id}
                        className="transition-colors hover:bg-muted/30"
                      >
                        <td className="px-4 py-3">
                          {check.status === "UP" ? (
                            <Badge className="bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400">
                              UP
                            </Badge>
                          ) : (
                            <Badge variant="destructive">DOWN</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {check.status_code ?? "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {check.latency_ms !== null
                            ? `${check.latency_ms} ms`
                            : "—"}
                        </td>
                        <td className="max-w-[260px] truncate px-4 py-3 text-xs text-muted-foreground">
                          {check.error_message || "OK"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-muted-foreground">
                          {formatFullTime(getCheckTimestamp(check))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                  <p className="text-xs text-muted-foreground">
                    Showing {startIndex + 1}–
                    {Math.min(
                      startIndex + CHECKS_PER_PAGE,
                      typedRecentChecks.length
                    )}{" "}
                    of {typedRecentChecks.length} checks
                  </p>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setChecksPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="mr-1 h-4 w-4" />
                      Previous
                    </Button>
                    <span className="px-2 text-xs text-muted-foreground">
                      Page {currentPage} of {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setChecksPage((p) => Math.min(totalPages, p + 1))
                      }
                      disabled={currentPage === totalPages}
                    >
                      Next
                      <ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )
        ) : incidents.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500" />
              <p className="font-medium">No incidents recorded</p>
              <p className="mt-1 text-sm text-muted-foreground">
                This monitor hasn&apos;t experienced any confirmed outages.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {incidents.map((incident) => {
              const isOngoing = !incident.resolved_at;
              return (
                <Card
                  key={incident.id}
                  className={isOngoing ? "border-destructive/40" : undefined}
                >
                  <CardContent className="flex items-start gap-3 py-4">
                    <div
                      className={`mt-0.5 rounded-md p-2 ${
                        isOngoing
                          ? "bg-destructive/10 text-destructive"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {isOngoing ? (
                        <AlertTriangle className="h-4 w-4" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={isOngoing ? "destructive" : "secondary"}
                        >
                          {isOngoing ? "Ongoing" : "Resolved"}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          Duration:{" "}
                          {formatDuration(
                            incident.started_at,
                            incident.resolved_at
                          )}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm font-medium">
                        {incident.error_message ||
                          "Endpoint failed consecutive checks"}
                      </p>

                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Started {formatFullTime(incident.started_at)}
                        {incident.resolved_at &&
                          ` • Resolved ${formatFullTime(incident.resolved_at)}`}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
