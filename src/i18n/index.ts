import { useSettingsStore } from '@/store/useSettingsStore';
import { en } from './en';
import { zh, type TKey } from './zh';
import type { Locale } from './types';

export type { Locale, TKey };
export { detectLocale } from './detect';

const DICTS: Record<Locale, Record<TKey, string>> = { zh, en };

export function translate(locale: Locale, key: TKey, vars?: Record<string, string>): string {
  const raw = DICTS[locale][key] ?? DICTS.en[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
}

export function useT(): (key: TKey, vars?: Record<string, string>) => string {
  const locale = useSettingsStore((s) => s.locale);
  return (key, vars) => translate(locale, key, vars);
}
