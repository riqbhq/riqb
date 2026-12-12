import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Cpu,
  ExternalLink,
  LayoutDashboard,
  Menu,
  Server,
  Settings as SettingsIcon,
  X,
  type LucideIcon,
} from "lucide-react";
import { useLiveData } from "../../context/live-context";
import { useNow } from "../../hooks/usePolling";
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
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 shadow-lg shadow-indigo-500/20">
        <Activity className="size-4.5 text-white" strokeWidth={2.5} aria-hidden />
      </span>
      <div className="leading-tight">
        <p className="text-sm font-semibold tracking-tight text-ink">CloudPulse</p>
        <p className="text-[11px] text-ink-3">Infrastructure Monitoring</p>
      </div>
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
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
      <nav className="flex-1 space-y-1 p-3" aria-label="Main">
        <p className="px-3 pb-2 pt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
          Monitoring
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
                isActive
                  ? "bg-brand/10 text-ink"
                  : "text-ink-2 hover:bg-surface-2 hover:text-ink",
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-brand" />
                )}
                <Icon
                  className={cx("size-4", isActive ? "text-brand" : "text-ink-3 group-hover:text-ink-2")}
                  aria-hidden
                />
                <span className="flex-1">{label}</span>
                {to === "/alerts" && activeAlerts > 0 && (
                  <span
                    className={cx(
                      "rounded-full px-1.5 py-px text-[10px] font-semibold tabular",
                      critical > 0 ? "bg-critical text-white" : "bg-warning text-[#0b0b0b]",
                    )}
                    aria-label={`${activeAlerts} active alerts`}
                  >
                    {activeAlerts}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}

        <p className="px-3 pb-2 pt-6 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
          Observability stack
        </p>
        {[
          { href: grafana, label: "Grafana", icon: BarChart3 },
          { href: prometheus, label: "Prometheus", icon: Activity },
          { href: "/docs", label: "API reference", icon: BookOpen },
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
            <ExternalLink className="size-3 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
          </a>
        ))}
      </nav>
      <div className="border-t border-line p-4">
        <div className="rounded-lg border border-line bg-surface-2 p-3">
          <p className="text-[11px] text-ink-3">Environment</p>
          <p className="mt-0.5 flex items-center justify-between text-xs font-medium text-ink">
            <span className="capitalize">{settings.data?.environment ?? "—"}</span>
            <span className="font-mono text-ink-3">v{settings.data?.version ?? "—"}</span>
          </p>
        </div>
      </div>
    </div>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const { overview } = useLiveData();
  const now = useNow(1000);
  const health = overview.data?.health;
  const cfg = health ? HEALTH[health] : undefined;
  const seconds = overview.lastUpdated ? Math.max(0, Math.round((now - overview.lastUpdated) / 1000)) : null;
  const offline = Boolean(overview.error);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-canvas/80 px-4 backdrop-blur-md sm:px-6">
      <button
        type="button"
        className="btn-ghost p-2 lg:hidden"
        onClick={onMenu}
        aria-label="Open navigation"
      >
        <Menu className="size-4" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{TITLES[pathname] ?? "CloudPulse"}</p>
        <p className="hidden text-xs text-ink-3 sm:block">
          {overview.data ? `Host uptime ${formatDuration(overview.data.uptime_seconds)}` : "Connecting…"}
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
          {cfg.label}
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
          {!offline && <span className="absolute inset-0 rounded-full bg-good animate-pulse-ring" />}
          <span className={cx("relative size-2 rounded-full", offline ? "bg-critical" : "bg-good")} />
        </span>
        {offline ? "API unreachable" : seconds == null ? "Connecting" : `Live · ${seconds}s ago`}
      </span>
    </header>
  );
}

export function AppLayout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = `${TITLES[pathname] ?? "CloudPulse"} · CloudPulse`;
  }, [pathname]);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_80%_50%_at_50%_-20%,rgba(79,140,255,0.08),transparent)]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-[#0a0e17] lg:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 animate-fade-in border-r border-line bg-[#0a0e17]">
            <button
              type="button"
              className="absolute right-3 top-4 rounded-md p-1.5 text-ink-3 hover:text-ink"
              onClick={() => setOpen(false)}
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <Topbar onMenu={() => setOpen(true)} />
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
