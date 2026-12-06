"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, Settings , Clock } from "lucide-react";
import { useUser } from "@/context/user-context";
import { apiFetch, type Monitor } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AddMonitorDialog } from "@/components/monitors/add-monitor-dialog";
import { MonitorCard } from "@/components/monitors/monitor-card";

type FilterStatus = "ALL" | "UP" | "DOWN" | "PAUSED";

export default function DashboardPage() {
  const { user, loading: authLoading } = useUser();

  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterStatus>("ALL");

  const loadMonitors = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);

    try {
      const res = await apiFetch<{ monitors: Monitor[] }>("/monitors");
      setMonitors(res.monitors);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load monitors");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      loadMonitors();
    }
  }, [authLoading, user, loadMonitors]);

  const total = monitors.length;
  const upCount = monitors.filter((m) => m.is_active && m.status === "UP").length;
  const downCount = monitors.filter(
    (m) => m.is_active && m.status === "DOWN"
  ).length;
  const pausedCount = monitors.filter((m) => !m.is_active).length;

  const filteredMonitors = monitors.filter((m) => {
    if (filter === "PAUSED") return !m.is_active;
    if (filter === "UP") return m.is_active && m.status === "UP";
    if (filter === "DOWN") return m.is_active && m.status === "DOWN";
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Monitors</h1>
          <p className="text-sm text-muted-foreground">
            Track uptime, response times, and incidents across your endpoints.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => loadMonitors(true)}
            disabled={refreshing || loading}
            aria-label="Refresh monitors"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
          </Button>
          <Button render={<Link href="/dashboard/settings"/>} variant="outline">

              <Settings className="mr-1 h-4 w-4" />
              Settings

          </Button>
          <Button render={<Link href="/dashboard/heartbeats"/>} variant="outline">

              <Clock className="mr-1 h-4 w-4" />
              Cron Jobs

          </Button>
          <AddMonitorDialog
            onCreated={(newMonitor) =>
              setMonitors((prev) => [newMonitor, ...prev])
            }
          />
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Monitors
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{total}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Operational
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {upCount}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Down
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-destructive">
            {downCount}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Paused
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-muted-foreground">
            {pausedCount}
          </CardContent>
        </Card>
      </div>

      {/* Status Filter Pills */}
      {monitors.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "ALL", label: `All (${total})` },
              { key: "UP", label: `Operational (${upCount})` },
              { key: "DOWN", label: `Down (${downCount})` },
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

      {/* Monitor Grid */}
      {loading || authLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-32 w-full rounded-xl" />
          ))}
        </div>
      ) : monitors.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <p className="font-medium">No monitors yet</p>
            <p className="mt-1 mb-4 text-sm text-muted-foreground">
              Add your first URL to start automated uptime checks.
            </p>
            <AddMonitorDialog
              onCreated={(newMonitor) =>
                setMonitors((prev) => [newMonitor, ...prev])
              }
            />
          </CardContent>
        </Card>
      ) : filteredMonitors.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No monitors match the selected filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredMonitors.map((monitor) => (
            <MonitorCard
              key={monitor.id}
              monitor={monitor}
              onUpdated={(updated) =>
                setMonitors((prev) =>
                  prev.map((m) => (m.id === updated.id ? updated : m))
                )
              }
              onDeleted={(deletedId) =>
                setMonitors((prev) => prev.filter((m) => m.id !== deletedId))
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
