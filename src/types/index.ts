import type { DeployEvent } from '@/lib/deploy/events';

export type Role = 'user' | 'assistant' | 'system';
export type MessageStatus = 'streaming' | 'complete' | 'error';
export type Locale = 'zh' | 'en';
export type Theme = 'light' | 'dark' | 'system';

export interface ModelRef {
  providerId: string;
  modelId: string;
}

export interface Conversation {
  id: string;
  title: string;
  modelRef: ModelRef;
  createdAt: number;
  updatedAt: number;
}

export interface Message {
  id: string;
  conversationId: string;
  role: Role;
  content: string;
  /** 推理模型返回的 reasoning_content，仅用于续接 API 上下文，不展示给用户 */
  reasoningContent?: string;
  status: MessageStatus;
  errorMessage?: string;
  createdAt: number;
  modelRef?: ModelRef;
  /** Live progress events captured during deploy tool calls. */
  deployEvents?: DeployEvent[];
}

export interface Credential {
  providerId: string;
  apiKey: string;
  baseURL?: string;
  customModels?: { id: string; name: string }[];
  enabled: boolean;
}

export type ErrorCode = 'auth' | 'rate_limit' | 'network' | 'unknown';
