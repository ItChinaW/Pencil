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
  status: MessageStatus;
  errorMessage?: string;
  createdAt: number;
  modelRef?: ModelRef;
}

export interface Credential {
  providerId: string;
  apiKey: string;
  baseURL?: string;
  customModels?: { id: string; name: string }[];
  enabled: boolean;
}

export type ErrorCode = 'auth' | 'rate_limit' | 'network' | 'unknown';
