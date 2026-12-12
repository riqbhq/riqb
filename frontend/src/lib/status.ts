import type { ComponentType } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Info,
  OctagonAlert,
  XCircle,
  type LucideProps,
} from "lucide-react";
import type { AlertSeverity, ServiceStatus } from "./api";

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export const SERVICE_STATUS: Record<
  ServiceStatus,
  { label: string; color: string; text: string; bg: string; icon: ComponentType<LucideProps> }
> = {
  up: {
    label: "Operational",
    color: "var(--color-good)",
    text: "text-good-ink",
    bg: "bg-good/10 border-good/25",
    icon: CheckCircle2,
  },
  degraded: {
    label: "Degraded",
    color: "var(--color-warning)",
    text: "text-warning",
    bg: "bg-warning/10 border-warning/25",
    icon: AlertTriangle,
  },
  down: {
    label: "Down",
    color: "var(--color-critical)",
    text: "text-critical-ink",
    bg: "bg-critical/10 border-critical/30",
    icon: XCircle,
  },
  pending: {
    label: "Pending",
    color: "var(--color-ink-3)",
    text: "text-ink-2",
    bg: "bg-surface-3 border-line-strong",
    icon: Clock3,
  },
};

export const SEVERITY: Record<
  AlertSeverity,
  { label: string; text: string; bg: string; bar: string; icon: ComponentType<LucideProps> }
> = {
  critical: {
    label: "Critical",
    text: "text-critical-ink",
    bg: "bg-critical/10 border-critical/30",
    bar: "bg-critical",
    icon: OctagonAlert,
  },
  warning: {
    label: "Warning",
    text: "text-warning",
    bg: "bg-warning/10 border-warning/25",
    bar: "bg-warning",
    icon: AlertTriangle,
  },
  info: {
    label: "Info",
    text: "text-brand",
    bg: "bg-brand/10 border-brand/25",
    bar: "bg-brand",
    icon: Info,
  },
};

export function levelColor(
  value: number,
  warning: number,
  critical: number,
  base: string,
): string {
  if (value >= critical) return "var(--color-critical)";
  if (value >= warning) return "var(--color-warning)";
  return base;
}
