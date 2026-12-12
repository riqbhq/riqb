import { useState, type ReactNode } from "react";
import { Cpu, HardDrive, Info, MemoryStick, Network, ServerCog } from "lucide-react";
import { api } from "../lib/api";
import { usePolling } from "../hooks/usePolling";
import { useLiveData } from "../context/live-context";
import { formatBytes, formatDateTime, formatDuration, formatPercent, formatRate } from "../lib/format";
import { CPU_SERIES, DISK_SERIES, MEMORY_SERIES, RX_SERIES, TX_SERIES, pct, pctAxis, toTimePoints } from "../lib/series";
import { levelColor } from "../lib/status";
import { SimpleBarChart, TimeSeriesChart, type Threshold } from "../components/charts";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Meter,
  PageHeader,
  Segmented,
  Skeleton,
} from "../components/ui";

const RANGES = [
  { value: 300, label: "5m" },
  { value: 900, label: "15m" },
  { value: 1800, label: "30m" },
  { value: 3600, label: "1h" },
];

function thresholdLines(warning?: number, critical?: number): Threshold[] {
  const lines: Threshold[] = [];
  if (warning != null) lines.push({ value: warning, label: `Warning ${warning}%`, color: "var(--color-warning)" });
  if (critical != null) lines.push({ value: critical, label: `Critical ${critical}%`, color: "var(--color-critical)" });
  return lines;
}

function ChartSlot({
  loading,
  error,
  retry,
  enough,
  children,
  height,
}: {
  loading: boolean;
  error?: Error;
  retry: () => void;
  enough: boolean;
  children: ReactNode;
  height: number;
}) {
  if (error && loading) return <ErrorState error={error} onRetry={retry} compact />;
  if (loading) return <Skeleton className="w-full" style={{ height }} />;
  if (!enough)
    return (
      <div style={{ height }} className="grid place-items-center">
        <EmptyState title="Collecting samples…" description="History builds up as CloudPulse samples the host." />
      </div>
    );
  return <>{children}</>;
}

