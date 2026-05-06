'use client';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Locale } from '@/i18n';

export function LocaleSwitcher() {
  const locale = useSettingsStore((s) => s.locale);
  const setLocale = useSettingsStore((s) => s.setLocale);
  return (
    <select
      value={locale}
      onChange={(e) => void setLocale(e.target.value as Locale)}
      className="rounded-md border border-border bg-background px-2 py-1 text-xs"
      aria-label="Language"
    >
      <option value="zh">中</option>
      <option value="en">EN</option>
    </select>
  );
}
