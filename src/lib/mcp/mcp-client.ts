import type { McpToolDescriptor } from './token-store';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse<T = unknown> {
  jsonrpc: '2.0';
  id: number;
  result?: T;
  error?: { code: number; message: string };
}

export interface McpInitializeResult {
  protocolVersion: string;
  capabilities: Record<string, unknown>;
  serverInfo: { name: string; version?: string };
}

export interface McpCallToolResult {
  content: unknown;
  isError?: boolean;
}

interface McpListToolsResult {
  tools: Array<{
    name: string;
    description?: string;
    inputSchema: Record<string, unknown>;
  }>;
}

const PROTOCOL_VERSION = '2024-11-05';
const CLIENT_INFO = { name: 'pencil', version: '0.1.0' };

export class McpClient {
  private nextId = 1;
  constructor(
    private readonly endpoint: string,
    private readonly getAccessToken: () => Promise<string>,
  ) {}

  async initialize(): Promise<McpInitializeResult> {
    return this.call<McpInitializeResult>('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: CLIENT_INFO,
    });
  }

  async listTools(): Promise<McpToolDescriptor[]> {
    const result = await this.call<McpListToolsResult>('tools/list', {});
    return result.tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    }));
  }

  async callTool(name: string, args: unknown): Promise<McpCallToolResult> {
    return this.call<McpCallToolResult>('tools/call', { name, arguments: args });
  }

  // ─── 内部 ────────────────────────────────────────────────────────────────
  private async call<T>(method: string, params: unknown): Promise<T> {
    const token = await this.getAccessToken();
    const req: JsonRpcRequest = { jsonrpc: '2.0', id: this.nextId++, method, params };

    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      throw new Error(`MCP HTTP ${res.status}：${await res.text().catch(() => '')}`);
    }

    const ct = res.headers.get('content-type') ?? '';
    let payload: JsonRpcResponse<T>;
    if (ct.includes('text/event-stream')) {
      payload = parseSseLastJson<T>(await res.text(), req.id);
    } else {
      payload = (await res.json()) as JsonRpcResponse<T>;
    }
    if (payload.error) throw new Error(`MCP error ${payload.error.code}：${payload.error.message}`);
    if (payload.result === undefined) throw new Error('MCP 响应缺少 result');
    return payload.result;
  }
}

/** 取 SSE 流中最后一条 data: 行（要求是匹配 id 的 JSON-RPC 响应） */
export function parseSseLastJson<T>(text: string, expectId: number): JsonRpcResponse<T> {
  const lines = text.split('\n');
  const datas: string[] = [];
  let cur = '';
  for (const line of lines) {
    if (line.startsWith('data:')) {
      cur += line.slice(5).trimStart();
    } else if (line === '' && cur) {
      datas.push(cur);
      cur = '';
    }
  }
  if (cur) datas.push(cur);

  for (let i = datas.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(datas[i]) as JsonRpcResponse<T>;
      if (parsed.id === expectId) return parsed;
    } catch {
      /* skip */
    }
  }
  throw new Error('未在 SSE 流中找到匹配的 JSON-RPC 响应');
}
