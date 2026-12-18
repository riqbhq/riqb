import { useState, type FormEvent, type ReactNode } from "react";
import {
  BarChart3,
  BellRing,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Plus,
  Server,
  SlidersHorizontal,
  Trash2,
  Workflow,
} from "lucide-react";
import { api, ApiError, type Thresholds } from "../lib/api";
import { usePolling } from "../hooks/usePolling";
import { useLiveData } from "../context/live-context";
import { cx } from "../lib/status";
import { useI18n } from "../i18n/context";
import { localizeApiError } from "../i18n/server-text";
import {
  Card,
  CardHeader,
  DemoBadge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  StatusDot,
} from "../components/ui";

const METRICS: { key: "cpu" | "memory" | "disk"; label: string; color: string }[] = [
  { key: "cpu", label: "CPU utilization", color: "var(--color-series-cpu)" },
  { key: "memory", label: "Memory utilization", color: "var(--color-series-memory)" },
  { key: "disk", label: "Disk utilization", color: "var(--color-series-disk)" },
];

function Notice({ kind, children }: { kind: "success" | "error"; children: ReactNode }) {
  return (
    <p
      role={kind === "error" ? "alert" : "status"}
      className={cx(
        "rounded-lg border px-3 py-2 text-xs",
        kind === "success" ? "border-good/30 bg-good/10 text-good-ink" : "border-critical/30 bg-critical/10 text-critical-ink",
      )}
    >
      {children}
    </p>
  );
}

