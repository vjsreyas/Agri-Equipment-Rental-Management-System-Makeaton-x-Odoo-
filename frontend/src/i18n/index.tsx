import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { DICTS, ENUMS, type DictKey, type Lang } from './dict';

export type Surface = 'staff' | 'operator' | 'farmer';
const DEFAULT: Record<Surface, Lang> = { staff: 'en', operator: 'hi', farmer: 'hi' };

interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  toggle: () => void;
  t: (k: DictKey, vars?: Record<string, string | number>) => string;
  e: (group: string, value: string | null | undefined) => string;
  pick: (en: string | null | undefined, hi: string | null | undefined) => string;
  locale: string;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ surface, children }: { surface: Surface; children: ReactNode }) {
  const storeKey = `dharti.lang.${surface}`;
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem(storeKey) as Lang) || DEFAULT[surface]);
  const setLang = useCallback((l: Lang) => { localStorage.setItem(storeKey, l); setLangState(l); }, [storeKey]);
  const value = useMemo<I18n>(() => {
    const d = DICTS[lang];
    return {
      lang,
      setLang,
      toggle: () => setLang(lang === 'en' ? 'hi' : 'en'),
      t: (k, vars) => {
        let s: string = d[k] ?? DICTS.en[k] ?? k;
        if (vars) for (const [n, v] of Object.entries(vars)) s = s.replaceAll(`{${n}}`, String(v));
        return s;
      },
      e: (g, v) => (v ? ENUMS[lang][g]?.[v] ?? ENUMS.en[g]?.[v] ?? v : ''),
      pick: (en, hi) => (lang === 'hi' ? hi || en : en || hi) ?? '',
      locale: lang === 'hi' ? 'hi-IN' : 'en-IN',
    };
  }, [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const c = useContext(Ctx);
  if (!c) throw new Error('I18nProvider missing');
  return c;
}
