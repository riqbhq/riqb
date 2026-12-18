import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Cpu,
  ExternalLink,
  Languages,
  LayoutDashboard,
  Menu,
  Server,
  Settings as SettingsIcon,
  X,
  type LucideIcon,
} from "lucide-react";
import { useLiveData } from "../../context/live-context";
import { useNow } from "../../hooks/usePolling";
import { useI18n } from "../../i18n/context";
import { formatDuration } from "../../lib/format";
import { cx } from "../../lib/status";
import type { HealthState } from "../../lib/api";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/infrastructure", label: "Infrastructure", icon: Cpu },
  { to: "/services", label: "Services", icon: Server },
  { to: "/alerts", label: "Alerts", icon: Bell },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];

const TITLES: Record<string, string> = {
  "/": "Overview",
  "/infrastructure": "Infrastructure Metrics",
  "/services": "Service Monitoring",
  "/alerts": "Alerts",
  "/settings": "Settings",
};

const HEALTH: Record<HealthState, { label: string; className: string; dot: string }> = {
  pending: {
    label: "Awaiting first checks",
    className: "border-line-strong bg-surface-3 text-ink-2",
    dot: "bg-ink-3",
  },
  healthy: {
    label: "All systems operational",
    className: "border-good/30 bg-good/10 text-good-ink",
    dot: "bg-good",
  },
  degraded: {
    label: "Degraded performance",
    className: "border-warning/30 bg-warning/10 text-warning",
    dot: "bg-warning",
  },
  critical: {
    label: "Major incident",
    className: "border-critical/35 bg-critical/10 text-critical-ink",
    dot: "bg-critical",
  },
};

function Logo() {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2.5">
      <img src="/riqb-mark.svg" alt="" width={30} height={32} className="h-8 w-auto drop-shadow-[0_4px_12px_rgba(56,223,197,0.25)]" />
      <div className="leading-tight">
        <p className="flex items-baseline gap-1.5 text-[15px] font-bold tracking-[0.08em] text-ink">
          RIQB
          <span className="font-semibold tracking-normal text-brand" lang="ar">
            رِقب
          </span>
        </p>
        <p className="text-[11px] text-ink-3">{t("Monitor. Detect. Protect.")}</p>
      </div>
    </div>
  );
}

