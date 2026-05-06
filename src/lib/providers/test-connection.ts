import { getAdapter } from './registry';
import type { ProviderPreset } from './types';

export type TestResult = { ok: true } | { ok: false; message: string };

export async function testConnection(
  preset: ProviderPreset,
  apiKey: string,
  baseURL: string,
  modelId: string,
): Promise<TestResult> {
  const adapter = getAdapter(preset.adapter);
  try {
    const ac = new AbortController();
    const it = adapter.chat({
      apiKey,
      baseURL,
      model: modelId,
      messages: [{ role: 'user', content: 'ping' }],
      signal: ac.signal,
    });
    for await (const c of it) {
      if (c.type === 'text') {
        ac.abort();
        return { ok: true };
      }
      if (c.type === 'error') return { ok: false, message: c.message };
      if (c.type === 'done') return { ok: true };
    }
    return { ok: false, message: '未收到响应' };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
