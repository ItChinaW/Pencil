'use client';
import Link from 'next/link';
import { ChevronLeft, Plus } from 'lucide-react';
import { useHydration } from '@/hooks/useHydration';
import { ProviderCard } from '@/components/settings/ProviderCard';
import { CustomProviderCard } from '@/components/settings/CustomProviderCard';
import { DangerZone } from '@/components/settings/DangerZone';
import { Button } from '@/components/ui/Button';
import { PRESETS } from '@/lib/providers/presets';
import { useSettingsStore } from '@/store/useSettingsStore';

export default function SettingsPage() {
  const ready = useHydration();
  const customProviders = useSettingsStore((s) => s.customProviders);
  const addCustomProvider = useSettingsStore((s) => s.addCustomProvider);

  if (!ready) return <div className="p-8 text-muted-foreground">载入中…</div>;

  return (
    <div className="mx-auto max-w-2xl p-6">
      <Link
        href="/home"
        className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft size={16} /> 返回
      </Link>
      <h1 className="mb-1 text-2xl font-bold">设置</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        所有 API Key 与会话仅保存在你的浏览器（IndexedDB），不会上传任何服务器。
      </p>

      <h2 className="mb-3 text-lg font-semibold">内置 Providers</h2>
      <div className="mb-8 space-y-4">
        {PRESETS.map((p) => (
          <ProviderCard key={p.id} preset={p} />
        ))}
      </div>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">自定义 Providers</h2>
        <Button
          variant="ghost"
          onClick={() =>
            void addCustomProvider({
              name: `自定义 #${customProviders.length + 1}`,
            })
          }
        >
          <Plus size={16} /> 添加
        </Button>
      </div>
      <div className="space-y-4">
        {customProviders.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            暂无自定义 provider。点击上方「添加」可接入任意 OpenAI 兼容端点。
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