function LanguageSwitch({ className }: { className?: string }) {
  const { lang, setLang } = useI18n();
  const next = lang === "ar" ? "en" : "ar";
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      className={cx("btn-ghost px-2.5 py-1 text-xs", className)}
      aria-label={next === "ar" ? "التبديل إلى العربية" : "Switch to English"}
      lang={next}
    >
      <Languages className="size-3.5" aria-hidden />
      {next === "ar" ? "العربية" : "English"}
    </button>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const { overview, settings } = useLiveData();
  const activeAlerts = overview.data?.alerts.active ?? 0;
  const critical = overview.data?.alerts.critical ?? 0;
  const grafana = settings.data?.integrations.grafana_url;
  const prometheus = settings.data?.integrations.prometheus_url;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center border-b border-line px-5">
        <Logo />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label={t("Main navigation")}>
        <p className="px-3 pb-2 pt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
          {t("Monitoring")}
        </p>
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            onClick={onNavigate}
            className={({ isActive }) =>
              cx(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive ? "bg-brand/10 text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-brand" />}
                <Icon
                  className={cx("size-4", isActive ? "text-brand" : "text-ink-3 group-hover:text-ink-2")}
                  aria-hidden
                />
                <span className="flex-1">{t(label)}</span>
                {to === "/alerts" && activeAlerts > 0 && (
                  <span
                    className={cx(
                      "rounded-full px-1.5 py-px text-[10px] font-semibold tabular",
                      critical > 0 ? "bg-critical text-white" : "bg-warning text-[#0b0b0b]",
                    )}
                    aria-label={t("{count} active alerts", { count: activeAlerts })}
                  >
                    {activeAlerts}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}

        <p className="px-3 pb-2 pt-6 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
          {t("Observability stack")}
        </p>
        {[
          { href: grafana, label: "Grafana", icon: BarChart3 },
          { href: prometheus, label: "Prometheus", icon: Activity },
          { href: "/docs", label: t("API reference"), icon: BookOpen },
        ].map(({ href, label, icon: Icon }) => (
          <a
            key={label}
            href={href ?? "#"}
            target="_blank"
            rel="noreferrer"
            className="group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Icon className="size-4 text-ink-3 group-hover:text-ink-2" aria-hidden />
            <span className="flex-1">{label}</span>
            <ExternalLink
              className="size-3 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 rtl:-scale-x-100"
              aria-hidden
            />
          </a>
        ))}
      </nav>
      <div className="space-y-3 border-t border-line p-4">
        <LanguageSwitch className="w-full sm:hidden" />
        <div className="rounded-lg border border-line bg-surface-2 p-3">
          <p className="text-[11px] text-ink-3">{t("Environment")}</p>
          <p className="mt-0.5 flex items-center justify-between text-xs font-medium text-ink">
            <span className="capitalize">{settings.data ? t(settings.data.environment) : "—"}</span>
            <span className="font-mono text-ink-3" dir="ltr">
              v{settings.data?.version ?? "—"}
            </span>
          </p>
        </div>
        <p className="text-center text-[10px] text-ink-3">{t("Made in Riyadh, Saudi Arabia")}</p>
      </div>
    </div>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const { overview } = useLiveData();
  const now = useNow(1000);
  const health = overview.data?.health;
  const cfg = health ? HEALTH[health] : undefined;
  const seconds = overview.lastUpdated ? Math.max(0, Math.round((now - overview.lastUpdated) / 1000)) : null;
  const offline = Boolean(overview.error);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-canvas/80 px-4 backdrop-blur-md sm:px-6">
      <button type="button" className="btn-ghost p-2 lg:hidden" onClick={onMenu} aria-label={t("Open navigation")}>
        <Menu className="size-4" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{t(TITLES[pathname] ?? "Page not found")}</p>
        <p className="hidden text-xs text-ink-3 sm:block">
          {overview.data
            ? t("Host uptime {value}", { value: formatDuration(overview.data.uptime_seconds) })
            : t("Connecting…")}
        </p>
      </div>

      {cfg && (
        <span
          className={cx(
            "hidden items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium md:inline-flex",
            cfg.className,
          )}
        >
          <span className={cx("size-1.5 rounded-full", cfg.dot)} aria-hidden />
          {t(cfg.label)}
        </span>
      )}

      <span
        className={cx(
          "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium",
          offline ? "border-critical/35 bg-critical/10 text-critical-ink" : "border-line-strong bg-surface-2 text-ink-2",
        )}
        aria-live="polite"
      >
        <span className="relative inline-flex size-2">
          {!offline && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-good" />}
          <span className={cx("relative size-2 rounded-full", offline ? "bg-critical" : "bg-good")} />
        </span>
        <span className="tabular">
          {offline
            ? t("API unreachable")
            : seconds == null
              ? t("Connecting")
              : t("Live · {seconds}s ago", { seconds })}
        </span>
      </span>

      <LanguageSwitch className="hidden sm:inline-flex" />
    </header>
  );
}

export function AppLayout() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = `${t(TITLES[pathname] ?? "Page not found")} · RIQB | رِقب`;
  }, [pathname, t]);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_80%_50%_at_50%_-20%,rgba(56,223,197,0.09),transparent)]">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 border-e border-line bg-sidebar lg:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={t("Navigation")}>
          <button
            type="button"
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            aria-label={t("Close navigation")}
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 start-0 w-72 animate-fade-in border-e border-line bg-sidebar">
            <button
              type="button"
              className="absolute end-3 top-4 rounded-md p-1.5 text-ink-3 hover:text-ink"
              onClick={() => setOpen(false)}
              aria-label={t("Close navigation")}
            >
              <X className="size-4" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:ps-64">
        <Topbar onMenu={() => setOpen(true)} />
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