export default function InfrastructurePage() {
  const [range, setRange] = useState(900);
  const { settings } = useLiveData();
  const th = settings.data?.thresholds;
  const history = usePolling(() => api.history(range), 5000, range);
  const current = usePolling(api.currentMetrics, 5000);
  const system = usePolling(api.system, 30_000);
  const disks = usePolling(api.disks, 30_000);

  const points = toTimePoints(history.data?.points);
  const enough = points.length >= 2;
  const loading = !history.data;
  const snap = current.data;

  const cores = (snap?.cpu_per_core ?? []).map((value, i) => ({
    label: String(i),
    value,
    color: levelColor(value, th?.cpu_warning ?? 75, th?.cpu_critical ?? 90, "var(--color-series-cpu)"),
  }));

  return (
    <>
      <PageHeader
        title="Infrastructure metrics"
        description="Host measurements collected with psutil and exported to Prometheus."
        actions={<Segmented label="Time range" options={RANGES} value={range} onChange={setRange} />}
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="CPU utilization"
            subtitle={snap ? `Now ${formatPercent(snap.cpu_percent)} across ${snap.cpu_per_core.length} logical cores` : "—"}
            icon={Cpu}
          />
          <div className="p-5">
            <ChartSlot loading={loading} error={history.error} retry={history.refresh} enough={enough} height={240}>
              <TimeSeriesChart
                data={points}
                series={[CPU_SERIES]}
                format={pct}
                axisFormat={pctAxis}
                height={240}
                thresholds={thresholdLines(th?.cpu_warning, th?.cpu_critical)}
              />
            </ChartSlot>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Memory utilization"
            subtitle={snap ? `${formatBytes(snap.memory_used_bytes)} used of ${formatBytes(snap.memory_total_bytes)} · ${formatBytes(snap.memory_available_bytes)} available` : "—"}
            icon={MemoryStick}
          />
          <div className="p-5">
            <ChartSlot loading={loading} error={history.error} retry={history.refresh} enough={enough} height={240}>
              <TimeSeriesChart
                data={points}
                series={[MEMORY_SERIES]}
                format={pct}
                axisFormat={pctAxis}
                height={240}
                thresholds={thresholdLines(th?.memory_warning, th?.memory_critical)}
              />
            </ChartSlot>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Network throughput"
            subtitle="All interfaces combined, bytes per second"
            icon={Network}
          />
          <div className="p-5">
            <ChartSlot loading={loading} error={history.error} retry={history.refresh} enough={enough} height={240}>
              <TimeSeriesChart
                data={points}
                series={[RX_SERIES, TX_SERIES]}
                format={formatRate}
                axisFormat={(v) => formatBytes(v, 1)}
                yDomain={[0, "auto"]}
                height={240}
              />
            </ChartSlot>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Per-core CPU load"
            subtitle="Current utilization of each logical core"
            icon={Cpu}
          />
          <div className="p-5">
            {current.error && !snap ? (
              <ErrorState error={current.error} onRetry={current.refresh} compact />
            ) : !snap ? (
              <Skeleton className="h-[240px] w-full" />
            ) : (
              <SimpleBarChart
                data={cores}
                format={pctAxis}
                height={240}
                xLabel={(l) => `Core ${l}`}
              />
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Disk utilization trend"
            subtitle="Monitored volume, percent used"
            icon={HardDrive}
          />
          <div className="p-5">
            <ChartSlot loading={loading} error={history.error} retry={history.refresh} enough={enough} height={200}>
              <TimeSeriesChart
                data={points}
                series={[DISK_SERIES]}
                format={pct}
                axisFormat={pctAxis}
                height={200}
                thresholds={thresholdLines(th?.disk_warning, th?.disk_critical)}
              />
            </ChartSlot>
          </div>
        </Card>

        <Card>
          <CardHeader title="Host information" subtitle="Static facts about the monitored machine" icon={ServerCog} />
          {system.error && !system.data ? (
            <ErrorState error={system.error} onRetry={system.refresh} compact />
          ) : !system.data ? (
            <LoadingBlock rows={6} />
          ) : (
            <dl className="grid grid-cols-2 gap-px bg-line">
              {[
                ["Hostname", system.data.hostname],
                ["Operating system", `${system.data.platform} ${system.data.platform_release}`],
                ["Architecture", system.data.architecture],
                ["CPU cores", `${system.data.cpu_count_physical ?? "?"} physical · ${system.data.cpu_count_logical} logical`],
                ["Booted", formatDateTime(system.data.boot_time)],
                ["Uptime", formatDuration(system.data.uptime_seconds)],
                ["Processes", snap ? String(snap.process_count) : "—"],
                ["Load average", snap?.load_average ? snap.load_average.join(" · ") : "Not available"],
                ["Swap usage", snap?.swap_percent != null ? formatPercent(snap.swap_percent) : "Not available"],
                ["Python runtime", system.data.python_version],
              ].map(([label, value]) => (
                <div key={label} className="bg-surface px-5 py-3">
                  <dt className="text-xs text-ink-3">{label}</dt>
                  <dd className="mt-0.5 truncate text-sm font-medium text-ink" title={value}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Storage volumes" subtitle="Every mounted partition visible to the backend" icon={HardDrive} />
        {disks.error && !disks.data ? (
          <ErrorState error={disks.error} onRetry={disks.refresh} compact />
        ) : !disks.data ? (
          <LoadingBlock rows={3} />
        ) : disks.data.length === 0 ? (
          <EmptyState icon={Info} title="No partitions reported" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-ink-3">
                  <th className="px-5 py-2.5 font-medium">Mount point</th>
                  <th className="px-5 py-2.5 font-medium">Device</th>
                  <th className="px-5 py-2.5 font-medium">Filesystem</th>
                  <th className="px-5 py-2.5 text-right font-medium">Used</th>
                  <th className="px-5 py-2.5 text-right font-medium">Total</th>
                  <th className="w-64 px-5 py-2.5 font-medium">Utilization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {disks.data.map((d) => (
                  <tr key={d.mountpoint} className="transition-colors hover:bg-surface-2/60">
                    <td className="px-5 py-3 font-mono text-xs text-ink">{d.mountpoint}</td>
                    <td className="px-5 py-3 font-mono text-xs text-ink-2">{d.device}</td>
                    <td className="px-5 py-3 text-ink-2">{d.fstype || "—"}</td>
                    <td className="px-5 py-3 text-right text-ink-2 tabular">{formatBytes(d.used_bytes)}</td>
                    <td className="px-5 py-3 text-right text-ink-2 tabular">{formatBytes(d.total_bytes)}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Meter
                          label={`${d.mountpoint} utilization`}
                          value={d.percent}
                          color={levelColor(d.percent, th?.disk_warning ?? 85, th?.disk_critical ?? 95, "var(--color-series-disk)")}
                        />
                        <span className="w-12 text-right text-xs font-medium text-ink tabular">{formatPercent(d.percent)}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
