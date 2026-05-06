'use client';
import { Eye, EyeOff, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/useSettingsStore';
import { fetchOpenAIModels } from '@/lib/providers/fetch-models';
import { testConnection } from '@/lib/providers/test-connection';
import type { ProviderPreset } from '@/lib/providers/types';

export function CustomProviderCard({ preset }: { preset: ProviderPreset }) {
  const cred = useSettingsStore((s) => s.providers[preset.id]);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const setBaseURL = useSettingsStore((s) => s.setBaseURL);
  const updateCustomProvider = useSettingsStore((s) => s.updateCustomProvider);
  const removeCustomProvider = useSettingsStore((s) => s.removeCustomProvider);
  const addCustomModel = useSettingsStore((s) => s.addCustomModel);
  const removeCustomModel = useSettingsStore((s) => s.removeCustomModel);
  const setCustomProviderModels = useSettingsStore((s) => s.setCustomProviderModels);

  const [show, setShow] = useState(false);
  const [newModelId, setNewModelId] = useState('');
  const [newModelName, setNewModelName] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  const onTest = async () => {
    if (!cred?.apiKey) {
      setTestMsg('请先填入 API Key');
      return;
    }
    const baseURL = cred?.baseURL || preset.baseURL;
    if (!baseURL) {
      setTestMsg('请先填入 Base URL');
      return;
    }
    const modelId = preset.models[0]?.id;
    if (!modelId) {
      setTestMsg('请先添加至少一个模型');
      return;
    }
    setTesting(true);
    setTestMsg(null);
    const res = await testConnection(preset, cred.apiKey, baseURL, modelId);
    setTesting(false);
    setTestMsg(res.ok ? '✓ 连接正常' : `✗ ${res.message}`);
  };

  const onAddModel = async () => {
    const id = newModelId.trim();
    if (!id) return;
    const name = newModelName.trim() || id;
    await addCustomModel(preset.id, { id, name });
    setNewModelId('');
    setNewModelName('');
  };

  const onDelete = async () => {
    if (!confirm(`删除自定义 provider "${preset.name}"？`)) return;
    await removeCustomProvider(preset.id);
  };

  const onFetchModels = async () => {
    const baseURL = cred?.baseURL || preset.baseURL;
    if (!baseURL) {
      setFetchMsg('请先填入 Base URL');
      return;
    }
    if (!cred?.apiKey) {
      setFetchMsg('请先填入 API Key');
      return;
    }
    setFetching(true);
    setFetchMsg(null);
    try {
      const list = await fetchOpenAIModels(baseURL, cred.apiKey);
      await setCustomProviderModels(preset.id, list);
      setFetchMsg(`拉取成功，共 ${list.length} 个模型`);
    } catch (e) {
      setFetchMsg((e as Error).message);
    } finally {
      setFetching(false);
    }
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

      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs text-muted-foreground">模型 ID 列表</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" onClick={() => void onTest()} disabled={testing}>
            {testing ? '测试中…' : '测试连接'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => void onFetchModels()}
            disabled={fetching}
            aria-label="拉取模型列表"
          >
            <RefreshCw size={14} className={fetching ? 'animate-spin' : ''} /> 拉取模型列表
          </Button>
        </div>
      </div>

      <div className="mb-2 flex flex-wrap gap-2">
        {preset.models.length === 0 ? (
          <span className="text-xs text-muted-foreground">尚未添加模型</span>
        ) : (
          preset.models.map((m) => (
            <span
              key={m.id}
              className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
              title={m.id}
            >
              {m.name}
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
          placeholder="模型 ID（必填，例 gpt-4o-mini）"
        />
        <Input
          value={newModelName}
          onChange={(e) => setNewModelName(e.target.value)}
          placeholder="显示名称（可选）"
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

      {fetchMsg && <p className="mt-2 text-xs text-muted-foreground">{fetchMsg}</p>}
      {testMsg && <p className="mt-1 text-xs text-muted-foreground">{testMsg}</p>}
    </section>
  );
}
