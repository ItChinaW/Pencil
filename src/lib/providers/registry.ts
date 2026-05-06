import { anthropicAdapter } from './anthropic';
import { geminiAdapter } from './gemini';
import { openaiCompatibleAdapter } from './openai-compatible';
import type { AdapterId, ProviderAdapter } from './types';

const ADAPTERS: Record<AdapterId, ProviderAdapter> = {
  'openai-compatible': openaiCompatibleAdapter,
  anthropic: anthropicAdapter,
  gemini: geminiAdapter,
};

export function getAdapter(id: AdapterId): ProviderAdapter {
  return ADAPTERS[id];
}
