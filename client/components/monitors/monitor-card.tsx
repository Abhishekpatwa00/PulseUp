"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, Trash2 } from "lucide-react";
import { apiFetch, type Monitor } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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

interface MonitorCardProps {
  monitor: Monitor;
  onUpdated: (updated: Monitor) => void;
  onDeleted: (id: string) => void;
}

function formatLastChecked(timestamp: string | null) {
  if (!timestamp) return "Awaiting first check";
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(timestamp).getTime()) / 1000)
  );
  if (diffSec < 60) return `Checked ${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Checked ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `Checked ${diffHr}h ago`;
}

export function MonitorCard({
  monitor,
  onUpdated,
  onDeleted,
}: MonitorCardProps) {
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleToggle(checked: boolean) {
    setToggling(true);
    try {
      const res = await apiFetch<{ monitor: Monitor }>(
        `/monitors/${monitor.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ is_active: checked }),
        }
      );
      onUpdated(res.monitor);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update monitor");
    } finally {
      setToggling(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await apiFetch(`/monitors/${monitor.id}`, { method: "DELETE" });
      onDeleted(monitor.id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete monitor");
      setDeleting(false);
    }
  }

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
    <Card className="transition-colors hover:border-foreground/20">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
        <div className="min-w-0 pr-3">
          <Link
            href={`/dashboard/monitors/${monitor.id}`}
            className="inline-flex items-center gap-1 font-semibold hover:underline"
          >
            <span className="truncate">{monitor.name}</span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
          <p className="truncate text-xs text-muted-foreground">{monitor.url}</p>
        </div>
        {renderStatusBadge()}
      </CardHeader>

      <CardContent className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {monitor.interval_seconds}s
          </span>
          <span>•</span>
          <span>{formatLastChecked(monitor.last_checked_at)}</span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span>{monitor.is_active ? "Active" : "Paused"}</span>
            <Switch
              checked={monitor.is_active}
              disabled={toggling}
              onCheckedChange={handleToggle}
              aria-label={`Toggle ${monitor.name}`}
            />
          </div>

          <AlertDialog>
            <AlertDialogTrigger render={
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                disabled={deleting}
                aria-label={`Delete ${monitor.name}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            }>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {monitor.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  This permanently deletes the monitor along with all recorded
                  checks and incident history.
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
      </CardContent>
    </Card>
  );
}
