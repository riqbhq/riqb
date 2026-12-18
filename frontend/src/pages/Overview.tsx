import type { ComponentType, ReactNode } from "react";
import { Link } from "react-router";
import {
  Activity,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  Cpu,
  HardDrive,
  MemoryStick,
  OctagonAlert,
  Server,
  ShieldCheck,
  TriangleAlert,
  XCircle,
  type LucideProps,
} from "lucide-react";
import { api, type HealthState } from "../lib/api";
import { usePolling, useNow } from "../hooks/usePolling";
import { useLiveData } from "../context/live-context";
import { useI18n } from "../i18n/context";
import { localizeServerText } from "../i18n/server-text";
import { formatBytes, formatDuration, formatMs, formatPercent, formatRate, formatTimeSeconds, timeAgo } from "../lib/format";
import { CPU_SERIES, MEMORY_SERIES, pct, pctAxis, toTimePoints } from "../lib/series";
import { cx, levelColor } from "../lib/status";
import { Sparkline, TimeSeriesChart } from "../components/charts";
import {
  Card,
  CardHeader,
  DemoBadge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Meter,
  PageHeader,
  SeverityBadge,
  Skeleton,
  StatusBadge,
  StatusDot,
} from "../components/ui";

const HEALTH_BANNER: Record<
  HealthState,
  { title: string; icon: ComponentType<LucideProps>; ring: string; iconClass: string; glow: string }
> = {
  pending: {
    title: "Waiting for the first health checks",
    icon: Clock,
    ring: "border-line-strong",
    iconClass: "bg-surface-3 text-ink-2",
    glow: "from-brand/8",
  },
  healthy: {
    title: "All systems operational",
    icon: ShieldCheck,
    ring: "border-good/30",
    iconClass: "bg-good/15 text-good-ink",
    glow: "from-good/12",
  },
  degraded: {
    title: "Degraded performance",
    icon: TriangleAlert,
    ring: "border-warning/30",
    iconClass: "bg-warning/15 text-warning",
    glow: "from-warning/10",
  },
  critical: {
    title: "Major incident in progress",
    icon: OctagonAlert,
    ring: "border-critical/35",
    iconClass: "bg-critical/15 text-critical-ink",
    glow: "from-critical/12",
  },
};

function StatTile({
  label,
  value,
  sub,
  icon: Icon,
  children,
  loading,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon: ComponentType<LucideProps>;
  children?: ReactNode;
  loading?: boolean;
}) {
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-3">{label}</p>
        <Icon className="size-4 text-ink-3" aria-hidden />
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-3 h-8 w-24" />
          <Skeleton className="mt-3 h-3 w-32" />
        </>
      ) : (
        <>
          <p className="mt-2 text-[28px] font-semibold leading-none tracking-tight text-ink">{value}</p>
          {sub && <p className="mt-2 text-xs text-ink-3">{sub}</p>}
        </>
      )}
      {children && <div className="mt-auto pt-4">{children}</div>}
    </Card>
  );
}

