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
import { DEPLOYMENT_ASSISTANT_TOOLS } from '@/lib/tools/deployment-tools';
import { DEPLOY_TOOLS } from '@/lib/tools/deploy-tools';
import type { DeployEvent } from '@/lib/deploy';
import { executeTool } from '@/lib/tools/executor';
import { getServerById } from '@/lib/mcp/server-registry';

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

function isDeepSeekThinkingModel(providerId: string, modelId: string): boolean {
  return /deepseek/i.test(providerId) || /deepseek/i.test(modelId);
}

const ASSISTANT_SYSTEM_PROMPT = `你是 Pencil 里的 AI 助手。始终使用简体中文回答。用户让你部署/上线网站、查看 Cloudflare Pages、或要求配合 GitHub + Cloudflare 时，要主动理解为可执行的部署任务。

- 用户要求把已有 GitHub 仓库部署、上线、发布到 Cloudflare 时，调用 deploy_repo_to_pages({owner, repo, branch?, projectName?})，应用会自动完成账户选择、项目创建、Git 绑定、构建轮询，并返回 pages.dev URL。
- 工具返回 {error:'github_app_not_installed', installUrl} 时，告诉用户去 installUrl 安装 Cloudflare Pages GitHub App，然后回到此处点击重试。
- 工具返回 {error:'project_name_conflict', existingSource} 时，提示用户改一个 projectName 重试。
- 工具返回 {error:'build_failed', failedStage, logsExcerpt} 时，把 failedStage 和 logsExcerpt 转述给用户，建议下一步。
- GitHub 已连接时可使用 github_* 工具读写仓库。
- Cloudflare API MCP 已连接时可使用 mcp__cloudflare-api__* 工具操作 Pages 之外的 Cloudflare 资源（Workers / DNS / KV / R2）。
- 如果当前模型不能产生 tool_calls，必须明确说明”当前模型没有发起工具调用”，并建议切换到支持 OpenAI function calling 的模型。`;

const TOOL_BATCH_TIMEOUT_MS = 45_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(new Error(`${label}超时，请稍后重试或检查连接器授权。`)), ms);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeout) clearTimeout(timeout);
  });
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
    const mcpToolDefs = Object.entries(mcpTokens).flatMap(([serverId, rec]) => {
      if (!getServerById(serverId)) return [];
      return (rec.cachedTools ?? [])
        .filter((t) => !(serverId === 'cloudflare-api' && /^pages[_/]/i.test(t.name)))
        .map((t) => ({
          type: 'function' as const,
          function: {
            name: `mcp__${serverId}__${t.name}`,
            description: t.description ?? '',
            parameters: t.inputSchema as Record<string, unknown>,
          },
        }));
    });

    const tools =
      preset.adapter === 'openai-compatible'
        ? [
            ...DEPLOYMENT_ASSISTANT_TOOLS,
            ...DEPLOY_TOOLS,
            ...(githubToken ? GITHUB_TOOLS : []),
            ...mcpToolDefs,
          ]
        : undefined;
    const activeTools = tools?.length ? tools : undefined;

    const needsReasoningReplay = isDeepSeekThinkingModel(
      settings.selectedModel.providerId,
      settings.selectedModel.modelId,
    );
    const history: ChatMessage[] = (get().messagesByConv[convId] ?? [])
      .filter((m) => m.id !== assistantMsg.id && m.status !== 'error')
      .filter((m) => !(needsReasoningReplay && m.role === 'assistant' && !m.reasoningContent))
      .map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.reasoningContent ? { reasoning_content: m.reasoningContent } : {}),
      }));

    let buffer = '';
    let reasoningBuffer = '';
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
    const executedToolNames: string[] = [];

    try {
      // Tool calling 循环：AI 可能多轮调用工具
      const messages: ChatMessage[] = [
        { role: 'system', content: ASSISTANT_SYSTEM_PROMPT },
        ...history,
      ];
      const MAX_ROUNDS = 20;
      let roundsLeft = MAX_ROUNDS;
      let hitRoundLimit = false;

      while (roundsLeft-- > 0) {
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
          } else if (chunk.type === 'reasoning') {
            reasoningBuffer += chunk.delta;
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
        if (roundsLeft <= 0) {
          hitRoundLimit = true;
          break;
        }
        executedToolNames.push(...pendingToolCalls.map((tc) => tc.function.name));

        // 有工具调用：显示"正在调用工具…"提示
        const toolNames = pendingToolCalls.map((tc) => tc.function.name).join(', ');
        buffer += `\n\n> 🔧 正在调用工具：${toolNames}\n\n`;
        flush();

        // 把 assistant 的 tool_calls 加入消息历史
        messages.push({
          role: 'assistant',
          content: '',
          ...(reasoningBuffer ? { reasoning_content: reasoningBuffer } : {}),
          tool_calls: pendingToolCalls,
        });

        // 执行所有工具调用
        const onDeployEvent = (e: DeployEvent) => {
          set((s) => ({
            messagesByConv: {
              ...s.messagesByConv,
              [convId!]: (s.messagesByConv[convId!] ?? []).map((m) =>
                m.id === assistantMsg.id
                  ? { ...m, deployEvents: [...(m.deployEvents ?? []), e] }
                  : m,
              ),
            },
          }));
        };

        const toolResults = await withTimeout(
          Promise.all(
            pendingToolCalls.map((tc) =>
              executeTool(
                tc,
                { github: githubToken, gmail: gmailToken },
                { onEvent: onDeployEvent },
              ),
            ),
          ),
          TOOL_BATCH_TIMEOUT_MS,
          '工具调用',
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

      if (hitRoundLimit && finalStatus !== 'error') {
        finalStatus = 'error';
        errorMessage = `工具调用轮数达到上限（${MAX_ROUNDS} 轮），任务被截断。`;
        const note = `\n\n> ⚠️ 已达到工具调用轮数上限（${MAX_ROUNDS} 轮），本次任务被截断。请回复"继续"让我接着排查，或拆分成更小的步骤重发。`;
        buffer = (buffer.trim() ? buffer : '任务尚未完成。') + note;
      }
    } catch (e) {
      finalStatus = 'error';
      errorMessage = (e as Error).message;
      buffer = buffer.trim() ? buffer : '请求没有返回可显示内容。';
    } finally {
      set({ streamingMessageId: null, abortController: null });
    }

    const finalEvents = (get().messagesByConv[convId!] ?? []).find(
      (m) => m.id === assistantMsg.id,
    )?.deployEvents;

    await updateMessage(assistantMsg.id, {
      content: buffer,
      reasoningContent: reasoningBuffer || undefined,
      status: finalStatus,
      errorMessage,
      deployEvents: finalEvents,
    });
    await touchConversation(convId);

    set((s) => ({
      messagesByConv: {
        ...s.messagesByConv,
        [convId!]: (s.messagesByConv[convId!] ?? []).map((m) =>
          m.id === assistantMsg.id
            ? {
                ...m,
                content: buffer,
                reasoningContent: reasoningBuffer || undefined,
                status: finalStatus,
                errorMessage,
                deployEvents: finalEvents,
              }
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
