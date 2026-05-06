import type { ProviderPreset } from './types';

export const PRESETS: ProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    adapter: 'openai-compatible',
    baseURL: 'https://api.openai.com/v1',
    keyURL: 'https://platform.openai.com/api-keys',
    models: [
      { id: 'gpt-4o', name: 'GPT-4o' },
      { id: 'gpt-4o-mini', name: 'GPT-4o mini' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    adapter: 'anthropic',
    baseURL: 'https://api.anthropic.com',
    keyURL: 'https://console.anthropic.com/settings/keys',
    models: [
      { id: 'claude-opus-4-7', name: 'Claude Opus 4.7' },
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
      { id: 'claude-haiku-4-5-20251001', name: 'Claude Haiku 4.5' },
    ],
    notes: 'browser-cors-required',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    adapter: 'gemini',
    baseURL: 'https://generativelanguage.googleapis.com',
    keyURL: 'https://aistudio.google.com/apikey',
    models: [
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    adapter: 'openai-compatible',
    baseURL: 'https://api.deepseek.com/v1',
    keyURL: 'https://platform.deepseek.com/api_keys',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat' },
      { id: 'deepseek-reasoner', name: 'DeepSeek R1' },
    ],
  },
  {
    id: 'xiaomi',
    name: '小米',
    adapter: 'openai-compatible',
    baseURL: '',
    keyURL: '',
    models: [],
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    adapter: 'openai-compatible',
    baseURL: 'https://api.minimax.chat/v1',
    keyURL: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
    models: [{ id: 'abab6.5s-chat', name: 'abab6.5s' }],
  },
  {
    id: 'zhipu',
    name: '智谱 AI',
    adapter: 'openai-compatible',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    keyURL: 'https://open.bigmodel.cn/usercenter/apikeys',
    models: [
      { id: 'glm-4-plus', name: 'GLM-4 Plus' },
      { id: 'glm-4-flash', name: 'GLM-4 Flash' },
    ],
  },
];

export function getBuiltinPreset(id: string): ProviderPreset | undefined {
  return PRESETS.find((p) => p.id === id);
}
