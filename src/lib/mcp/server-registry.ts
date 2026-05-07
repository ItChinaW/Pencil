// src/lib/mcp/server-registry.ts
/** 一个远程 MCP server 的配置 */
export interface McpServerDef {
  /** 全局唯一 id，会出现在工具命名前缀里。允许连字符。 */
  id: string;
  /** 关联到哪张 connector 卡（CONNECTOR_DEFS 的 id） */
  connectorId: string;
  displayName: string;
  /** MCP 服务端点。优先使用 streamable-http /mcp；旧服务可使用 /sse */
  serverUrl: string;
  /** 可选：authorize 请求中带的 scope */
  scopes?: string;
}

export const MCP_SERVERS: McpServerDef[] = [
  {
    id: 'cloudflare-api',
    connectorId: 'cloudflare',
    displayName: 'Cloudflare API',
    serverUrl: 'https://mcp.cloudflare.com/mcp',
  },
];

export function getServersByConnector(connectorId: string): McpServerDef[] {
  return MCP_SERVERS.filter((s) => s.connectorId === connectorId);
}

export function getServerById(serverId: string): McpServerDef | undefined {
  return MCP_SERVERS.find((s) => s.id === serverId);
}
