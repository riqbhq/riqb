import type { ComponentType, CSSProperties, ReactNode } from "react";
import { Inbox, RefreshCw, WifiOff, type LucideProps } from "lucide-react";
import type { AlertSeverity, ServiceStatus } from "../lib/api";
import { SERVICE_STATUS, SEVERITY, cx } from "../lib/status";
import { useI18n } from "../i18n/context";
import { localizeApiError } from "../i18n/server-text";

// --------------------------------------------------------------------------
// Layout primitives
// --------------------------------------------------------------------------

export function Card({
  children,
  className,
  as: Tag = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article";
}) {
  return <Tag className={cx("card animate-fade-in", className)}>{children}</Tag>;
}

export function CardHeader({
  title,
  subtitle,
  icon: Icon,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  icon?: ComponentType<LucideProps>;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="mt-0.5 rounded-lg border border-line-strong bg-surface-2 p-1.5 text-ink-2">
            <Icon className="size-4" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-1 text-sm text-ink-2">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// --------------------------------------------------------------------------
// Status & severity
// --------------------------------------------------------------------------

export function StatusDot({ status, pulse = false }: { status: ServiceStatus; pulse?: boolean }) {
  const color = SERVICE_STATUS[status].color;
  return (
    <span className="relative inline-flex size-2.5 shrink-0" aria-hidden>
      {pulse && (
        <span
          className="absolute inset-0 rounded-full animate-pulse-ring"
          style={{ background: color }}
        />
      )}
      <span className="relative size-2.5 rounded-full" style={{ background: color }} />
    </span>
  );
}

export function StatusBadge({ status }: { status: ServiceStatus }) {
  const { t } = useI18n();
  const cfg = SERVICE_STATUS[status];
  const Icon = cfg.icon;
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium",
        cfg.bg,
        cfg.text,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {t(cfg.label)}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  const { t } = useI18n();
  const cfg = SEVERITY[severity];
  const Icon = cfg.icon;
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
        cfg.bg,
        cfg.text,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {t(cfg.label)}
    </span>
  );
}

export function DemoBadge() {
  const { t } = useI18n();
  return (
    <span
      title={t("Demo endpoint bundled with RIQB — not a real workload")}
      className="shrink-0 rounded border border-brand-2/40 bg-brand-2/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider text-[#a99ff7]"
    >
      {t("Demo")}
    </span>
  );
}

// --------------------------------------------------------------------------
// Meters
// --------------------------------------------------------------------------

export function Meter({
  value,
  color,
  label,
  className,
}: {
  value: number;
  color: string;
  label: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cx("h-1.5 w-full overflow-hidden rounded-full bg-surface-3", className)}
    >
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${clamped}%`, background: color }}
      />
    </div>
  );
}

// --------------------------------------------------------------------------
// Loading, error and empty states
// --------------------------------------------------------------------------

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cx("skeleton", className)} style={style} aria-hidden />;
}

export function LoadingBlock({ rows = 3, className }: { rows?: number; className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cx("space-y-3 p-5", className)} role="status" aria-label={t("Loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cx("h-4", i % 2 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  compact = false,
}: {
  error: Error;
  onRetry?: () => void;
  compact?: boolean;
}) {
  const { t, lang } = useI18n();
  return (
    <div
      role="alert"
      className={cx(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 p-5" : "gap-3 p-10",
      )}
    >
      <span className="rounded-full border border-critical/30 bg-critical/10 p-2.5 text-critical-ink">
        <WifiOff className="size-5" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-medium text-ink">{t("Unable to load data")}</p>
        <p className="mt-1 max-w-sm text-xs text-ink-3">{localizeApiError(lang, error.message)}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn-ghost mt-1" onClick={onRetry}>
          <RefreshCw className="size-3.5" aria-hidden /> {t("Retry")}
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
}: {
  title: string;
  description?: string;
  icon?: ComponentType<LucideProps>;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <span className="rounded-full border border-line-strong bg-surface-2 p-3 text-ink-3">
        <Icon className="size-5" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        {description && <p className="mt-1 max-w-sm text-xs text-ink-3">{description}</p>}
      </div>
      {action}
    </div>
  );
}

// --------------------------------------------------------------------------
// Segmented control
// --------------------------------------------------------------------------

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-lg border border-line-strong bg-surface-2 p-0.5"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={cx(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              active ? "bg-surface-3 text-ink shadow-sm" : "text-ink-3 hover:text-ink-2",
            )}
          >
            {opt.label}
            {opt.count != null && (
              <span
                className={cx(
                  "rounded px-1 text-[10px] tabular",
                  active ? "bg-brand/20 text-brand" : "bg-surface-3 text-ink-3",
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
