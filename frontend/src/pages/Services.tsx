import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Activity, ExternalLink, Gauge, RefreshCw, Search, Server, X } from "lucide-react";
import { api, type CheckResult, type ServiceState, type ServiceStatus } from "../lib/api";
import { usePolling, useNow } from "../hooks/usePolling";
import { formatDateTime, formatMs, formatPercent, formatTimeSeconds, timeAgo } from "../lib/format";
import { cx } from "../lib/status";
import { useI18n, type Lang } from "../i18n/context";
import { localizeServerText } from "../i18n/server-text";
import { SimpleBarChart } from "../components/charts";
import {
  Card,
  CardHeader,
  DemoBadge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Segmented,
  StatusBadge,
  StatusDot,
} from "../components/ui";

const RECENT = 30;

type Filter = "all" | ServiceStatus;

function checkColor(check: CheckResult, thresholdMs: number): string {
  if (!check.success) return "var(--color-critical)";
  if ((check.response_time_ms ?? 0) > thresholdMs) return "var(--color-warning)";
  return "var(--color-good)";
}

function checkLabel(check: CheckResult, thresholdMs: number, lang: Lang): string {
  const ar = lang === "ar";
  if (!check.success) return check.error ? localizeServerText(lang, check.error) : ar ? "فشل" : "Failed";
  if ((check.response_time_ms ?? 0) > thresholdMs) return ar ? "بطيء" : "Slow";
  return ar ? "سليم" : "OK";
}

/** Status-page style strip: one bar per recent check, newest on the right. */
function CheckStrip({ service }: { service: ServiceState }) {
  const { t, lang } = useI18n();
  const threshold = service.definition.latency_threshold_ms;
  const checks = service.history.slice(-RECENT);
  const pad = RECENT - checks.length;
  return (
    <div className="flex h-6 items-end gap-[2px]" dir="ltr" aria-label={t("Last {count} health checks", { count: checks.length })}>
      {Array.from({ length: pad }, (_, i) => (
        <span key={`pad-${i}`} className="h-full w-1 rounded-sm bg-surface-3" />
      ))}
      {checks.map((c) => (
        <span
          key={c.timestamp}
          title={`${formatTimeSeconds(c.timestamp)} · ${checkLabel(c, threshold, lang)} · ${formatMs(c.response_time_ms)}`}
          className="h-full w-1 rounded-sm transition-opacity hover:opacity-70"
          style={{ background: checkColor(c, threshold) }}
        />
      ))}
    </div>
  );
}

