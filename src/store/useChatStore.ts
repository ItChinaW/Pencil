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
import type { ChatMessage, ToolCall } from '@/lib/providers/types';
import { translate } from '@/i18n';
import { useConnectorStore } from './useConnectorStore';
import { GITHUB_TOOLS } from '@/lib/tools/github-tools';
import { executeTool } from '@/lib/tools/executor';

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

    // 检查已连接的服务，注入对应工具
    const connectorState = useConnectorStore.getState();
    const githubToken = connectorState.tokens['github']?.accessToken;
    const gmailToken = connectorState.tokens['gmail']?.accessToken;

    // 把已连接的 MCP server 缓存的工具转换成 OpenAI function schema
    const mcpTokens = connectorState.mcpServerTokens ?? {};
    const mcpToolDefs = Object.entries(mcpTokens).flatMap(([serverId, rec]) =>
      (rec.cachedTools ?? []).map((t) => ({
        type: 'function' as const,
        function: {
          name: `mcp__${serverId}__${t.name}`,
          description: t.description ?? '',
          parameters: t.inputSchema as Record<string, unknown>,
        },
      })),
    );

    const tools =
      preset.adapter === 'openai-compatible'
        ? [...(githubToken ? GITHUB_TOOLS : []), ...mcpToolDefs]
        : undefined;
    const activeTools = tools?.length ? tools : undefined;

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
      // Tool calling 循环：AI 可能多轮调用工具
      const messages = [...history];
      let maxRounds = 5; // 防止无限循环

      while (maxRounds-- > 0) {
        const pendingToolCalls: ToolCall[] = [];

        for await (const chunk of adapter.chat({
          apiKey: cred.apiKey,
          baseURL,
          model: settings.selectedModel.modelId,
          messages,
          signal: ac.signal,
          tools: activeTools,
        })) {
          if (chunk.type === 'text') {
            buffer += chunk.delta;
            if (Date.now() - lastFlush >= 50) flush();
          } else if (chunk.type === 'tool_call') {
            pendingToolCalls.push(chunk.toolCall);
          } else if (chunk.type === 'done') {
            flush();
            break;
          } else if (chunk.type === 'error') {
            finalStatus = 'error';
            errorMessage = chunk.message;
            const locale = useSettingsStore.getState().locale;
            const label = translate(locale, `error.${chunk.code}` as const);
            void import('@/components/ui/Toast').then(({ showError }) =>
              showError(`${label}：${chunk.message}`),
            );
            flush();
            break;
          }
        }

        // 没有工具调用，或出错，退出循环
        if (pendingToolCalls.length === 0 || finalStatus === 'error') break;

        // 有工具调用：显示"正在调用工具…"提示
        const toolNames = pendingToolCalls.map((tc) => tc.function.name).join(', ');
        buffer += `\n\n> 🔧 正在调用工具：${toolNames}\n\n`;
        flush();

        // 把 assistant 的 tool_calls 加入消息历史
        messages.push({
          role: 'assistant',
          content: '',
          tool_calls: pendingToolCalls,
        });

        // 执行所有工具调用
        const toolResults = await Promise.all(
          pendingToolCalls.map((tc) => executeTool(tc, { github: githubToken })),
        );

        // 把工具结果加入消息历史
        for (const result of toolResults) {
          messages.push({
            role: 'tool',
            content: result.content,
            tool_call_id: result.tool_call_id,
          });
        }

        // 清空 buffer 让 AI 继续生成最终回答
        buffer = buffer.replace(/\n\n> 🔧.*\n\n$/, '\n\n');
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