function ThresholdForm({ initial, onSaved }: { initial: Thresholds; onSaved: () => void }) {
  const { t, lang } = useI18n();
  const [form, setForm] = useState<Thresholds>(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const update = (key: keyof Thresholds, value: string) => setForm((f) => ({ ...f, [key]: Number(value) }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await api.updateThresholds(form);
      setMessage({ kind: "success", text: t("Thresholds saved. New values apply to the next sample.") });
      onSaved();
    } catch (err) {
      setMessage({ kind: "error", text: localizeApiError(lang, err instanceof Error ? err.message : String(err)) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5 p-5">
      {METRICS.map(({ key, label, color }) => {
        const warning = form[`${key}_warning`];
        const critical = form[`${key}_critical`];
        return (
          <fieldset key={key} className="rounded-lg border border-line bg-surface-2/40 p-4">
            <legend className="flex items-center gap-2 px-1 text-sm font-medium text-ink">
              <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />
              {t(label)}
            </legend>
            <div className="relative mb-4 mt-1 h-2 rounded-full bg-surface-3" aria-hidden>
              <div className="absolute inset-y-0 start-0 rounded-s-full" style={{ width: `${warning}%`, background: color, opacity: 0.55 }} />
              <div className="absolute inset-y-0 bg-warning/70" style={{ insetInlineStart: `${warning}%`, width: `${Math.max(0, critical - warning)}%` }} />
              <div className="absolute inset-y-0 end-0 rounded-e-full bg-critical/80" style={{ insetInlineStart: `${critical}%` }} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <label>
                <span className="label">{t("Warning at (%)")}</span>
                <input className="input tabular" type="number" min={1} max={100} step={1} value={warning} onChange={(e) => update(`${key}_warning`, e.target.value)} required />
              </label>
              <label>
                <span className="label">{t("Critical at (%)")}</span>
                <input className="input tabular" type="number" min={1} max={100} step={1} value={critical} onChange={(e) => update(`${key}_critical`, e.target.value)} required />
              </label>
            </div>
          </fieldset>
        );
      })}
      <label className="block">
        <span className="label">{t("Consecutive samples before an alert fires")}</span>
        <input className="input w-32 tabular" type="number" min={1} max={100} value={form.sustain_samples} onChange={(e) => update("sustain_samples", e.target.value)} required />
        <span className="mt-1.5 block text-xs text-ink-3">{t("Suppresses alerts for short spikes. A value of 3 at a 5s interval means 15s of sustained load.")}</span>
      </label>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={() => setForm(initial)} disabled={saving}>
          {t("Reset")}
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? t("Saving…") : t("Save thresholds")}
        </button>
      </div>
    </form>
  );
}

const EMPTY_SERVICE = {
  id: "",
  name: "",
  url: "",
  interval_seconds: 15,
  timeout_seconds: 5,
  latency_threshold_ms: 800,
  failure_threshold: 2,
  expected_status: "200",
  group: "default",
};

function ServiceManager() {
  const { t, lang } = useI18n();
  const services = usePolling(() => api.services(0), 10_000);
  const [form, setForm] = useState(EMPTY_SERVICE);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const set = (key: keyof typeof EMPTY_SERVICE, value: string | number) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const created = await api.createService({
        id: form.id.trim(),
        name: form.name.trim(),
        url: form.url.trim(),
        interval_seconds: Number(form.interval_seconds),
        timeout_seconds: Number(form.timeout_seconds),
        latency_threshold_ms: Number(form.latency_threshold_ms),
        failure_threshold: Number(form.failure_threshold),
        group: form.group.trim() || "default",
        expected_status: form.expected_status
          .split(",")
          .map((v) => Number(v.trim()))
          .filter((v) => Number.isFinite(v) && v > 0),
      });
      setMessage({ kind: "success", text: t("Now monitoring {name}.", { name: created.definition.name }) });
      setForm(EMPTY_SERVICE);
      await services.refresh();
    } catch (err) {
      setMessage({ kind: "error", text: localizeApiError(lang, err instanceof ApiError || err instanceof Error ? err.message : String(err)) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.deleteService(id);
      setConfirming(null);
      await services.refresh();
    } catch (err) {
      setMessage({ kind: "error", text: localizeApiError(lang, err instanceof Error ? err.message : String(err)) });
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <form onSubmit={submit} className="space-y-4 p-5 lg:col-span-3">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">{t("Service ID")}</span>
            <input className="input font-mono" value={form.id} onChange={(e) => set("id", e.target.value.toLowerCase())} placeholder="payments-api" pattern="[a-z0-9][a-z0-9\-]{1,62}" title={t("Lowercase letters, digits and dashes")} required dir="ltr" />
          </label>
          <label>
            <span className="label">{t("Display name")}</span>
            <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder={t("Payments API")} required maxLength={80} />
          </label>
        </div>
        <label className="block">
          <span className="label">{t("Health check URL")}</span>
          <input className="input font-mono" type="url" value={form.url} onChange={(e) => set("url", e.target.value)} placeholder="https://api.example.com/health" required dir="ltr" />
        </label>
        <div className="grid gap-4 sm:grid-cols-4">
          <label>
            <span className="label">{t("Interval (s)")}</span>
            <input className="input tabular" type="number" min={2} max={3600} value={form.interval_seconds} onChange={(e) => set("interval_seconds", e.target.value)} required />
          </label>
          <label>
            <span className="label">{t("Timeout (s)")}</span>
            <input className="input tabular" type="number" min={0.5} max={60} step={0.5} value={form.timeout_seconds} onChange={(e) => set("timeout_seconds", e.target.value)} required />
          </label>
          <label>
            <span className="label">{t("Slow after (ms)")}</span>
            <input className="input tabular" type="number" min={1} value={form.latency_threshold_ms} onChange={(e) => set("latency_threshold_ms", e.target.value)} required />
          </label>
          <label>
            <span className="label">{t("Down after")}</span>
            <input className="input tabular" type="number" min={1} max={20} value={form.failure_threshold} onChange={(e) => set("failure_threshold", e.target.value)} required />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">{t("Expected status codes")}</span>
            <input className="input font-mono" value={form.expected_status} onChange={(e) => set("expected_status", e.target.value)} placeholder="200, 204" required dir="ltr" />
          </label>
          <label>
            <span className="label">{t("Group")}</span>
            <input className="input" value={form.group} onChange={(e) => set("group", e.target.value)} placeholder="default" />
          </label>
        </div>
        {message && <Notice kind={message.kind}>{message.text}</Notice>}
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-ink-3">
            {t("Services added here are kept in memory. Persist them in")}{" "}
            <code className="font-mono text-ink-2">backend/config/services.yaml</code>
          </p>
          <button type="submit" className="btn-primary shrink-0" disabled={saving}>
            <Plus className="size-4" aria-hidden />
            {saving ? t("Adding…") : t("Add service")}
          </button>
        </div>
      </form>

      <div className="border-t border-line lg:col-span-2 lg:border-s lg:border-t-0">
        <p className="px-5 pb-2 pt-5 text-xs font-medium uppercase tracking-wider text-ink-3">{t("Monitored endpoints")}</p>
        {services.error && !services.data ? (
          <ErrorState error={services.error} onRetry={services.refresh} compact />
        ) : !services.data ? (
          <LoadingBlock rows={4} />
        ) : services.data.length === 0 ? (
          <EmptyState icon={Server} title={t("No services yet")} description={t("Use the form to add your first endpoint.")} />
        ) : (
          <ul className="divide-y divide-line">
            {services.data.map((s) => (
              <li key={s.definition.id} className="flex items-center gap-3 px-5 py-2.5">
                <StatusDot status={s.status} />
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-2 text-sm text-ink">
                    <span className="truncate">{s.definition.name}</span>
                    {s.definition.demo && <DemoBadge />}
                  </p>
                  <p className="truncate text-[11px] text-ink-3">{t("every {seconds}s · {group}", { seconds: s.definition.interval_seconds, group: s.definition.group })}</p>
                </div>
                {confirming === s.definition.id ? (
                  <div className="flex gap-1">
                    <button type="button" className="btn bg-critical px-2 py-1 text-xs text-white hover:bg-critical/85" onClick={() => remove(s.definition.id)}>
                      {t("Remove")}
                    </button>
                    <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setConfirming(null)}>
                      {t("Cancel")}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-ink-3 transition-colors hover:bg-critical/10 hover:text-critical-ink"
                    onClick={() => setConfirming(s.definition.id)}
                    aria-label={t("Stop monitoring {name}", { name: s.definition.name })}
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { t } = useI18n();
  const { settings } = useLiveData();
  const s = settings.data;

  const integrations = s
    ? [
        { name: "Grafana", description: t("Dashboards backed by Prometheus"), href: s.integrations.grafana_url, icon: BarChart3 },
        { name: "Prometheus", description: t("Scrapes /metrics and evaluates alert rules"), href: s.integrations.prometheus_url, icon: Workflow },
        { name: "Alertmanager", description: t("Routes alerts back to the RIQB webhook"), href: s.integrations.alertmanager_url, icon: BellRing },
        { name: t("API reference"), description: t("Interactive OpenAPI documentation"), href: "/docs", icon: BookOpen },
      ]
    : [];

  return (
    <>
      <PageHeader title={t("Settings")} description={t("Alert thresholds, monitored endpoints and integrations.")} />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={t("Alert thresholds")} subtitle={t("Applied at runtime by the RIQB alert engine")} icon={SlidersHorizontal} />
          {settings.error && !s ? (
            <ErrorState error={settings.error} onRetry={settings.refresh} />
          ) : !s ? (
            <LoadingBlock rows={8} />
          ) : (
            <ThresholdForm key={JSON.stringify(s.thresholds)} initial={s.thresholds} onSaved={settings.refresh} />
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title={t("Platform")} subtitle={t("Runtime configuration from environment variables")} icon={CheckCircle2} />
            {!s ? (
              <LoadingBlock rows={4} />
            ) : (
              <dl className="divide-y divide-line text-sm">
                {[
                  ["Version", `v${s.version}`],
                  ["Environment", t(s.environment)],
                  ["Sample interval", t("{seconds}s", { seconds: s.sample_interval_seconds })],
                  ["History retained", t("{count} samples ({minutes} min)", { count: s.history_size, minutes: Math.round((s.history_size * s.sample_interval_seconds) / 60) })],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 px-5 py-2.5">
                    <dt className="text-ink-3">{t(label)}</dt>
                    <dd className={cx("font-medium text-ink", label === "Environment" && "capitalize")}>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>

          <Card>
            <CardHeader title={t("Integrations")} subtitle={t("Companion observability tools")} icon={Workflow} />
            {!s ? (
              <LoadingBlock rows={4} />
            ) : (
              <ul className="divide-y divide-line">
                {integrations.map(({ name, description, href, icon: Icon }) => (
                  <li key={name}>
                    <a href={href} target="_blank" rel="noreferrer" className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2/60">
                      <span className="rounded-lg border border-line-strong bg-surface-2 p-1.5 text-ink-2">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-ink">{name}</p>
                        <p className="truncate text-xs text-ink-3">{description}</p>
                      </div>
                      <ExternalLink className="size-3.5 text-ink-3 group-hover:text-ink-2 rtl:-scale-x-100" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader title={t("Monitored services")} subtitle={t("Register or remove HTTP health checks")} icon={Server} />
        <ServiceManager />
      </Card>
    </>
  );
}