export default function OverviewPage() {
  const { t, lang } = useI18n();
  const { overview, settings } = useLiveData();
  const now = useNow(5000);
  const history = usePolling(() => api.history(900), 5000);
  const current = usePolling(api.currentMetrics, 5000);
  const services = usePolling(() => api.services(0), 5000);
  const alerts = usePolling(() => api.alerts("active"), 5000);

  const ov = overview.data;
  const th = settings.data?.thresholds;
  const points = toTimePoints(history.data?.points);
  const cpuValues = points.map((p) => p.cpu ?? 0);
  const memValues = points.map((p) => p.memory ?? 0);
  const diskValues = points.map((p) => p.disk ?? 0);
  const snap = current.data;

  if (overview.error && !ov) {
    return (
      <Card>
        <ErrorState error={overview.error} onRetry={overview.refresh} />
      </Card>
    );
  }

  const banner = ov ? HEALTH_BANNER[ov.health] : undefined;
  const BannerIcon = banner?.icon ?? Activity;
  const unhealthy = ov ? ov.services.down + ov.services.degraded : 0;

  return (
    <>
      <PageHeader
        title={t("Infrastructure overview")}
        description={t("Real-time health of your hosts and services, refreshed every 5 seconds.")}
      />

      {/* Health banner */}
      <Card className={cx("relative mb-6 overflow-hidden", banner?.ring)}>
        <div
          className={cx(
            "pointer-events-none absolute inset-0 bg-gradient-to-r to-transparent rtl:bg-gradient-to-l",
            banner?.glow,
          )}
        />
        <div className="relative flex flex-wrap items-center gap-5 p-5 sm:p-6">
          <span className={cx("grid size-12 place-items-center rounded-xl", banner?.iconClass ?? "bg-surface-3")}>
            <BannerIcon className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-3">{t("Overall health")}</p>
            {ov ? (
              <>
                <h2 className="mt-1 text-xl font-semibold text-ink">{banner && t(banner.title)}</h2>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {ov.health_reasons
                    .filter((reason) => ov.health !== "healthy" || reason !== "All systems operational")
                    .map((reason) => (
                    <li
                      key={reason}
                      className="rounded-full border border-line-strong bg-surface-2/80 px-2.5 py-0.5 text-xs text-ink-2"
                    >
                      {localizeServerText(lang, reason)}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <Skeleton className="mt-2 h-6 w-64" />
            )}
          </div>
          <div className="text-end text-xs text-ink-3">
            <p>{t("Last measurement")}</p>
            <p className="mt-0.5 font-medium text-ink-2 tabular">
              {ov ? formatTimeSeconds(ov.timestamp) : "—"}
            </p>
          </div>
        </div>
      </Card>

      {/* Host KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label={t("CPU utilization")}
          icon={Cpu}
          loading={!ov}
          value={formatPercent(ov?.cpu_percent)}
          sub={snap ? t("{count} logical cores", { count: snap.cpu_per_core.length }) : undefined}
        >
          <Meter
            label={t("CPU utilization")}
            value={ov?.cpu_percent ?? 0}
            color={levelColor(ov?.cpu_percent ?? 0, th?.cpu_warning ?? 75, th?.cpu_critical ?? 90, "var(--color-series-cpu)")}
          />
          <div className="mt-3">
            <Sparkline values={cpuValues} color="var(--color-series-cpu)" />
          </div>
        </StatTile>
        <StatTile
          label={t("Memory utilization")}
          icon={MemoryStick}
          loading={!ov}
          value={formatPercent(ov?.memory_percent)}
          sub={snap ? t("{used} of {total}", { used: formatBytes(snap.memory_used_bytes), total: formatBytes(snap.memory_total_bytes) }) : undefined}
        >
          <Meter
            label={t("Memory utilization")}
            value={ov?.memory_percent ?? 0}
            color={levelColor(ov?.memory_percent ?? 0, th?.memory_warning ?? 80, th?.memory_critical ?? 92, "var(--color-series-memory)")}
          />
          <div className="mt-3">
            <Sparkline values={memValues} color="var(--color-series-memory)" />
          </div>
        </StatTile>
        <StatTile
          label={t("Disk utilization")}
          icon={HardDrive}
          loading={!ov}
          value={formatPercent(ov?.disk_percent)}
          sub={snap ? t("{used} of {total}", { used: formatBytes(snap.disk_used_bytes), total: formatBytes(snap.disk_total_bytes) }) : undefined}
        >
          <Meter
            label={t("Disk utilization")}
            value={ov?.disk_percent ?? 0}
            color={levelColor(ov?.disk_percent ?? 0, th?.disk_warning ?? 85, th?.disk_critical ?? 95, "var(--color-series-disk)")}
          />
          <div className="mt-3">
            <Sparkline values={diskValues} color="var(--color-series-disk)" />
          </div>
        </StatTile>
        <StatTile
          label={t("System uptime")}
          icon={Clock}
          loading={!ov}
          value={formatDuration(ov?.uptime_seconds)}
          sub={snap ? t(snap.process_count === 1 ? "{count} running process" : "{count} running processes", { count: snap.process_count }) : undefined}
        >
          <div className="grid grid-cols-2 gap-3 border-t border-line pt-3 text-xs">
            <div>
              <p className="text-ink-3">{t("Network in")}</p>
              <p className="mt-0.5 font-medium text-ink tabular">
                {snap ? formatRate(snap.network_recv_bytes_per_sec) : "—"}
              </p>
            </div>
            <div>
              <p className="text-ink-3">{t("Network out")}</p>
              <p className="mt-0.5 font-medium text-ink tabular">
                {snap ? formatRate(snap.network_sent_bytes_per_sec) : "—"}
              </p>
            </div>
          </div>
        </StatTile>
      </div>

      {/* Service KPIs */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={t("Monitored services")} icon={Server} loading={!ov} value={ov?.services.total ?? 0} sub={t("HTTP health checks")} />
        <StatTile
          label={t("Healthy services")}
          icon={CheckCircle2}
          loading={!ov}
          value={<span className="text-good-ink">{ov?.services.up ?? 0}</span>}
          sub={ov && ov.services.total ? t("{percent}% of fleet operational", { percent: Math.round((100 * ov.services.up) / ov.services.total) }) : t("No services yet")}
        />
        <StatTile
          label={t("Unhealthy services")}
          icon={XCircle}
          loading={!ov}
          value={<span className={unhealthy ? "text-critical-ink" : "text-ink"}>{unhealthy}</span>}
          sub={ov ? t("{down} down · {degraded} degraded", { down: ov.services.down, degraded: ov.services.degraded }) : undefined}
        />
        <StatTile
          label={t("Active alerts")}
          icon={BellRing}
          loading={!ov}
          value={<span className={ov?.alerts.critical ? "text-critical-ink" : ov?.alerts.active ? "text-warning" : "text-ink"}>{ov?.alerts.active ?? 0}</span>}
          sub={ov ? t("{critical} critical · {warning} warning · {resolved} resolved (24h)", { critical: ov.alerts.critical, warning: ov.alerts.warning, resolved: ov.alerts.resolved_last_24h }) : undefined}
        />
      </div>

      {/* Chart + services */}
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title={t("CPU & memory utilization")}
            subtitle={t("Last 15 minutes · sampled every {seconds}s", { seconds: history.data?.interval_seconds ?? 5 })}
            icon={Activity}
            actions={
              <Link to="/infrastructure" className="btn-ghost text-xs">
                {t("Details")} <ArrowRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
              </Link>
            }
          />
          <div className="p-5">
            {history.error && !history.data ? (
              <ErrorState error={history.error} onRetry={history.refresh} compact />
            ) : !history.data ? (
              <Skeleton className="h-[280px] w-full" />
            ) : points.length < 2 ? (
              <EmptyState title={t("Collecting samples…")} description={t("The chart appears after the first few measurements.")} />
            ) : (
              <TimeSeriesChart
                data={points}
                series={[CPU_SERIES, MEMORY_SERIES]}
                format={pct}
                axisFormat={pctAxis}
                height={280}
              />
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title={t("Service health")}
            subtitle={t("Latest health check per service")}
            icon={Server}
            actions={
              <Link to="/services" className="btn-ghost text-xs">
                {t("All")} <ArrowRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
              </Link>
            }
          />
          {services.error && !services.data ? (
            <ErrorState error={services.error} onRetry={services.refresh} compact />
          ) : !services.data ? (
            <LoadingBlock rows={5} />
          ) : services.data.length === 0 ? (
            <EmptyState title={t("No services monitored")} description={t("Add an HTTP endpoint from Settings.")} />
          ) : (
            <ul className="divide-y divide-line">
              {services.data.map((s) => (
                <li key={s.definition.id} className="flex items-center gap-3 px-5 py-3">
                  <StatusDot status={s.status} pulse={s.status === "down"} />
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                      <span className="truncate">{s.definition.name}</span>
                      {s.definition.demo && <DemoBadge />}
                    </p>
                    <p className="text-xs text-ink-3">
                      {t("{latency} · checked {ago}", { latency: formatMs(s.last_response_time_ms), ago: timeAgo(s.last_checked, now) })}
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Active alerts */}
      <Card className="mt-6">
        <CardHeader
          title={t("Active alerts")}
          subtitle={t("Threshold breaches and service incidents that are still firing")}
          icon={BellRing}
          actions={
            <Link to="/alerts" className="btn-ghost text-xs">
              {t("Alert center")} <ArrowRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
            </Link>
          }
        />
        {alerts.error && !alerts.data ? (
          <ErrorState error={alerts.error} onRetry={alerts.refresh} compact />
        ) : !alerts.data ? (
          <LoadingBlock rows={3} />
        ) : alerts.data.length === 0 ? (
          <EmptyState icon={ShieldCheck} title={t("No active alerts")} description={t("Everything is within its thresholds.")} />
        ) : (
          <ul className="divide-y divide-line">
            {alerts.data.slice(0, 5).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <SeverityBadge severity={a.severity} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{localizeServerText(lang, a.title)}</p>
                  <p className="truncate text-xs text-ink-3">{localizeServerText(lang, a.message)}</p>
                </div>
                <span className="text-xs text-ink-3 tabular">{t("started {ago}", { ago: timeAgo(a.started_at, now) })}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
