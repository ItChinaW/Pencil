'use client';
import { Eye, EyeOff, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { ProviderPreset } from '@/lib/providers/types';

export function CustomProviderCard({ preset }: { preset: ProviderPreset }) {
  const cred = useSettingsStore((s) => s.providers[preset.id]);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const setBaseURL = useSettingsStore((s) => s.setBaseURL);
  const updateCustomProvider = useSettingsStore((s) => s.updateCustomProvider);
  const removeCustomProvider = useSettingsStore((s) => s.removeCustomProvider);
  const addCustomModel = useSettingsStore((s) => s.addCustomModel);
  const removeCustomModel = useSettingsStore((s) => s.removeCustomModel);

  const [show, setShow] = useState(false);
  const [newModelId, setNewModelId] = useState('');

  const onAddModel = async () => {
    const id = newModelId.trim();
    if (!id) return;
    await addCustomModel(preset.id, { id, name: id });
    setNewModelId('');
  };

  const onDelete = async () => {
    if (!confirm(`删除自定义 provider "${preset.name}"？`)) return;
    await removeCustomProvider(preset.id);
  };

  return (
    <section className="rounded-lg border border-border bg-background p-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <Input
          value={preset.name}
          onChange={(e) => void updateCustomProvider(preset.id, { name: e.target.value })}
          className="max-w-xs text-base font-semibold"
          placeholder="厂商名称"
        />
        <button
          onClick={() => void onDelete()}
          aria-label="删除该 provider"
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 size={16} />
        </button>
      </header>

      <label className="mb-3 block">
        <span className="mb-1 block text-xs text-muted-foreground">Base URL</span>
        <Input
          value={cred?.baseURL ?? preset.baseURL}
          onChange={(e) => {
            void setBaseURL(preset.id, e.target.value);
            void updateCustomProvider(preset.id, { baseURL: e.target.value });
          }}
          placeholder="https://api.example.com/v1"
        />
      </label>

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

      <div>
        <span className="mb-1 block text-xs text-muted-foreground">模型 ID 列表</span>
        <div className="mb-2 flex flex-wrap gap-2">
          {preset.models.length === 0 ? (
            <span className="text-xs text-muted-foreground">尚未添加模型</span>
          ) : (
            preset.models.map((m) => (
              <span
                key={m.id}
                className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
              >
                {m.id}
                <button
                  onClick={() => void removeCustomModel(preset.id, m.id)}
                  aria-label={`删除模型 ${m.id}`}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X size={12} />
                </button>
              </span>
            ))
          )}
        </div>
        <div className="flex gap-2">
          <Input
            value={newModelId}
            onChange={(e) => setNewModelId(e.target.value)}
            placeholder="例如 gpt-4o-mini"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void onAddModel();
              }
            }}
          />
          <Button variant="ghost" onClick={() => void onAddModel()} aria-label="添加模型">
            <Plus size={16} />
          </Button>
        </div>
      </div>
    </section>
  );
}
