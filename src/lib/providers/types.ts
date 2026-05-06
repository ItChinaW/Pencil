import type { ErrorCode, Role } from '@/types';

export interface ChatMessage {
  role: Role;
  content: string;
}

export interface ChatRequest {
  apiKey: string;
  baseURL: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  signal?: AbortSignal;
}

export type ChatChunk =
  | { type: 'text'; delta: string }
  | { type: 'done'; usage?: { promptTokens: number; completionTokens: number } }
  | { type: 'error'; message: string; code: ErrorCode };

export type AdapterId = 'openai-compatible' | 'anthropic' | 'gemini';

export interface ProviderAdapter {
  id: AdapterId;
  chat(req: ChatRequest): AsyncIterable<ChatChunk>;
}

export interface ProviderPreset {
  id: string;
  name: string;
  adapter: AdapterId;
  baseURL: string;
  keyURL: string;
  models: { id: string; name: string }[];
  notes?: 'browser-cors-required';
}
