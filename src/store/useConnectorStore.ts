'use client';
import { create } from 'zustand';
import { getSetting, setSetting } from '@/lib/db/settings';
import { startDeviceFlow, type DeviceFlowState } from '@/lib/connectors/github-device-flow';
import {
  startVercelOAuth,
  waitForVercelCallback,
  type VercelAuthSession,
} from '@/lib/connectors/vercel-oauth';
import { getServersByConnector, getServerById } from '@/lib/mcp/server-registry';
import {
  loadAllTokens as loadMcpTokens,
  saveToken as saveMcpToken,
  patchToken as patchMcpToken,
  deleteToken as deleteMcpToken,
  type McpServerToken,
} from '@/lib/mcp/token-store';
import {
  discoverMetadata,
  registerClient,
  exchangeCode,
  generateVerifier,
  generateChallenge,
  encodeState,
  decodeState,
} from '@/lib/mcp/oauth-client';
import { McpClient } from '@/lib/mcp/mcp-client';

export type ConnectorStatus = 'connected' | 'disconnected';

export interface ConnectorToken {
  accessToken: string;
  scope: string;
  connectedAt: number;
  /** Vercel team ID（可选） */
  teamId?: string;
}

export interface Connector {
  id: string;
  name: string;
  description: string;
  status: ConnectorStatus;
  type: string;
  author: string;
  website?: string;
  privacyURL?: string;
  /** 连接方式：oauth = 弹窗授权，token = 手动填入 API Token */
  authMode: 'oauth' | 'token';
}

interface ConnectorState {
  connectors: Connector[];
  tokens: Record<string, ConnectorToken>;
  detailId: string | null;
  deviceFlowState: DeviceFlowState;
  vercelFlowPhase: 'idle' | 'waiting' | 'error';
  vercelFlowError?: string;
  mcpFlowConnectorId: string | null;
  mcpFlowPhase:
    | 'idle'
    | 'discovering'
    | 'registering'
    | 'awaiting-approval'
    | 'exchanging'
    | 'fetching-tools'
    | 'error';
  mcpFlowError?: string;
  mcpServerTokens: Record<string, McpServerToken>;
  _mcpAbort: (() => void) | null;
  _cancelDeviceFlow: (() => void) | null;
  _vercelSession: VercelAuthSession | null;

  hydrate: () => Promise<void>;
  openDetail: (id: string) => void;
  closeDetail: () => void;
  startGitHubDeviceFlow: () => void;
  startVercelOAuth: () => void;
  /** 手动填入 API Token（Cloudflare 等） */
  connectWithToken: (id: string, token: string) => Promise<void>;
  cancelDeviceFlow: () => void;
  disconnect: (id: string) => Promise<void>;
  startMcpOAuth: (connectorId: string) => Promise<void>;
  refreshMcpTools: (serverId: string) => Promise<void>;
}

/** 内置连接器定义 */
const CONNECTOR_DEFS: Omit<Connector, 'status'>[] = [
  {
    id: 'github',
    name: 'GitHub',
    description: '访问你的 GitHub 仓库、Issues、Pull Requests，让 AI 直接操作代码托管平台。',
    type: '应用',
    author: 'Pencil',
    authMode: 'oauth',
    website: 'https://github.com',
    privacyURL: 'https://docs.github.com/en/site-policy/privacy-policies/github-privacy-statement',
  },
  {
    id: 'vercel',
    name: 'Vercel',
    description: '查看和管理 Vercel 项目、部署、环境变量和域名，让 AI 帮你运维前端应用。',
    type: '应用',
    author: 'Pencil',
    authMode: 'oauth',
    website: 'https://vercel.com',
    privacyURL: 'https://vercel.com/legal/privacy-policy',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    description:
      '通过 OAuth 接入 Cloudflare API MCP，让 AI 操作 Cloudflare API，包括 Pages、Workers、KV、R2、D1 等资源。',
    type: '应用',
    author: 'Pencil',
    authMode: 'oauth',
    website: 'https://cloudflare.com',
    privacyURL: 'https://www.cloudflare.com/privacypolicy/',
  },
];

const TOKENS_SETTING_KEY = 'connectorTokens';

