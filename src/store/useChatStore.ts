import { create } from 'zustand';
import type { Conversation, Message } from '@/types';
import {
  createConversation,
  deleteConversation as dbDeleteConv,
  listConversations,
  renameConversation as dbRenameConv,
  touchConversation,
} from '@/lib/db/conversations';
import { appendMessage, listMessages, updateMessage } from '@/lib/db/messages';
import { getEffectivePreset, useSettingsStore } from './useSettingsStore';
import { getAdapter } from '@/lib/providers/registry';
import type { ChatMessage } from '@/lib/providers/types';
import type { ErrorCode } from '@/types';

function codeLabel(c: ErrorCode): string {
  if (c === 'auth') return '认证失败';
  if (c === 'rate_limit') return '速率限制';
  if (c === 'network') return '网络错误';
  return '请求失败';
}

interface ChatState {
  conversations: Conversation[];
  activeConversationId: string | null;
  messagesByConv: Record<string, Message[]>;
  streamingMessageId: string | null;
  abortController: AbortController | null;

  hydrate: () => Promise<void>;
  selectConversation: (id: string) => Promise<void>;
  newConversation: () => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;

  sendMessage: (text: string) => Promise<void>;
  stopGeneration: () => void;
  retryMessage: (messageId: string) => Promise<void>;
}

function fallbackTitle(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length <= 20 ? t : t.slice(0, 20) + '…';
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeConversationId: null,
  messagesByConv: {},
  streamingMessageId: null,
  abortController: null,

  hydrate: async () => {
    const list = await listConversations();
    set({ conversations: list });
    if (list.length > 0) {
      await get().selectConversation(list[0].id);
    }
  },

  selectConversation: async (id) => {
    const msgs = await listMessages(id);
    set((s) => ({
      activeConversationId: id,
      messagesByConv: { ...s.messagesByConv, [id]: msgs },
    }));
  },

  newConversation: async () => {
    const settings = useSettingsStore.getState();
    const ref = settings.selectedModel ?? { providerId: 'openai', modelId: 'gpt-4o' };
    const c = await createConversation({ title: '新会话', modelRef: ref });
    set((s) => ({
      conversations: [c, ...s.conversations],
      activeConversationId: c.id,
      messagesByConv: { ...s.messagesByConv, [c.id]: [] },
    }));
  },

  renameConversation: async (id, title) => {
    await dbRenameConv(id, title);
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, title, updatedAt: Date.now() } : c,
      ),
    }));
  },

  deleteConversation: async (id) => {
    await dbDeleteConv(id);
    set((s) => {
      const rest = { ...s.messagesByConv };
      delete rest[id];
      return {
        conversations: s.conversations.filter((c) => c.id !== id),
        messagesByConv: rest,
        activeConversationId: s.activeConversationId === id ? null : s.activeConversationId,
      };
    });
  },

  sendMessage: async (text) => {
    const settings = useSettingsStore.getState();
    if (!settings.selectedModel) throw new Error('未选择模型');
    const cred = settings.providers[settings.selectedModel.providerId];
    if (!cred?.apiKey) throw new Error('未配置 API Key');
    const preset = getEffectivePreset(settings.selectedModel.providerId, settings.customProviders);
    if (!preset) throw new Error('未知 provider');

    let convId = get().activeConversationId;
    if (!convId) {
      await get().newConversation();
      convId = get().activeConversationId!;
      await get().renameConversation(convId, fallbackTitle(text));
    }

    const userMsg = await appendMessage({
      conversationId: convId,
      role: 'user',
      content: text,
      status: 'complete',
    });
    const assistantMsg = await appendMessage({
      conversationId: convId,
      role: 'assistant',
      content: '',
      status: 'streaming',
      modelRef: settings.selectedModel,
    });

    set((s) => ({
      messagesByConv: {
        ...s.messagesByConv,
        [convId!]: [...(s.messagesByConv[convId!] ?? []), userMsg, assistantMsg],
      },
      streamingMessageId: assistantMsg.id,
    }));

    const baseURL = cred.baseURL || preset.baseURL;
    const adapter = getAdapter(preset.adapter);
    const ac = new AbortController();
    set({ abortController: ac });

    const history: ChatMessage[] = (get().messagesByConv[convId] ?? [])
      .filter((m) => m.id !== assistantMsg.id && m.status !== 'error')
      .map((m) => ({ role: m.role, content: m.content }));

    let buffer = '';
    let lastFlush = 0;
    const flush = () => {
      lastFlush = Date.now();
      set((s) => ({
        messagesByConv: {
          ...s.messagesByConv,
          [convId!]: (s.messagesByConv[convId!] ?? []).map((m) =>
            m.id === assistantMsg.id ? { ...m, content: buffer } : m,
          ),
        },
      }));
    };

    let finalStatus: 'complete' | 'error' = 'complete';
    let errorMessage: string | undefined;

    try {
      for await (const chunk of adapter.chat({
        apiKey: cred.apiKey,
        baseURL,
        model: settings.selectedModel.modelId,
        messages: history,
        signal: ac.signal,
      })) {
        if (chunk.type === 'text') {
          buffer += chunk.delta;
          if (Date.now() - lastFlush >= 50) flush();
        } else if (chunk.type === 'done') {
          flush();
          break;
        } else if (chunk.type === 'error') {
          finalStatus = 'error';
          errorMessage = chunk.message;
          void import('@/components/ui/Toast').then(({ showError }) =>
            showError(`${codeLabel(chunk.code)}：${chunk.message}`),
          );
          flush();
          break;
        }
      }
    } finally {
      set({ streamingMessageId: null, abortController: null });
    }

    await updateMessage(assistantMsg.id, {
      content: buffer,
      status: finalStatus,
      errorMessage,
    });
    await touchConversation(convId);

    set((s) => ({
      messagesByConv: {
        ...s.messagesByConv,
        [convId!]: (s.messagesByConv[convId!] ?? []).map((m) =>
          m.id === assistantMsg.id
            ? { ...m, content: buffer, status: finalStatus, errorMessage }
            : m,
        ),
      },
    }));
  },

  stopGeneration: () => {
    get().abortController?.abort();
  },

  retryMessage: async (messageId) => {
    const convId = get().activeConversationId;
    if (!convId) return;
    const msgs = get().messagesByConv[convId] ?? [];
    const idx = msgs.findIndex((m) => m.id === messageId);
    if (idx < 1) return;
    const userMsg = msgs[idx - 1];
    if (userMsg.role !== 'user') return;

    const cleaned = msgs.slice(0, idx - 1);
    set((s) => ({ messagesByConv: { ...s.messagesByConv, [convId]: cleaned } }));
    await get().sendMessage(userMsg.content);
  },
}));
