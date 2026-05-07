import { getSetting, setSetting } from '@/lib/db/settings';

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
