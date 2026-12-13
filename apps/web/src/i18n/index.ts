import type { Bi, Language } from '@planner/shared';
import { usePrefs } from '../state/session';
import { ar, de, type DictKey } from './dict';

export type { DictKey };
const dictionaries: Record<Language, Record<DictKey, string>> = { ar, de };

export function translate(lang: Language, key: DictKey, vars?: Record<string, string | number>): string {
  let text = dictionaries[lang][key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, String(v));
  return text;
}

/** Picks the text for the active language, falling back to the other one when empty. */
export function pick(lang: Language, text: Bi): string {
  return (lang === 'de' ? text.de || text.ar : text.ar || text.de) ?? '';
}

export function useI18n() {
  const { lang } = usePrefs();
  return {
    lang,
    dir: lang === 'ar' ? ('rtl' as const) : ('ltr' as const),
    locale: lang === 'ar' ? 'ar' : 'de-DE',
    t: (key: DictKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    text: (b: Bi) => pick(lang, b),
    /** Secondary line: the other language, shown smaller. */
    alt: (b: Bi) => (lang === 'de' ? b.ar : b.de),
  };
}
