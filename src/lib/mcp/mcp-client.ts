import type { McpToolDescriptor } from './token-store';
import { proxyAwareFetch } from './proxy';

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
const CALL_TIMEOUT_MS = 30_000;

interface SseSession {
  messageUrl: string;
  abort: AbortController;
}

/**
 * MCP client over the legacy HTTP+SSE transport (MCP 2024-11-05):
 *   1. GET <endpoint> with Accept: text/event-stream → opens a long-lived stream
 *   2. Server's first event is `event: endpoint, data: <relative URL>` — that is the per-session POST URL
 *   3. JSON-RPC requests are POSTed to that URL; responses arrive as `event: message` on the open stream
 *
 * One client instance = one session. Reused for every call until the caller drops it.
 */
export class McpClient {
  private nextId = 1;
  private sessionPromise: Promise<SseSession> | null = null;
  private streamableSessionId: string | null = null;
  private readonly pending = new Map<number, (resp: JsonRpcResponse) => void>();

  constructor(
    private readonly endpoint: string,
    private readonly getAccessToken: () => Promise<string>,
  ) {}

  async initialize(): Promise<McpInitializeResult> {
    const result = await this.call<McpInitializeResult>('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: CLIENT_INFO,
    });
    // 一些 MCP server 要求 initialize 之后再发一个 notifications/initialized
    void this.notify('notifications/initialized', {});
    return result;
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

  /** 关闭 SSE 流，释放资源 */
  close(): void {
    void this.sessionPromise?.then((s) => s.abort.abort()).catch(() => undefined);
    this.sessionPromise = null;
    for (const [, resolve] of this.pending) {
      resolve({ jsonrpc: '2.0', id: -1, error: { code: -1, message: 'client closed' } });
    }
    this.pending.clear();
  }

  // ─── 内部 ────────────────────────────────────────────────────────────────

  private ensureSession(): Promise<SseSession> {
    if (!this.sessionPromise) {
      this.sessionPromise = this.openSession().catch((e: unknown) => {
        this.sessionPromise = null;
        throw e;
      });
    }
    return this.sessionPromise;
  }

