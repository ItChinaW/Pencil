import type { ErrorCode, Role } from '@/types';
import type { ToolDefinition, ToolCall, ToolResult } from '@/lib/tools/executor';

export type { ToolCall, ToolResult };

export interface ChatMessage {
  role: Role | 'tool';
  content: string;
  reasoning_content?: string;
  /** tool_call_id，role=tool 时必填 */
  tool_call_id?: string;
  /** AI 发起的工具调用列表，role=assistant 时可能有 */
  tool_calls?: ToolCall[];
}

export interface ChatRequest {
  apiKey: string;
  baseURL: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  signal?: AbortSignal;
  /** 可用工具列表，有值时启用 function calling */
  tools?: ToolDefinition[];
}

export type ChatChunk =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_call'; toolCall: ToolCall }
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
