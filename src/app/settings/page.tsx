'use client';
import Link from 'next/link';
import { ChevronLeft, Plus } from 'lucide-react';
import { useHydration } from '@/hooks/useHydration';
import { CustomProviderCard } from '@/components/settings/CustomProviderCard';
import { DangerZone } from '@/components/settings/DangerZone';
import { Button } from '@/components/ui/Button';
import { LocaleSwitcher } from '@/components/i18n/LocaleSwitcher';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useT } from '@/i18n';

export default function SettingsPage() {
  const t = useT();
  const ready = useHydration();
  const customProviders = useSettingsStore((s) => s.customProviders);
  const addCustomProvider = useSettingsStore((s) => s.addCustomProvider);

  if (!ready) return <div className="p-8 text-muted-foreground">{t('common.loading')}</div>;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 md:p-6">
      <div className="mb-6 flex items-center justify-between">
        <Link
          href="/home"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft size={16} /> {t('common.back')}
        </Link>
        <LocaleSwitcher />
      </div>
      <h1 className="mb-1 text-2xl font-bold">{t('settings.title')}</h1>
      <p className="mb-6 text-sm text-muted-foreground">{t('settings.description')}</p>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t('settings.providers')}</h2>
        <Button
          variant="ghost"
          onClick={() =>
            void addCustomProvider({
              name: `Provider #${customProviders.length + 1}`,
            })
          }
        >
          <Plus size={16} /> {t('settings.add')}
        </Button>
      </div>
      <div className="space-y-4">
        {customProviders.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            {t('settings.empty')}
          </p>
        ) : (
          customProviders.map((p) => <CustomProviderCard key={p.id} preset={p} />)
        )}
      </div>

      <div className="mt-8">
        <DangerZone />
      </div>
    </div>
  );
}
