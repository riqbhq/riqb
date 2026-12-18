import type { Lang } from "../i18n/context";

// Formatting follows the interface language. Arabic uses the Gregorian
// calendar and Latin digits, the convention of Saudi technical products, so
// figures stay identical across languages and in logs, Grafana and Prometheus.
const LOCALES: Record<Lang, string> = {
  en: "en-GB",
  ar: "ar-SA-u-ca-gregory-nu-latn",
};

const UNITS: Record<Lang, { d: string; h: string; m: string; s: string }> = {
  en: { d: "d", h: "h", m: "m", s: "s" },
  ar: { d: " ي", h: " س", m: " د", s: " ث" },
};

let lang: Lang = "en";

export function setFormatLang(next: Lang): void {
  lang = next;
}

/**
 * Keeps a Latin measurement such as "20.4 GB" or "120 ms" in one piece inside
 * Arabic text. Without a left-to-right isolate the bidi algorithm splits the
 * digits from the unit and shows "GB 20.4".
 */
function isolate(text: string): string {
  return lang === "ar" ? `\u2066${text}\u2069` : text;
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

export function formatBytes(bytes: number | null | undefined, digits = 1): string {
  if (bytes == null || Number.isNaN(bytes)) return "—";
  return isolate(rawBytes(bytes, digits));
}

function rawBytes(bytes: number, digits: number): string {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let value = Math.abs(bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : digits)} ${units[unit]}`;
}

export function formatRate(bytesPerSecond: number | null | undefined): string {
  if (bytesPerSecond == null) return "—";
  return isolate(`${rawBytes(bytesPerSecond, 1)}/s`);
}

export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || Number.isNaN(totalSeconds)) return "—";
  const u = UNITS[lang];
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86_400);
  const hours = Math.floor((s % 86_400) / 3_600);
  const minutes = Math.floor((s % 3_600) / 60);
  const seconds = s % 60;
  if (days > 0) return `${days}${u.d} ${hours}${u.h} ${minutes}${u.m}`;
  if (hours > 0) return `${hours}${u.h} ${minutes}${u.m}`;
  if (minutes > 0) return `${minutes}${u.m} ${seconds}${u.s}`;
  return `${seconds}${u.s}`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return "—";
  if (ms >= 1000) return isolate(`${(ms / 1000).toFixed(2)} s`);
  return isolate(`${Math.round(ms)} ms`);
}

export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  const ar = lang === "ar";
  if (!iso) return ar ? "لم يحدث بعد" : "never";
  const diff = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (diff < 5) return ar ? "الآن" : "just now";
  const u = UNITS[lang];
  const [value, unit] =
    diff < 60
      ? [Math.floor(diff), u.s]
      : diff < 3_600
        ? [Math.floor(diff / 60), u.m]
        : diff < 86_400
          ? [Math.floor(diff / 3_600), u.h]
          : [Math.floor(diff / 86_400), u.d];
  return ar ? `قبل ${value}${unit}` : `${value}${unit} ago`;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(kind: "time" | "seconds" | "datetime"): Intl.DateTimeFormat {
  const key = `${lang}:${kind}`;
  let f = formatters.get(key);
  if (!f) {
    const base: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };
    const options: Intl.DateTimeFormatOptions =
      kind === "time"
        ? base
        : kind === "seconds"
          ? { ...base, second: "2-digit" }
          : { ...base, second: "2-digit", month: "short", day: "numeric" };
    f = new Intl.DateTimeFormat(LOCALES[lang], options);
    formatters.set(key, f);
  }
  return f;
}

export const formatTime = (value: string | number) => formatter("time").format(new Date(value));
export const formatTimeSeconds = (value: string | number) =>
  formatter("seconds").format(new Date(value));
export const formatDateTime = (value: string | null | undefined) =>
  value ? formatter("datetime").format(new Date(value)) : "—";