function ServiceDrawer({ serviceId, onClose }: { serviceId: string; onClose: () => void }) {
  const { t, lang } = useI18n();
  const detail = usePolling(() => api.service(serviceId), 5000, serviceId);
  const [checking, setChecking] = useState(false);
  const s = detail.data;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const runCheck = async () => {
    setChecking(true);
    try {
      await api.checkService(serviceId);
      await detail.refresh();
    } finally {
      setChecking(false);
    }
  };

  const threshold = s?.definition.latency_threshold_ms ?? 0;
  const bars = (s?.history ?? []).slice(-60).map((c) => ({
    label: c.timestamp,
    value: c.response_time_ms ?? 0,
    color: checkColor(c, threshold),
    detail: c.success ? `HTTP ${c.status_code}` : checkLabel(c, threshold, lang),
  }));

  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={t("Service details")}>
      <button type="button" className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} aria-label={t("Close details")} />
      <aside className="absolute inset-y-0 end-0 flex w-full max-w-xl animate-fade-in flex-col border-s border-line bg-overlay shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-line px-6 py-5">
          <div className="min-w-0">
            {s ? (
              <>
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-lg font-semibold text-ink">{s.definition.name}</h2>
                  {s.definition.demo && <DemoBadge />}
                </div>
                <a
                  href={s.definition.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-ink-3 hover:text-brand"
                  dir="ltr"
                >
                  {s.definition.method} {s.definition.url}
                  <ExternalLink className="size-3 shrink-0" aria-hidden />
                </a>
              </>
            ) : (
              <h2 className="text-lg font-semibold text-ink">{t("Loading…")}</h2>
            )}
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={t("Close")}>
            <X className="size-4" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {detail.error && !s ? (
            <ErrorState error={detail.error} onRetry={detail.refresh} />
          ) : !s ? (
            <LoadingBlock rows={8} />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <StatusBadge status={s.status} />
                <button type="button" className="btn-primary" onClick={runCheck} disabled={checking}>
                  <RefreshCw className={cx("size-3.5", checking && "animate-spin")} aria-hidden />
                  {checking ? t("Checking…") : t("Run check now")}
                </button>
              </div>

              {s.last_error && (
                <p className={cx("rounded-lg border px-3 py-2 text-xs", s.status === "down" ? "border-critical/30 bg-critical/10 text-critical-ink" : "border-warning/30 bg-warning/10 text-warning")}>
                  {localizeServerText(lang, s.last_error)}
                </p>
              )}

              <dl className="grid grid-cols-3 gap-3">
                {[
                  ["Uptime", formatPercent(s.uptime_percent, 2)],
                  ["Avg response", formatMs(s.avg_response_time_ms)],
                  ["Last response", formatMs(s.last_response_time_ms)],
                  ["Checks", String(s.total_checks)],
                  ["Failures", String(s.total_failures)],
                  ["Failure streak", String(s.consecutive_failures)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-line bg-surface px-3 py-2.5">
                    <dt className="text-[11px] text-ink-3">{t(label)}</dt>
                    <dd className="mt-0.5 text-sm font-semibold text-ink tabular">{value}</dd>
                  </div>
                ))}
              </dl>

              <section>
                <h3 className="mb-1 text-sm font-semibold text-ink">{t("Response time")}</h3>
                <p className="mb-3 text-xs text-ink-3">{t("Last {count} checks · threshold {threshold}", { count: bars.length, threshold: formatMs(threshold) })}</p>
                <ul className="mb-2 flex flex-wrap gap-4 text-xs text-ink-2" aria-label={t("Legend")}>
                  <li className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-good" />{t("Healthy")}</li>
                  <li className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-warning" />{t("Slow")}</li>
                  <li className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-critical" />{t("Failed")}</li>
                </ul>
                {bars.length === 0 ? (
                  <EmptyState title={t("No checks yet")} />
                ) : (
                  <SimpleBarChart
                    data={bars}
                    height={180}
                    domain={[0, "auto"]}
                    format={(v) => formatMs(v)}
                    xLabel={(l) => formatTimeSeconds(l)}
                  />
                )}
              </section>

              <section>
                <h3 className="mb-3 text-sm font-semibold text-ink">{t("Configuration")}</h3>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
                  {[
                    ["Group", s.definition.group],
                    ["Check interval", t("{seconds}s", { seconds: s.definition.interval_seconds })],
                    ["Timeout", t("{seconds}s", { seconds: s.definition.timeout_seconds })],
                    ["Expected status", s.definition.expected_status.join(", ")],
                    ["Latency threshold", formatMs(s.definition.latency_threshold_ms)],
                    ["Down after", t("{count} failed checks", { count: s.definition.failure_threshold })],
                    ["Last success", formatDateTime(s.last_success)],
                    ["Last failure", formatDateTime(s.last_failure)],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3 border-b border-line py-1.5">
                      <dt className="text-ink-3">{t(label)}</dt>
                      <dd className="text-end font-medium text-ink-2">{value}</dd>
                    </div>
                  ))}
                </dl>
                {s.definition.description && <p className="mt-3 text-xs text-ink-3">{s.definition.description}</p>}
              </section>

              <section>
                <h3 className="mb-3 text-sm font-semibold text-ink">{t("Check history")}</h3>
                <div className="overflow-hidden rounded-lg border border-line">
                  <table className="w-full text-xs">
                    <thead className="bg-surface text-ink-3">
                      <tr>
                        <th className="px-3 py-2 text-start font-medium">{t("Time")}</th>
                        <th className="px-3 py-2 text-start font-medium">{t("Result")}</th>
                        <th className="px-3 py-2 text-start font-medium">HTTP</th>
                        <th className="px-3 py-2 text-end font-medium">{t("Latency")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {[...s.history].reverse().slice(0, 25).map((c) => (
                        <tr key={c.timestamp}>
                          <td className="px-3 py-2 text-ink-2 tabular">{formatTimeSeconds(c.timestamp)}</td>
                          <td className="px-3 py-2">
                            <span className="inline-flex items-center gap-1.5 text-ink-2">
                              <span className="size-1.5 rounded-full" style={{ background: checkColor(c, threshold) }} />
                              <span className="max-w-56 truncate" title={checkLabel(c, threshold, lang)}>{checkLabel(c, threshold, lang)}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-ink-2">{c.status_code ?? "—"}</td>
                          <td className="px-3 py-2 text-end text-ink-2 tabular">{formatMs(c.response_time_ms)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

export default function ServicesPage() {
  const { t } = useI18n();
  const services = usePolling(() => api.services(RECENT), 5000);
  const now = useNow(5000);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  // The open drawer lives in the URL (?service=<id>) so it can be linked to.
  const [params, setParams] = useSearchParams();
  const selected = params.get("service");
  const setSelected = (id: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set("service", id);
        else next.delete("service");
        return next;
      },
      { replace: true },
    );
  const [checking, setChecking] = useState<string | null>(null);

  const list = useMemo(() => services.data ?? [], [services.data]);
  const counts = useMemo(() => {
    const c = { all: list.length, up: 0, degraded: 0, down: 0, pending: 0 };
    for (const s of list) c[s.status] += 1;
    return c;
  }, [list]);

  const visible = list.filter((s) => {
    if (filter !== "all" && s.status !== filter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [s.definition.name, s.definition.id, s.definition.url, s.definition.group].some((v) => v.toLowerCase().includes(q));
  });

  const runCheck = async (id: string) => {
    setChecking(id);
    try {
      await api.checkService(id);
      await services.refresh();
    } finally {
      setChecking(null);
    }
  };

  const avgUptime = list.length
    ? list.reduce((sum, s) => sum + (s.uptime_percent ?? 0), 0) / list.length
    : null;
  const avgLatency = list.filter((s) => s.avg_response_time_ms != null);

  return (
    <>
      <PageHeader
        title={t("Service monitoring")}
        description={t("HTTP health checks with response-time tracking and failure detection.")}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Monitored", value: counts.all, icon: Server, tone: "text-ink" },
          { label: "Operational", value: counts.up, icon: Activity, tone: "text-good-ink" },
          { label: "Fleet uptime", value: formatPercent(avgUptime, 2), icon: Gauge, tone: "text-ink" },
          {
            label: "Avg response",
            value: avgLatency.length
              ? formatMs(avgLatency.reduce((sum, s) => sum + (s.avg_response_time_ms ?? 0), 0) / avgLatency.length)
              : "—",
            icon: Activity,
            tone: "text-ink",
          },
        ].map(({ label, value, icon: Icon, tone }) => (
          <Card key={label} className="flex items-center gap-4 p-5">
            <span className="rounded-lg border border-line-strong bg-surface-2 p-2 text-ink-2">
              <Icon className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-xs text-ink-3">{t(label)}</p>
              <p className={cx("text-xl font-semibold tabular", tone)}>{services.data ? value : "—"}</p>
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title={t("Endpoints")}
          subtitle={t("Click a service to see its response-time history and check log")}
          icon={Server}
          actions={
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("Search services")}
                  aria-label={t("Search services")}
                  className="input w-48 py-1.5 ps-8 text-xs"
                />
              </div>
              <Segmented<Filter>
                label={t("Filter by status")}
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: t("All"), count: counts.all },
                  { value: "up", label: t("Up"), count: counts.up },
                  { value: "degraded", label: t("Degraded"), count: counts.degraded },
                  { value: "down", label: t("Down"), count: counts.down },
                ]}
              />
            </>
          }
        />
        {services.error && !services.data ? (
          <ErrorState error={services.error} onRetry={services.refresh} />
        ) : !services.data ? (
          <LoadingBlock rows={6} />
        ) : list.length === 0 ? (
          <EmptyState icon={Server} title={t("No services monitored yet")} description={t("Add an HTTP endpoint from the Settings page or the services.yaml file.")} />
        ) : visible.length === 0 ? (
          <EmptyState icon={Search} title={t("No matching services")} description={t("Try a different search or status filter.")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-ink-3">
                  <th className="px-5 py-2.5 text-start font-medium">{t("Service")}</th>
                  <th className="px-5 py-2.5 text-start font-medium">{t("Status")}</th>
                  <th className="px-5 py-2.5 text-end font-medium">{t("Response")}</th>
                  <th className="px-5 py-2.5 text-end font-medium">{t("Uptime")}</th>
                  <th className="px-5 py-2.5 text-start font-medium">{t("Last {count} checks", { count: RECENT })}</th>
                  <th className="px-5 py-2.5 text-start font-medium">{t("Last check")}</th>
                  <th className="px-5 py-2.5"><span className="sr-only">{t("Actions")}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((s) => (
                  <tr
                    key={s.definition.id}
                    className="cursor-pointer transition-colors hover:bg-surface-2/60"
                    onClick={() => setSelected(s.definition.id)}
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <StatusDot status={s.status} pulse={s.status === "down"} />
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 font-medium text-ink">
                            {s.definition.name}
                            {s.definition.demo && <DemoBadge />}
                          </p>
                          <p className="max-w-64 truncate font-mono text-[11px] text-ink-3" title={s.definition.url} dir="ltr">
                            {s.definition.url}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-end tabular">
                      <p className="font-medium text-ink">{formatMs(s.last_response_time_ms)}</p>
                      <p className="text-[11px] text-ink-3">{t("avg {value}", { value: formatMs(s.avg_response_time_ms) })}</p>
                    </td>
                    <td className="px-5 py-3.5 text-end font-medium text-ink tabular">{formatPercent(s.uptime_percent, 1)}</td>
                    <td className="px-5 py-3.5">
                      <CheckStrip service={s} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs">
                      <p className="text-ink-2">{timeAgo(s.last_checked, now)}</p>
                      <p className="text-ink-3">{t("last OK {ago}", { ago: timeAgo(s.last_success, now) })}</p>
                    </td>
                    <td className="px-5 py-3.5 text-end">
                      <button
                        type="button"
                        className="btn-ghost px-2 py-1 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          void runCheck(s.definition.id);
                        }}
                        disabled={checking === s.definition.id}
                        aria-label={t("Run health check for {name}", { name: s.definition.name })}
                      >
                        <RefreshCw className={cx("size-3.5", checking === s.definition.id && "animate-spin")} aria-hidden />
                        <span className="hidden 2xl:inline">{t("Check")}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected && <ServiceDrawer serviceId={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
