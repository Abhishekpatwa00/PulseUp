# PulseUp

A full-stack website uptime monitoring and alerting backend built with **Express**, **TypeScript**, **BullMQ**, **Redis (Upstash)**, and **Supabase**.

PulseUp schedules recurring HTTP health checks in Redis, logs response latency and status history in PostgreSQL, tracks outages with incident deduplication, and fires real-time Discord webhook alerts on downtime and recovery.

---

## Features

- **Distributed Job Scheduling:** Uses BullMQ job schedulers backed by Upstash Redis to execute recurring HTTP pings (`>= 30s` intervals) independently of the HTTP request cycle.
- **Incident State Machine & Deduplicated Alerts:** Opens an incident and sends a Discord **DOWN** embed only after **2 consecutive failures** (filtering out transient network blips). Automatically closes the incident and sends a **RECOVERED** embed with total downtime duration when the target comes back up.
- **Single-Request Monitor Analytics (`GET /monitors/:id`):** Runs recent checks, 24-hour metrics, and incident history queries concurrently via `Promise.all`, computing 24h uptime percentage and `UP`-only average latency server-side.
- **Non-Destructive Pause & Resume (`PATCH /monitors/:id`):** Stops and restarts Redis schedulers while preserving historical `monitor_checks`, resolving any open incident on pause, and resetting `consecutive_failures` on resume.
- **Multi-Tenant Security:** Protects all `/monitors` endpoints with Supabase JWT verification (`requireAuth`), scopes every query by `user_id`, and enforces `SELECT`-only PostgreSQL Row-Level Security (RLS) policies so browser clients cannot desync Postgres and Redis.
- **Self-Healing Worker:** Automatically cleans up orphaned Redis job schedulers if a monitor record is missing (`23503` foreign key guard).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **API Server** | Node.js, Express.js, TypeScript (`tsx`) |
| **Queue & Worker** | BullMQ, ioredis, Upstash Redis |
| **Database & Auth** | Supabase (PostgreSQL, GoTrue JWT Auth, RLS) |
| **Alerting** | Discord Webhooks (native `fetch` + `AbortSignal.timeout`) |
| **Deployment** | Render (combined API + Worker entry point) |

---

## Architecture Overview

```text
Client (Next.js / API Caller)
   │  Authorization: Bearer <Supabase JWT>
   ▼
Express API (src/index.ts)
   ├──► Supabase Postgres (monitors, monitor_checks, incidents)
   └──► Upstash Redis (BullMQ Job Schedulers)
            │
            ▼
       BullMQ Worker (src/worker.ts)
            ├──► HTTP Ping (target URL)
            ├──► Supabase Postgres (insert checks, update monitor state & incidents)
            └──► Discord Webhook (src/alerts.ts — DOWN / RECOVERED embeds)
