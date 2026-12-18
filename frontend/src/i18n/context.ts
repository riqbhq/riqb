import { createContext, useContext } from "react";
import { AR } from "./ar";

export type Lang = "en" | "ar";
export type Dir = "ltr" | "rtl";
export type Vars = Record<string, string | number>;

export interface I18n {
  lang: Lang;
  dir: Dir;
  /** Translates an English message (the key) into the active language. */
  t: (message: string, vars?: Vars) => string;
  setLang: (lang: Lang) => void;
}

export const LANG_STORAGE_KEY = "riqb.lang";

export const DIRECTION: Record<Lang, Dir> = { en: "ltr", ar: "rtl" };

const reported = new Set<string>();

/**
 * gettext-style lookup: the English text is the message id, so a missing
 * Arabic entry degrades to readable English instead of a raw key. `{name}`
 * placeholders are filled from `vars` in either language.
 */
export function translate(lang: Lang, message: string, vars?: Vars): string {
  let text = message;
  if (lang === "ar") {
    const ar = AR[message];
    if (ar !== undefined) text = ar;
    else if (import.meta.env.DEV && !reported.has(message)) {
      reported.add(message);
      console.warn(`[i18n] missing Arabic translation: ${JSON.stringify(message)}`);
    }
  }
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  );
}

/** Reads the preferred language: ?lang= in the URL, then storage, then the browser. */
export function detectLang(): Lang {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    if (fromUrl === "ar" || fromUrl === "en") return fromUrl;
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === "ar" || stored === "en") return stored;
  } catch {
    /* storage may be unavailable (private mode) */
  }
  return navigator.language?.toLowerCase().startsWith("ar") ? "ar" : "en";
}

export const I18nContext = createContext<I18n | null>(null);

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>");
  return value;
}

/**
 * Values the API returns verbatim that the dashboard translates with t():
 * the deployment environment from /api/settings. Listed here so the
 * translation check (scripts/check-i18n.mjs) knows they are in use.
 */
export const TRANSLATED_API_VALUES = ["development", "docker", "production", "staging", "test"] as const;
