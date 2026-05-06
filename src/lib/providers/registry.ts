import { openaiCompatibleAdapter } from './openai-compatible';
import type { AdapterId, ProviderAdapter } from './types';

const ADAPTERS: Record<AdapterId, ProviderAdapter | null> = {
  'openai-compatible': openaiCompatibleAdapter,
  anthropic: null,
  gemini: null,
};

export function getAdapter(id: AdapterId): ProviderAdapter {
  const a = ADAPTERS[id];
  if (!a) throw new Error(`Adapter not implemented in M1: ${id}`);
  return a;
}
