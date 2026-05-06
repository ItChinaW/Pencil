'use client';
import { ExternalLink, Eye, EyeOff, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/useSettingsStore';
import { fetchOpenAIModels } from '@/lib/providers/fetch-models';
import { testConnection } from '@/lib/providers/test-connection';
import type { ProviderPreset } from '@/lib/providers/types';
import { useT } from '@/i18n';

export function ProviderCard({ preset }: { preset: ProviderPreset }) {
  const t = useT();
  const cred = useSettingsStore((s) => s.providers[preset.id]);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const setBaseURL = useSettingsStore((s) => s.setBaseURL);
  const setBuiltinCustomModels = useSettingsStore((s) => s.setBuiltinCustomModels);
  const [show, setShow] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  const isOpenAICompat = preset.adapter === 'openai-compatible';
  const customModels = cred?.customModels ?? [];

  const onFetchModels = async () => {
    if (!cred?.apiKey) {
      setFetchMsg(t('settings.needKey'));
      return;
    }
    setFetching(true);
    setFetchMsg(null);
    try {
      const list = await fetchOpenAIModels(cred.baseURL || preset.baseURL, cred.apiKey);
      await setBuiltinCustomModels(preset.id, list);
      setFetchMsg(t('settings.fetchOk', { count: String(list.length) }));
    } catch (e) {
      setFetchMsg((e as Error).message);
    } finally {
      setFetching(false);
    }
  };

  const onTest = async () => {
    if (!cred?.apiKey) {
      setTestMsg(t('settings.needKey'));
      return;
    }
    const modelId = preset.models[0]?.id ?? customModels[0]?.id;
    if (!modelId) {
      setTestMsg(t('settings.needModel'));
      return;
    }
    setTesting(true);
    setTestMsg(null);
    const res = await testConnection(preset, cred.apiKey, cred.baseURL || preset.baseURL, modelId);
    setTesting(false);
    setTestMsg(res.ok ? t('settings.testOk') : `✗ ${res.message}`);
  };

  const onRemoveModel = async (modelId: string) => {
    await setBuiltinCustomModels(
      preset.id,
      customModels.filter((m) => m.id !== modelId),
    );
  };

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
          <Button variant="ghost" onClick={() => setShow((v) => !v)} aria-label="toggle">
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </Button>
        </div>
      </label>

      <label className="mb-3 block">
        <span className="mb-1 block text-xs text-muted-foreground">
          Base URL（可选，留空使用默认 {preset.baseURL || '需自行填写'}）
        </span>
        <Input
          value={cred?.baseURL ?? ''}
          onChange={(e) => void setBaseURL(preset.id, e.target.value)}
          placeholder={preset.baseURL || 'https://...'}
        />
      </label>

      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs text-muted-foreground">Models</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" onClick={() => void onTest()} disabled={testing}>
            {testing ? t('settings.testing') : t('settings.testConnection')}
          </Button>
          {isOpenAICompat && (
            <Button
              variant="ghost"
              onClick={() => void onFetchModels()}
              disabled={fetching}
              aria-label={t('settings.fetchModels')}
            >
              <RefreshCw size={14} className={fetching ? 'animate-spin' : ''} />{' '}
              {t('settings.fetchModels')}
            </Button>
          )}
        </div>
      </div>

      {preset.models.length > 0 && (
        <div className="mb-2 text-xs text-muted-foreground">
          内置：{preset.models.map((m) => m.name).join('、')}
        </div>
      )}

      {customModels.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {customModels.map((m) => (
            <span
              key={m.id}
              className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
            >
              {m.id}
              <button
                onClick={() => void onRemoveModel(m.id)}
                aria-label={`删除 ${m.id}`}
                className="text-muted-foreground hover:text-destructive"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {fetchMsg && <p className="mt-2 text-xs text-muted-foreground">{fetchMsg}</p>}
      {testMsg && <p className="mt-1 text-xs text-muted-foreground">{testMsg}</p>}
    </section>
  );
}
