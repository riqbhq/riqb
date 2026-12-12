import type { MetricPoint } from "./api";
import type { Series, TimePoint } from "../components/charts";
import { formatPercent } from "./format";

export const CPU_SERIES: Series = { key: "cpu", name: "CPU", color: "var(--color-series-cpu)" };
export const MEMORY_SERIES: Series = {
  key: "memory",
  name: "Memory",
  color: "var(--color-series-memory)",
};
export const DISK_SERIES: Series = { key: "disk", name: "Disk", color: "var(--color-series-disk)" };
export const RX_SERIES: Series = {
  key: "recv",
  name: "Received",
  color: "var(--color-series-cpu)",
};
export const TX_SERIES: Series = {
  key: "sent",
  name: "Transmitted",
  color: "var(--color-series-memory)",
};

export function toTimePoints(points: MetricPoint[] | undefined): TimePoint[] {
  return (points ?? []).map((p) => ({
    t: new Date(p.timestamp).getTime(),
    cpu: p.cpu_percent,
    memory: p.memory_percent,
    disk: p.disk_percent,
    sent: p.network_sent_bytes_per_sec,
    recv: p.network_recv_bytes_per_sec,
  }));
}

export const pct = (v: number) => formatPercent(v);
export const pctAxis = (v: number) => `${Math.round(v)}%`;