  private async openSession(): Promise<SseSession> {
    const token = await this.getAccessToken();
    const abort = new AbortController();
    const res = await proxyAwareFetch(this.endpoint, {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      signal: abort.signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`MCP SSE 连接失败：HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    let messageUrl: string | null = null;
    let resolveEndpoint!: (url: string) => void;
    let rejectEndpoint!: (err: unknown) => void;
    const endpointPromise = new Promise<string>((res2, rej2) => {
      resolveEndpoint = res2;
      rejectEndpoint = rej2;
    });

    void this.pumpStream(reader, (event, data) => {
      if (event === 'endpoint' && messageUrl === null) {
        try {
          messageUrl = new URL(data, this.endpoint).toString();
          resolveEndpoint(messageUrl);
        } catch (e) {
          rejectEndpoint(e);
        }
        return;
      }
      if (event === 'message') {
        try {
          const parsed = JSON.parse(data) as JsonRpcResponse;
          if (typeof parsed.id === 'number') {
            const cb = this.pending.get(parsed.id);
            if (cb) {
              this.pending.delete(parsed.id);
              cb(parsed);
            }
          }
        } catch {
          /* ignore unparseable */
        }
      }
    }).catch((e: unknown) => {
      // 流断开时把所有 pending 失败掉
      for (const [, resolve] of this.pending) {
        resolve({
          jsonrpc: '2.0',
          id: -1,
          error: { code: -1, message: `SSE 流断开：${(e as Error).message}` },
        });
      }
      this.pending.clear();
      this.sessionPromise = null;
    });

    const url = await Promise.race([
      endpointPromise,
      new Promise<string>((_r, rej) =>
        setTimeout(() => rej(new Error('等待 endpoint 事件超时')), 10_000),
      ),
    ]);
    return { messageUrl: url, abort };
  }

  /** 持续读取 SSE 流并按事件回调（事件名默认 'message'） */
  private async pumpStream(
    reader: ReadableStreamDefaultReader<Uint8Array>,
    onEvent: (event: string, data: string) => void,
  ): Promise<void> {
    const decoder = new TextDecoder();
    let buf = '';
    let event = 'message';
    let dataLines: string[] = [];

    const flush = () => {
      if (dataLines.length > 0) {
        onEvent(event, dataLines.join('\n'));
      }
      event = 'message';
      dataLines = [];
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        flush();
        return;
      }
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const rawLine = buf.slice(0, nl).replace(/\r$/, '');
        buf = buf.slice(nl + 1);
        if (rawLine === '') {
          flush();
          continue;
        }
        if (rawLine.startsWith(':')) continue; // SSE comment
        const colon = rawLine.indexOf(':');
        const field = colon === -1 ? rawLine : rawLine.slice(0, colon);
        const valueStr = colon === -1 ? '' : rawLine.slice(colon + 1).replace(/^ /, '');
        if (field === 'event') event = valueStr;
        else if (field === 'data') dataLines.push(valueStr);
        // 忽略 id / retry
      }
    }
  }

  private async call<T>(method: string, params: unknown): Promise<T> {
    const id = this.nextId++;
    const req: JsonRpcRequest = { jsonrpc: '2.0', id, method, params };
    if (new URL(this.endpoint).pathname.endsWith('/mcp')) {
      return this.callStreamable<T>(req);
    }

    const responsePromise = new Promise<JsonRpcResponse<T>>((resolve) => {
      this.pending.set(id, resolve as (r: JsonRpcResponse) => void);
    });

    const session = await this.ensureSession();
    const token = await this.getAccessToken();
    const res = await proxyAwareFetch(session.messageUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(req),
    });
    if (!res.ok && res.status !== 202) {
      this.pending.delete(id);
      throw new Error(`MCP HTTP ${res.status}：${await res.text().catch(() => '')}`);
    }

    const payload = await Promise.race([
      responsePromise,
      new Promise<JsonRpcResponse<T>>((_r, rej) =>
        setTimeout(() => {
          this.pending.delete(id);
          rej(new Error(`MCP 调用超时：${method}`));
        }, CALL_TIMEOUT_MS),
      ),
    ]);

    if (payload.error) throw new Error(`MCP error ${payload.error.code}：${payload.error.message}`);
    if (payload.result === undefined) throw new Error('MCP 响应缺少 result');
    return payload.result;
  }

  private async callStreamable<T>(req: JsonRpcRequest): Promise<T> {
    const token = await this.getAccessToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    };
    if (this.streamableSessionId) headers['Mcp-Session-Id'] = this.streamableSessionId;

    const res = await proxyAwareFetch(this.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(req),
    });
    const sessionId = res.headers.get('mcp-session-id');
    if (sessionId) this.streamableSessionId = sessionId;

    if (!res.ok) {
      throw new Error(`MCP HTTP ${res.status}：${await res.text().catch(() => '')}`);
    }

    const contentType = res.headers.get('content-type') ?? '';
    let payload: JsonRpcResponse<T>;
    if (contentType.includes('text/event-stream')) {
      if (!res.body) throw new Error('MCP streamable 响应缺少 body');
      payload = await this.readSingleSseResponse<T>(res.body, req.id);
    } else {
      payload = (await res.json()) as JsonRpcResponse<T>;
    }

    if (payload.error) throw new Error(`MCP error ${payload.error.code}：${payload.error.message}`);
    if (payload.result === undefined) throw new Error('MCP 响应缺少 result');
    return payload.result;
  }

  private async readSingleSseResponse<T>(
    body: ReadableStream<Uint8Array>,
    id: number,
  ): Promise<JsonRpcResponse<T>> {
    const reader = body.getReader();
    return new Promise<JsonRpcResponse<T>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('MCP streamable 响应超时')), CALL_TIMEOUT_MS);
      void this.pumpStream(reader, (_event, data) => {
        try {
          const parsed = JSON.parse(data) as JsonRpcResponse<T>;
          if (parsed.id === id) {
            clearTimeout(timer);
            resolve(parsed);
            void reader.cancel().catch(() => undefined);
          }
        } catch {
          /* ignore */
        }
      }).catch((e: unknown) => {
        clearTimeout(timer);
        reject(e);
      });
    });
  }

  private async notify(method: string, params: unknown): Promise<void> {
    try {
      if (new URL(this.endpoint).pathname.endsWith('/mcp')) {
        const token = await this.getAccessToken();
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        };
        if (this.streamableSessionId) headers['Mcp-Session-Id'] = this.streamableSessionId;
        await proxyAwareFetch(this.endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({ jsonrpc: '2.0', method, params }),
        });
        return;
      }
      const session = await this.ensureSession();
      const token = await this.getAccessToken();
      await proxyAwareFetch(session.messageUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', method, params }),
      });
    } catch {
      /* notifications 失败不影响主流程 */
    }
  }
}
