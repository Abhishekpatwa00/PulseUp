import Link from "next/link";
import {
  Activity,
  BarChart3,
  Bell,
  CheckCircle2,
  Clock,
  PauseCircle,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LandingNavbar } from "@/components/marketing/landing-navbar";
import { HeroCta } from "@/components/marketing/hero-cta";

const FEATURES = [
  {
    icon: Zap,
    title: "Distributed Job Scheduling",
    description:
      "Powered by BullMQ and Redis to execute recurring HTTP health checks down to 30-second intervals independently of your API.",
  },
  {
    icon: Bell,
    title: "Smart Discord Alerts",
    description:
      "Filters out transient blips by opening an incident after 2 consecutive failures, then fires DOWN and RECOVERED embeds automatically.",
  },
  {
    icon: BarChart3,
    title: "24h Uptime & Latency Stats",
    description:
      "Inspect 24-hour uptime percentages, UP-only average latency, status codes, and full incident timelines in one view.",
  },
  {
    icon: PauseCircle,
    title: "Non-Destructive Pause & Resume",
    description:
      "Stop background pings cleanly during maintenance windows without losing a single historical check or incident record.",
  },
  {
    icon: ShieldCheck,
    title: "Multi-Tenant Security",
    description:
      "Every endpoint is protected with Supabase JWT verification and PostgreSQL Row-Level Security scoped to your account.",
  },
  {
    icon: Clock,
    title: "Incident State Tracking",
    description:
      "Automatically records outage start times, error reasons, and exact recovery durations so postmortems take seconds.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Add your endpoint",
    description:
      "Enter a friendly name, target URL, and check interval (30s, 1m, 5m, or 15m) from your dashboard.",
  },
  {
    step: "02",
    title: "Automated workers ping",
    description:
      "Background workers check your URL on schedule and log HTTP status codes and response latency.",
  },
  {
    step: "03",
    title: "Get alerted & recover fast",
    description:
      "Receive instant Discord notifications on confirmed downtime and track recovery right from the monitor view.",
  },
];

const PREVIEW_MONITORS = [
  {
    name: "Production API",
    url: "https://api.myapp.dev/health",
    status: "Operational",
    uptime: "99.98%",
    latency: "142ms",
    isUp: true,
  },
  {
    name: "Auth Service",
    url: "https://auth.myapp.dev/status",
    status: "Operational",
    uptime: "100.00%",
    latency: "89ms",
    isUp: true,
  },
  {
    name: "Webhook Worker",
    url: "https://hooks.myapp.dev/ping",
    status: "Degraded",
    uptime: "98.40%",
    latency: "612ms",
    isUp: false,
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <LandingNavbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-4 pt-20 pb-16 text-center md:pt-28 md:pb-24">
          <Badge variant="outline" className="mb-6 gap-2 px-3 py-1 text-xs">
            <span className="h-2 w-2 rounded-full bg-primary" />
            Automated HTTP Uptime &amp; Incident Monitoring
          </Badge>

          <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">
            Keep a live{" "}
            <span className="text-primary">Pulse</span> on every endpoint you
            ship
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base text-muted-foreground sm:text-lg">
            <span className="font-semibold text-foreground">
              <span className="text-primary">Pulse</span>Up
            </span>{" "}
            runs scheduled health checks on your APIs and websites, tracks
            24-hour latency trends, and alerts your team on Discord the moment
            something goes down.
          </p>

          <div className="mt-8 flex justify-center">
            <HeroCta />
          </div>

          {/* Dashboard Preview Mockup */}
          <div className="mx-auto mt-14 max-w-4xl rounded-xl border bg-muted/30 p-3 shadow-sm sm:p-5">
            <div className="rounded-lg border bg-background p-4 text-left sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b pb-4">
                <div className="flex items-center gap-2 font-semibold">
                  <Activity className="h-4 w-4 text-primary" />
                  <span>
                    <span className="text-primary">Pulse</span>Up Overview
                  </span>
                </div>
                <Badge className="bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400">
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                  All Core Systems Monitored
                </Badge>
              </div>

              <div className="space-y-3">
                {PREVIEW_MONITORS.map((item) => (
                  <div
                    key={item.name}
                    className="flex flex-col justify-between gap-3 rounded-lg border p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            item.isUp ? "bg-emerald-500" : "bg-amber-500"
                          }`}
                        />
                        <p className="truncate text-sm font-medium">
                          {item.name}
                        </p>
                      </div>
                      <p className="mt-0.5 truncate pl-4 text-xs text-muted-foreground">
                        {item.url}
                      </p>
                    </div>

                    <div className="flex items-center gap-5 pl-4 text-xs sm:pl-0">
                      <div>
                        <span className="block text-muted-foreground">
                          24h Uptime
                        </span>
                        <span className="font-mono font-semibold text-foreground">
                          {item.uptime}
                        </span>
                      </div>
                      <div>
                        <span className="block text-muted-foreground">
                          Avg Latency
                        </span>
                        <span className="font-mono font-semibold text-foreground">
                          {item.latency}
                        </span>
                      </div>
                      <Badge
                        variant={item.isUp ? "secondary" : "destructive"}
                        className="hidden sm:inline-flex"
                      >
                        {item.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="border-t bg-muted/20 py-20">
          <div className="mx-auto max-w-6xl px-4">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Built for reliable backend monitoring
              </h2>
              <p className="mt-3 text-muted-foreground">
                No bloated dashboards—just fast ping workers, accurate incident
                tracking, and actionable alerts.
              </p>
            </div>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <Card key={feature.title} className="bg-background">
                    <CardHeader>
                      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-5 w-5" />
                      </div>
                      <CardTitle className="text-base">
                        {feature.title}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="text-sm text-muted-foreground">
                      {feature.description}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-t py-20">
          <div className="mx-auto max-w-6xl px-4">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Up and running in under a minute
              </h2>
              <p className="mt-3 text-muted-foreground">
                Point{" "}
                <span className="font-medium text-foreground">
                  <span className="text-primary">Pulse</span>Up
                </span>{" "}
                at any public HTTP or HTTPS endpoint and let the worker queue
                handle the rest.
              </p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-xl border bg-card p-6 text-card-foreground"
                >
                  <span className="font-mono text-sm font-bold text-primary">
                    {item.step}
                  </span>
                  <h3 className="mt-2 text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="border-t bg-muted/20 py-20">
          <div className="mx-auto max-w-4xl px-4">
            <Card className="border-primary/20 bg-background text-center">
              <CardContent className="px-6 py-12 sm:px-12">
                <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Ready to monitor your services with{" "}
                  <span className="text-primary">Pulse</span>Up?
                </h2>
                <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
                  Create an account, add your first endpoint, and get real-time
                  visibility into uptime and latency in seconds.
                </p>
                <div className="mt-7 flex justify-center">
                  <HeroCta showSecondary={false} />
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t bg-background py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-muted-foreground sm:flex-row">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <Activity className="h-4 w-4 text-primary" />
            <span>
              <span className="text-primary">Pulse</span>Up
            </span>
          </div>

          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
            <Link href="/signup" className="hover:text-foreground">
              Sign up
            </Link>
            <Link href="/dashboard" className="hover:text-foreground">
              Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
