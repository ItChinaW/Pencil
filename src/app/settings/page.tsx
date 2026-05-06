'use client';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useHydration } from '@/hooks/useHydration';
import { ProviderCard } from '@/components/settings/ProviderCard';
import { PRESETS } from '@/lib/providers/presets';

export default function SettingsPage() {
  const ready = useHydration();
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
      <div className="space-y-4">
        {PRESETS.map((p) => (
          <ProviderCard key={p.id} preset={p} />
        ))}
      </div>
    </div>
  );
}