export const useConnectorStore = create<ConnectorState>((set, get) => ({
  connectors: CONNECTOR_DEFS.map((d) => ({ ...d, status: 'disconnected' })),
  tokens: {},
  detailId: null,
  deviceFlowState: { phase: 'idle' },
  vercelFlowPhase: 'idle',
  vercelFlowError: undefined,
  mcpFlowConnectorId: null,
  mcpFlowPhase: 'idle',
  mcpFlowError: undefined,
  mcpServerTokens: {},
  _mcpAbort: null,
  _cancelDeviceFlow: null,
  _vercelSession: null,

  hydrate: async () => {
    const saved = await getSetting<Record<string, ConnectorToken>>(TOKENS_SETTING_KEY);
    let mcp = await loadMcpTokens();
    for (const serverId of Object.keys(mcp)) {
      if (!getServerById(serverId)) {
        mcp = await deleteMcpToken(serverId);
      }
    }

    // 反向：哪些 connector 因为有 MCP token 而算"已连接"
    const mcpConnectorIds = new Set<string>();
    for (const serverId of Object.keys(mcp)) {
      const def = getServerById(serverId);
      if (def) mcpConnectorIds.add(def.connectorId);
    }

    set((s) => ({
      tokens: saved ?? {},
      mcpServerTokens: mcp,
      connectors: s.connectors.map((c) => {
        const isConnected = (saved && saved[c.id]) || mcpConnectorIds.has(c.id);
        return isConnected ? { ...c, status: 'connected' } : c;
      }),
    }));
  },

  openDetail: (id) => set({ detailId: id }),

  closeDetail: () => {
    get().cancelDeviceFlow();
    set({ detailId: null });
  },

  startGitHubDeviceFlow: () => {
    get()._cancelDeviceFlow?.();
    const cancel = startDeviceFlow(
      (state) => set({ deviceFlowState: state }),
      async (accessToken, scope) => {
        const token: ConnectorToken = { accessToken, scope, connectedAt: Date.now() };
        const nextTokens = { ...get().tokens, github: token };
        await setSetting(TOKENS_SETTING_KEY, nextTokens);
        set((s) => ({
          tokens: nextTokens,
          connectors: s.connectors.map((c) =>
            c.id === 'github' ? { ...c, status: 'connected' } : c,
          ),
          _cancelDeviceFlow: null,
        }));
      },
    );
    set({ _cancelDeviceFlow: cancel });
  },

  startVercelOAuth: () => {
    get()._cancelDeviceFlow?.();
    set({ vercelFlowPhase: 'waiting', vercelFlowError: undefined });

    void startVercelOAuth()
      .then((session) => {
        set({ _vercelSession: session });
        const removeListener = waitForVercelCallback(
          session,
          async (result) => {
            removeListener();
            const token: ConnectorToken = {
              accessToken: result.accessToken,
              scope: '',
              connectedAt: Date.now(),
              teamId: result.teamId,
            };
            const nextTokens = { ...get().tokens, vercel: token };
            await setSetting(TOKENS_SETTING_KEY, nextTokens);
            set((s) => ({
              tokens: nextTokens,
              connectors: s.connectors.map((c) =>
                c.id === 'vercel' ? { ...c, status: 'connected' } : c,
              ),
              vercelFlowPhase: 'idle',
              _vercelSession: null,
              _cancelDeviceFlow: null,
            }));
          },
          (error) => {
            removeListener();
            set({ vercelFlowPhase: 'error', vercelFlowError: error, _cancelDeviceFlow: null });
          },
        );
        set({ _cancelDeviceFlow: removeListener });
      })
      .catch((e: Error) => {
        set({ vercelFlowPhase: 'error', vercelFlowError: e.message });
      });
  },

  startMcpOAuth: async (connectorId: string) => {
    // 清理可能正在进行中的 flow（重入保护）
    get()._mcpAbort?.();
    get()._cancelDeviceFlow?.();
    const servers = getServersByConnector(connectorId);
    if (servers.length === 0) {
      set({
        mcpFlowPhase: 'error',
        mcpFlowError: `connector ${connectorId} 没有关联任何 MCP server`,
      });
      return;
    }
    // 第一期：一对一
    const server = servers[0];
    const redirectUri = `${window.location.origin}/auth/mcp/callback/`;

    set({
      mcpFlowConnectorId: connectorId,
      mcpFlowPhase: 'discovering',
      mcpFlowError: undefined,
    });

    try {
      const meta = await discoverMetadata(server.serverUrl);

      const existing = get().mcpServerTokens[server.id];
      let clientId = existing?.clientId;
      let clientSecret = existing?.clientSecret;

      if (!clientId) {
        if (!meta.registration_endpoint) {
          throw new Error(
            '该 MCP server 不支持动态客户端注册（registration_endpoint 缺失），暂未支持手填 client_id',
          );
        }
        set({ mcpFlowPhase: 'registering' });
        const reg = await registerClient(meta.registration_endpoint, redirectUri, 'Pencil');
        clientId = reg.client_id;
        clientSecret = reg.client_secret;
      }

      const codeVerifier = generateVerifier();
      const codeChallenge = await generateChallenge(codeVerifier);
      const nonce = generateVerifier().slice(0, 16);
      const state = encodeState({ serverId: server.id, nonce });

      sessionStorage.setItem(
        `mcp-oauth:${state}`,
        JSON.stringify({
          codeVerifier,
          serverId: server.id,
          clientId,
          clientSecret,
          endpoint: server.serverUrl,
        }),
      );

      const authParams = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      if (server.scopes) authParams.set('scope', server.scopes);

      const popup = window.open(
        `${meta.authorization_endpoint}?${authParams}`,
        'mcp-oauth',
        'width=520,height=680,left=200,top=80',
      );
      if (!popup) throw new Error('弹窗被浏览器拦截，请允许弹窗后重试。');

      set({ mcpFlowPhase: 'awaiting-approval' });

      // 监听回调
      const handler = async (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        const data = event.data as { type?: string; code?: string; state?: string; error?: string };
        if (data.type !== 'mcp-oauth-callback') return;

        window.removeEventListener('message', handler);
        set({ _mcpAbort: null });

        const stored = sessionStorage.getItem(`mcp-oauth:${data.state ?? ''}`);
        sessionStorage.removeItem(`mcp-oauth:${data.state ?? ''}`);

        try {
          if (data.error) throw new Error(data.error);
          if (!data.code || !data.state) throw new Error('授权回调缺少 code/state');
          if (!stored) throw new Error('state 不匹配（sessionStorage 中无对应记录）');

          const decoded = decodeState(data.state);
          if (decoded.serverId !== server.id) throw new Error('state 中的 serverId 不匹配');

          const ctx = JSON.parse(stored) as {
            codeVerifier: string;
            clientId: string;
            clientSecret?: string;
            endpoint: string;
          };

          set({ mcpFlowPhase: 'exchanging' });
          const tokens = await exchangeCode({
            tokenEndpoint: meta.token_endpoint,
            code: data.code,
            codeVerifier: ctx.codeVerifier,
            clientId: ctx.clientId,
            clientSecret: ctx.clientSecret,
            redirectUri,
          });

          let saved: McpServerToken = {
            serverId: server.id,
            endpoint: ctx.endpoint,
            clientId: ctx.clientId,
            clientSecret: ctx.clientSecret,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            expiresAt: tokens.expiresAt,
            scope: tokens.scope,
            connectedAt: Date.now(),
          };
          await saveMcpToken(saved);

          set({ mcpFlowPhase: 'fetching-tools' });
          const client = new McpClient(ctx.endpoint, async () => tokens.accessToken);
          let tools;
          try {
            await client.initialize();
            tools = await client.listTools();
          } finally {
            client.close();
          }
          saved = { ...saved, cachedTools: tools, toolsRefreshedAt: Date.now() };
          await saveMcpToken(saved);

          const all = { ...get().mcpServerTokens, [server.id]: saved };
          set((s) => ({
            mcpServerTokens: all,
            mcpFlowPhase: 'idle',
            mcpFlowConnectorId: null,
            connectors: s.connectors.map((c) =>
              c.id === connectorId ? { ...c, status: 'connected' } : c,
            ),
          }));
        } catch (e) {
          set({
            mcpFlowPhase: 'error',
            mcpFlowError: (e as Error).message,
          });
        }
      };
      window.addEventListener('message', handler);
      set({ _mcpAbort: () => window.removeEventListener('message', handler) });
    } catch (e) {
      set({ mcpFlowPhase: 'error', mcpFlowError: (e as Error).message });
    }
  },

  refreshMcpTools: async (serverId: string) => {
    const t = get().mcpServerTokens[serverId];
    if (!t) return;
    const { ensureFreshToken } = await import('@/lib/mcp/token-store');
    const client = new McpClient(t.endpoint, () => ensureFreshToken(serverId));
    let tools;
    try {
      await client.initialize();
      tools = await client.listTools();
    } finally {
      client.close();
    }
    const updated = await patchMcpToken(serverId, {
      cachedTools: tools,
      toolsRefreshedAt: Date.now(),
    });
    if (updated) {
      set((s) => ({ mcpServerTokens: { ...s.mcpServerTokens, [serverId]: updated } }));
    }
  },

  connectWithToken: async (id, token) => {
    const connToken: ConnectorToken = { accessToken: token, scope: '', connectedAt: Date.now() };
    const nextTokens = { ...get().tokens, [id]: connToken };
    await setSetting(TOKENS_SETTING_KEY, nextTokens);
    set((s) => ({
      tokens: nextTokens,
      connectors: s.connectors.map((c) => (c.id === id ? { ...c, status: 'connected' } : c)),
    }));
  },

  cancelDeviceFlow: () => {
    get()._cancelDeviceFlow?.();
    get()._mcpAbort?.();
    set({
      deviceFlowState: { phase: 'idle' },
      vercelFlowPhase: 'idle',
      vercelFlowError: undefined,
      mcpFlowPhase: 'idle',
      mcpFlowConnectorId: null,
      mcpFlowError: undefined,
      _cancelDeviceFlow: null,
      _mcpAbort: null,
      _vercelSession: null,
    });
  },

  disconnect: async (id) => {
    const nextTokens = { ...get().tokens };
    delete nextTokens[id];
    await setSetting(TOKENS_SETTING_KEY, nextTokens);

    const servers = getServersByConnector(id);
    let mcpNext = get().mcpServerTokens;
    for (const s of servers) {
      mcpNext = await deleteMcpToken(s.id);
    }

    set((s) => ({
      tokens: nextTokens,
      mcpServerTokens: mcpNext,
      connectors: s.connectors.map((c) => (c.id === id ? { ...c, status: 'disconnected' } : c)),
      deviceFlowState: { phase: 'idle' },
      vercelFlowPhase: 'idle',
      mcpFlowPhase: 'idle',
      mcpFlowConnectorId: null,
    }));
  },
}));
