import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { zh, type MessageKey } from './zh';
import { en } from './en';

export type Lang = 'zh' | 'en';
export type Params = Record<string, string | number>;
const dicts: Record<Lang, Record<MessageKey, string>> = { zh, en };

export function translate(lang: Lang, key: MessageKey, params?: Params): string {
  const s = dicts[lang][key] ?? zh[key];
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

export interface I18n {
  lang: Lang;
  locale: string;
  t: (key: MessageKey, params?: Params) => string;
  /** Locale-aware number with fixed decimals. */
  n: (v: number, digits?: number) => string;
  date: (ms: number, withTime?: boolean) => string;
}

export function makeI18n(lang: Lang): I18n {
  const locale = lang === 'zh' ? 'zh-CN' : 'en-GB';
  const nf = new Map<number, Intl.NumberFormat>();
  return {
    lang,
    locale,
    t: (key, params) => translate(lang, key, params),
    n: (v, digits = 0) => {
      let f = nf.get(digits);
      if (!f) { f = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }); nf.set(digits, f); }
      return f.format(v);
    },
    date: (ms, withTime = true) =>
      new Intl.DateTimeFormat(locale, withTime
        ? { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }
        : { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(ms)),
  };
}

const Ctx = createContext<I18n>(makeI18n('zh'));

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  const value = useMemo(() => makeI18n(lang), [lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
export type { MessageKey };
