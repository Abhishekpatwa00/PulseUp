import { createClient } from "@/lib/supabase/client";

export interface Monitor {
  id: string;
  user_id: string;
  name: string;
  url: string;
  interval_seconds: number;
  status: "UP" | "DOWN" | "PENDING";
  is_active: boolean;
  consecutive_failures: number;
  last_checked_at: string | null;
  created_at: string;
}

export interface MonitorCheck {
  id: string;
  status: "UP" | "DOWN";
  status_code: number | null;
  latency_ms: number | null;
  error_message: string | null;
  checked_at?: string;
  created_at?: string;
}

export interface Incident {
  id: string;
  started_at: string;
  resolved_at: string | null;
  error_message: string | null;
}

export interface MonitorDetailResponse {
  monitor: Monitor;
  stats: {
    uptime24h: number | null;
    avgLatencyMs: number | null;
    totalChecks24h: number;
  };
  recentChecks: MonitorCheck[];
  incidents: Incident[];
}

const API_URL = process.env.NEXT_PUBLIC_API_URL;

export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  if (!API_URL) {
    throw new Error("NEXT_PUBLIC_API_URL is not configured");
  }

  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("Session expired. Please sign in again.");
  }

  const res = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      ...options.headers,
    },
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }

  return data as T;
}
