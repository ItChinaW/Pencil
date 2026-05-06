'use client';
import { ExternalLink, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { ProviderPreset } from '@/lib/providers/types';

export function ProviderCard({ preset }: { preset: ProviderPreset }) {
  const cred = useSettingsStore((s) => s.providers[preset.id]);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const setBaseURL = useSettingsStore((s) => s.setBaseURL);
  const [show, setShow] = useState(false);

  return (
    <section className="rounded-lg border border-border bg-background p-4">
      <header className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-semibold">{preset.name}</h3>
        {preset.keyURL && (
          <a
            href={preset.keyURL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            获取 Key <ExternalLink size={12} />
          </a>
        )}
      </header>

      <label className="mb-3 block">
        <span className="mb-1 block text-xs text-muted-foreground">API Key</span>
        <div className="flex gap-2">
          <Input
            type={show ? 'text' : 'password'}
            value={cred?.apiKey ?? ''}
            onChange={(e) => void setApiKey(preset.id, e.target.value)}
            placeholder="sk-..."
          />
          <Button variant="ghost" onClick={() => setShow((v) => !v)} aria-label="切换显示">
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </Button>
        </div>
      </label>

      <label className="block">
        <span className="mb-1 block text-xs text-muted-foreground">
          Base URL（可选，留空使用默认 {preset.baseURL || '需自行填写'}）
        </span>
        <Input
          value={cred?.baseURL ?? ''}
          onChange={(e) => void setBaseURL(preset.id, e.target.value)}
          placeholder={preset.baseURL || 'https://...'}
        />
      </label>

      {preset.models.length > 0 && (
        <div className="mt-3 text-xs text-muted-foreground">
          内置模型：{preset.models.map((m) => m.name).join('、')}
        </div>
      )}
    </section>
  );
}
