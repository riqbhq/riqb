import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { setFormatLang } from "../lib/format";
import { DIRECTION, I18nContext, LANG_STORAGE_KEY, detectLang, translate, type Lang, type Vars } from "./context";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang);

  // Number and date formatters are module-level helpers used outside React
  // components (chart axes, tooltips), so they follow the active language here.
  setFormatLang(lang);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = DIRECTION[lang];
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      /* storage may be unavailable (private mode) */
    }
  }, [lang]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const t = useCallback((message: string, vars?: Vars) => translate(lang, message, vars), [lang]);

  const value = useMemo(() => ({ lang, dir: DIRECTION[lang], t, setLang }), [lang, t, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
