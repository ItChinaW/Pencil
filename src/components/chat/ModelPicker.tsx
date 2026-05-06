'use client';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { PRESETS } from '@/lib/providers/presets';

export function ModelPicker() {
  const [open, setOpen] = useState(false);
  const selected = useSettingsStore((s) => s.selectedModel);
  const providers = useSettingsStore((s) => s.providers);
  const customProviders = useSettingsStore((s) => s.customProviders);
  const selectModel = useSettingsStore((s) => s.selectModel);

  const allPresets = [...PRESETS, ...customProviders];

  const label = (() => {
    if (!selected) return '选择模型';
    const preset = allPresets.find((p) => p.id === selected.providerId);
    if (!preset) return selected.modelId;
    const m = preset.models.find((x) => x.id === selected.modelId);
    return `${preset.name} · ${m?.name ?? selected.modelId}`;
  })();

  const enabled = (id: string) => Boolean(providers[id]?.apiKey && providers[id]?.enabled);

  const allModels = allPresets.flatMap((p) => {
    const extra = providers[p.id]?.customModels ?? [];
    const seen = new Set<string>();
    const merged = [...p.models, ...extra].filter((m) => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
    return merged.map((m) => ({ preset: p, model: m }));
  });

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted"
      >
        {label} <ChevronDown size={14} />
      </button>
      {open && (
        <div className="absolute z-10 mt-1 max-h-80 w-72 overflow-auto rounded-md border border-border bg-background shadow-lg">
          {allModels.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">无可用模型</p>
          ) : (
            allModels.map(({ preset, model }) => {
              const ok = enabled(preset.id);
              return (
                <button
                  key={`${preset.id}-${model.id}`}
                  disabled={!ok}
                  onClick={() => {
                    void selectModel({ providerId: preset.id, modelId: model.id });
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                >
                  <span>{model.name}</span>
                  <span className="text-xs text-muted-foreground">{preset.name}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
