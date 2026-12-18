// Typed client for the RIQB REST API. All requests use relative URLs:
// Vite proxies them in development and nginx proxies them in Docker.

export type ServiceStatus = "up" | "degraded" | "down" | "pending";
// "pending": nothing is wrong yet, but some services have not been checked.
export type HealthState = "pending" | "healthy" | "degraded" | "critical";
export type AlertSeverity = "info" | "warning" | "critical";
export type AlertStatus = "active" | "resolved";

export interface SystemSnapshot {
  timestamp: string;
  cpu_percent: number;
  cpu_per_core: number[];
  memory_percent: number;
  memory_used_bytes: number;
  memory_total_bytes: number;
  memory_available_bytes: number;
  swap_percent: number | null;
  disk_percent: number;
  disk_used_bytes: number;
  disk_total_bytes: number;
  network_sent_bytes_per_sec: number;
  network_recv_bytes_per_sec: number;
  load_average: number[] | null;
  process_count: number;
}

export interface MetricPoint {
  timestamp: string;
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  network_sent_bytes_per_sec: number;
  network_recv_bytes_per_sec: number;
}

export interface MetricsHistory {
  interval_seconds: number;
  points: MetricPoint[];
}

export interface SystemInfo {
  hostname: string;
  platform: string;
  platform_release: string;
  architecture: string;
  python_version: string;
  cpu_count_logical: number;
  cpu_count_physical: number | null;
  boot_time: string;
  uptime_seconds: number;
}

export interface DiskPartition {
  mountpoint: string;
  device: string;
  fstype: string;
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  percent: number;
}

export interface ServiceDefinition {
  id: string;
  name: string;
  url: string;
  method: "GET" | "HEAD";
  interval_seconds: number;
  timeout_seconds: number;
  expected_status: number[];
  latency_threshold_ms: number;
  failure_threshold: number;
  group: string;
  description: string;
  demo: boolean;
}

export interface CheckResult {
  timestamp: string;
  success: boolean;
  status_code: number | null;
  response_time_ms: number | null;
  error: string | null;
}

export interface ServiceState {
  definition: ServiceDefinition;
  status: ServiceStatus;
  last_checked: string | null;
  last_success: string | null;
  last_failure: string | null;
  last_status_code: number | null;
  last_response_time_ms: number | null;
  last_error: string | null;
  consecutive_failures: number;
  consecutive_slow: number;
  total_checks: number;
  total_failures: number;
  uptime_percent: number | null;
  avg_response_time_ms: number | null;
  history: CheckResult[];
}

export interface Alert {
  id: string;
  rule: string;
  target: string;
  severity: AlertSeverity;
  status: AlertStatus;
  source: string;
  title: string;
  message: string;
  value: number | null;
  threshold: number | null;
  started_at: string;
  updated_at: string;
  resolved_at: string | null;
  acknowledged: boolean;
  acknowledged_at: string | null;
}

export interface AlertSummary {
  active: number;
  critical: number;
  warning: number;
  info: number;
  resolved_last_24h: number;
}

export interface ServiceCounts {
  total: number;
  up: number;
  degraded: number;
  down: number;
  pending: number;
}

export interface Overview {
  timestamp: string;
  health: HealthState;
  health_reasons: string[];
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  uptime_seconds: number;
  services: ServiceCounts;
  alerts: AlertSummary;
}

export interface Thresholds {
  cpu_warning: number;
  cpu_critical: number;
  memory_warning: number;
  memory_critical: number;
  disk_warning: number;
  disk_critical: number;
  sustain_samples: number;
}

export interface RuntimeSettings {
  environment: string;
  version: string;
  sample_interval_seconds: number;
  history_size: number;
  thresholds: Thresholds;
  integrations: {
    grafana_url: string;
    prometheus_url: string;
    alertmanager_url: string;
  };
}

export type NewService = Pick<ServiceDefinition, "id" | "name" | "url"> &
  Partial<Omit<ServiceDefinition, "id" | "name" | "url">>;

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface ValidationIssue {
  loc?: (string | number)[];
  msg?: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError(0, "Cannot reach the RIQB API. Is the backend running?"); // localised in i18n/server-text.ts
  }
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
      else if (Array.isArray(body.detail)) {
        message = (body.detail as ValidationIssue[])
          .map((d) => {
            const field = d.loc?.filter((p) => p !== "body").join(".");
            return field ? `${field}: ${d.msg}` : d.msg;
          })
          .join("; ");
      }
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const api = {
  overview: () => request<Overview>("/api/overview"),
  currentMetrics: () => request<SystemSnapshot>("/api/metrics/current"),
  history: (windowSeconds: number) =>
    request<MetricsHistory>(`/api/metrics/history?window=${windowSeconds}`),
  system: () => request<SystemInfo>("/api/system"),
  disks: () => request<DiskPartition[]>("/api/system/disks"),
  services: (historyLimit = 0) =>
    request<ServiceState[]>(`/api/services?history_limit=${historyLimit}`),
  service: (id: string) => request<ServiceState>(`/api/services/${encodeURIComponent(id)}`),
  checkService: (id: string) =>
    request<CheckResult>(`/api/services/${encodeURIComponent(id)}/check`, { method: "POST" }),
  createService: (service: NewService) =>
    request<ServiceState>("/api/services", { method: "POST", body: JSON.stringify(service) }),
  deleteService: (id: string) =>
    request<void>(`/api/services/${encodeURIComponent(id)}`, { method: "DELETE" }),
  alerts: (status?: AlertStatus) =>
    request<Alert[]>(`/api/alerts${status ? `?status=${status}` : ""}`),
  acknowledgeAlert: (id: string) =>
    request<Alert>(`/api/alerts/${encodeURIComponent(id)}/acknowledge`, { method: "POST" }),
  settings: () => request<RuntimeSettings>("/api/settings"),
  updateThresholds: (thresholds: Thresholds) =>
    request<Thresholds>("/api/settings/thresholds", {
      method: "PUT",
      body: JSON.stringify(thresholds),
    }),
};
