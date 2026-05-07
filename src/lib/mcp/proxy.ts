const ALLOWED_MCP_PROXY_HOSTS = new Set([
  'mcp.cloudflare.com',
  'bindings.mcp.cloudflare.com',
  'docs.mcp.cloudflare.com',
]);

export function shouldProxyMcpUrl(url: string): boolean {
  try {
    return ALLOWED_MCP_PROXY_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function toMcpProxyUrl(url: string): string {
  if (!shouldProxyMcpUrl(url)) return url;
  return `/api/mcp/proxy?url=${encodeURIComponent(url)}`;
}

export function proxyAwareFetch(url: string, init?: RequestInit): Promise<Response> {
  return fetch(toMcpProxyUrl(url), init);
}
