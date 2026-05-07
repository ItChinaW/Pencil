import { getSetting, setSetting } from '@/lib/db/settings';
import { discoverMetadata, refreshAccessToken } from './oauth-client';

/** MCP server 工具描述（OpenAI function schema 兼容） */
export interface McpToolDescriptor {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export interface McpServerToken {
  serverId: string;
  endpoint: string;
  clientId: string;
  clientSecret?: string;
  accessToken: string;
  refreshToken?: string;
  /** ms timestamp；0 表示无过期 */
  expiresAt: number;
  scope?: string;
  connectedAt: number;
  cachedTools?: McpToolDescriptor[];
  toolsRefreshedAt?: number;
}

const KEY = 'mcpServerTokens';

export async function loadAllTokens(): Promise<Record<string, McpServerToken>> {
  return (await getSetting<Record<string, McpServerToken>>(KEY)) ?? {};
}

export async function getToken(serverId: string): Promise<McpServerToken | undefined> {
  const all = await loadAllTokens();
  return all[serverId];
}

export async function saveToken(token: McpServerToken): Promise<Record<string, McpServerToken>> {
  const all = await loadAllTokens();
  all[token.serverId] = token;
  await setSetting(KEY, all);
  return all;
}

export async function patchToken(
  serverId: string,
  patch: Partial<McpServerToken>,
): Promise<McpServerToken | undefined> {
  const all = await loadAllTokens();
  const existing = all[serverId];
  if (!existing) return undefined;
  const next = { ...existing, ...patch };
  all[serverId] = next;
  await setSetting(KEY, all);
  return next;
}

export async function deleteToken(serverId: string): Promise<Record<string, McpServerToken>> {
  const all = await loadAllTokens();
  delete all[serverId];
  await setSetting(KEY, all);
  return all;
}

const REFRESH_LEEWAY_MS = 60_000;

/**
 * 返回该 server 的有效 access token。临近过期会自动用 refresh_token 续期。
 * 续期失败抛错（调用方应当把对应 server 标记为 disconnected）。
 */
export async function ensureFreshToken(serverId: string): Promise<string> {
  const t = await getToken(serverId);
  if (!t) throw new Error(`MCP server ${serverId} 未连接`);
  if (t.expiresAt === 0 || t.expiresAt - Date.now() > REFRESH_LEEWAY_MS) {
    return t.accessToken;
  }
  if (!t.refreshToken) {
    throw new Error(`MCP server ${serverId} 的 access token 已过期且无 refresh token，请重新连接`);
  }
  const meta = await discoverMetadata(t.endpoint);
  const next = await refreshAccessToken({
    tokenEndpoint: meta.token_endpoint,
    refreshToken: t.refreshToken,
    clientId: t.clientId,
    clientSecret: t.clientSecret,
  });
  await patchToken(serverId, {
    accessToken: next.accessToken,
    refreshToken: next.refreshToken ?? t.refreshToken,
    expiresAt: next.expiresAt,
  });
  return next.accessToken;
}
