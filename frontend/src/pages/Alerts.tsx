import { useMemo, useState } from "react";
import {
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  History,
  OctagonAlert,
  Search,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { api, type Alert, type AlertSeverity } from "../lib/api";
import { usePolling, useNow } from "../hooks/usePolling";
import { formatDateTime, formatDuration, timeAgo } from "../lib/format";
import { SEVERITY, cx } from "../lib/status";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Segmented,
  SeverityBadge,
} from "../components/ui";

type Tab = "active" | "resolved" | "all";
type SeverityFilter = "any" | AlertSeverity;

const SOURCE_LABELS: Record<string, string> = {
  cloudpulse: "CloudPulse",
  alertmanager: "Alertmanager",
};

const RULE_LABELS: Record<string, string> = {
  cpu_usage: "CPU threshold",
  memory_usage: "Memory threshold",
  disk_usage: "Disk threshold",
  service_down: "Service downtime",
  service_latency: "Service latency",
};

function AlertRow({
  alert,
  now,
  onAcknowledge,
  busy,
}: {
  alert: Alert;
  now: number;
  onAcknowledge: (id: string) => void;
  busy: boolean;
}) {
  const resolved = alert.status === "resolved";
  const end = alert.resolved_at ? new Date(alert.resolved_at).getTime() : now;
  const duration = (end - new Date(alert.started_at).getTime()) / 1000;
  const sev = SEVERITY[alert.severity];

  return (
    <li className={cx("relative flex flex-wrap items-start gap-4 px-5 py-4 transition-colors hover:bg-surface-2/50", resolved && "opacity-75")}>
      <span className={cx("absolute inset-y-3 left-0 w-0.5 rounded-full", resolved ? "bg-line-strong" : sev.bar)} aria-hidden />
      <div className="flex w-24 shrink-0 flex-col gap-1.5">
        <SeverityBadge severity={alert.severity} />
        <span
          className={cx(
            "w-fit rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide",
            resolved ? "bg-surface-3 text-ink-3" : "bg-critical/10 text-critical-ink",
          )}
        >
          {resolved ? "Resolved" : "Firing"}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{alert.title}</p>
        <p className="mt-0.5 text-sm text-ink-2">{alert.message || "No description provided."}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
          <span>
            Rule <span className="text-ink-2">{RULE_LABELS[alert.rule] ?? alert.rule}</span>
          </span>
          {alert.target && (
            <span>
              Target <span className="font-mono text-ink-2">{alert.target}</span>
            </span>
          )}
          <span>
            Source <span className="text-ink-2">{SOURCE_LABELS[alert.source] ?? alert.source}</span>
          </span>
          {alert.value != null && alert.threshold != null && (
            <span>
              Value <span className="text-ink-2 tabular">{alert.value.toFixed(1)}</span> / threshold{" "}
              <span className="text-ink-2 tabular">{alert.threshold.toFixed(0)}</span>
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2 text-right text-xs">
        <p className="text-ink-2 tabular" title={formatDateTime(alert.started_at)}>
          Started {formatDateTime(alert.started_at)}
        </p>
        <p className="text-ink-3 tabular">
          {resolved ? `Resolved ${timeAgo(alert.resolved_at, now)} · lasted ${formatDuration(duration)}` : `Firing for ${formatDuration(duration)}`}
        </p>
        {!resolved &&
          (alert.acknowledged ? (
            <span className="inline-flex items-center gap-1 text-good-ink">
              <CheckCheck className="size-3.5" aria-hidden /> Acknowledged
            </span>
          ) : (
            <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => onAcknowledge(alert.id)} disabled={busy}>
              <Check className="size-3.5" aria-hidden /> Acknowledge
            </button>
          ))}
      </div>
    </li>
  );
}

export default function AlertsPage() {
  const alerts = usePolling(() => api.alerts(), 5000);
  const now = useNow(5000);
  const [tab, setTab] = useState<Tab>("active");
  const [severity, setSeverity] = useState<SeverityFilter>("any");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const all = useMemo(() => alerts.data ?? [], [alerts.data]);
  const active = all.filter((a) => a.status === "active");
  const resolved = all.filter((a) => a.status === "resolved");
  const dayAgo = now - 86_400_000;
  const resolved24h = resolved.filter((a) => a.resolved_at && new Date(a.resolved_at).getTime() >= dayAgo);
  const mttr = resolved24h.length
    ? resolved24h.reduce((sum, a) => sum + (new Date(a.resolved_at!).getTime() - new Date(a.started_at).getTime()), 0) /
      resolved24h.length /
      1000
    : null;

  const visible = all.filter((a) => {
    if (tab !== "all" && a.status !== tab) return false;
    if (severity !== "any" && a.severity !== severity) return false;
    const q = query.trim().toLowerCase();
    return !q || [a.title, a.message, a.target, a.rule].some((v) => v.toLowerCase().includes(q));
  });

  const acknowledge = async (id: string) => {
    setBusy(id);
    try {
      await api.acknowledgeAlert(id);
      await alerts.refresh();
    } finally {
      setBusy(null);
    }
  };

  const tiles = [
    { label: "Critical", value: active.filter((a) => a.severity === "critical").length, icon: OctagonAlert, tone: "text-critical-ink" },
    { label: "Warning", value: active.filter((a) => a.severity === "warning").length, icon: TriangleAlert, tone: "text-warning" },
    { label: "Resolved (24h)", value: resolved24h.length, icon: History, tone: "text-ink" },
    { label: "Mean time to resolve", value: mttr == null ? "—" : formatDuration(mttr), icon: ShieldCheck, tone: "text-ink" },
  ];

  return (
    <>
      <PageHeader
        title="Alert center"
        description="Threshold breaches, service incidents and alerts routed from Prometheus Alertmanager."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(({ label, value, icon: Icon, tone }) => (
          <Card key={label} className="flex items-center gap-4 p-5">
            <span className="rounded-lg border border-line-strong bg-surface-2 p-2 text-ink-2">
              <Icon className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-xs text-ink-3">{label}</p>
              <p className={cx("text-xl font-semibold tabular", tone)}>{alerts.data ? value : "—"}</p>
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title="Alerts"
          subtitle="Newest first · alerts resolve automatically when conditions recover"
          icon={BellRing}
          actions={
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search alerts"
                  aria-label="Search alerts"
                  className="input w-44 py-1.5 pl-8 text-xs"
                />
              </div>
              <Segmented<SeverityFilter>
                label="Filter by severity"
                value={severity}
                onChange={setSeverity}
                options={[
                  { value: "any", label: "Any severity" },
                  { value: "critical", label: "Critical" },
                  { value: "warning", label: "Warning" },
                ]}
              />
              <Segmented<Tab>
                label="Alert status"
                value={tab}
                onChange={setTab}
                options={[
                  { value: "active", label: "Active", count: active.length },
                  { value: "resolved", label: "Resolved", count: resolved.length },
                  { value: "all", label: "History", count: all.length },
                ]}
              />
            </>
          }
        />
        {alerts.error && !alerts.data ? (
          <ErrorState error={alerts.error} onRetry={alerts.refresh} />
        ) : !alerts.data ? (
          <LoadingBlock rows={6} />
        ) : visible.length === 0 ? (
          tab === "active" && !query && severity === "any" ? (
            <EmptyState icon={ShieldCheck} title="All clear" description="No alerts are firing. CloudPulse keeps evaluating thresholds in the background." />
          ) : (
            <EmptyState icon={BellOff} title="No alerts match" description="Adjust the filters to see more alerts." />
          )
        ) : (
          <ul className="divide-y divide-line">
            {visible.map((a) => (
              <AlertRow key={a.id} alert={a} now={now} onAcknowledge={acknowledge} busy={busy === a.id} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
