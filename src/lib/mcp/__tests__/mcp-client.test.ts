import { describe, it, expect, vi } from 'vitest';
import { McpClient } from '../mcp-client';

const tokenFn = async () => 'TOK';

/** 构造可主动推送 chunk 的 ReadableStream，模拟 SSE 流 */
function makeSseStream() {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    stream,
    push: (text: string) => controller.enqueue(encoder.encode(text)),
    end: () => controller.close(),
  };
}

interface FetchCall {
  url: string;
  init?: RequestInit;
}

/**
 * 桩 fetch：第一次 GET 返回 SSE 流（异步推 endpoint 事件），
 * 后续 POST 返回 202，由 onPost 回调驱动 SSE 流推 message。
 */
function setupSseFetch(opts: {
  endpointUrl?: string;
  onPost: (
    body: { id: number; method: string; params: unknown },
    push: (text: string) => void,
  ) => void;
}) {
  const calls: FetchCall[] = [];
  const sse = makeSseStream();
  const endpointUrl = opts.endpointUrl ?? '/sse/message?sid=abc';

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'GET') {
        queueMicrotask(() => sse.push(`event: endpoint\ndata: ${endpointUrl}\n\n`));
        return new Response(sse.stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      const body = JSON.parse(init!.body as string) as {
        id: number;
        method: string;
        params: unknown;
      };
      queueMicrotask(() => opts.onPost(body, sse.push));
      return new Response('', { status: 202 });
    }),
  );

  return { calls, sse };
}

describe('mcp/mcp-client SSE transport', () => {
  it('opens SSE stream, parses endpoint event, and POSTs to message URL', async () => {
    const { calls } = setupSseFetch({
      endpointUrl: 'https://srv/sse/message?sid=ABC',
      onPost: (body, push) => {
        if (body.method === 'initialize') {
          push(
            `event: message\ndata: ${JSON.stringify({
              jsonrpc: '2.0',
              id: body.id,
              result: {
                protocolVersion: '2024-11-05',
                capabilities: {},
                serverInfo: { name: 'srv' },
              },
            })}\n\n`,
          );
        }
      },
    });

    const c = new McpClient('https://srv/sse', tokenFn);
    const r = await c.initialize();
    c.close();

    expect(r.serverInfo.name).toBe('srv');
    expect(calls[0].url).toBe('https://srv/sse');
    expect((calls[0].init?.method ?? 'GET').toUpperCase()).toBe('GET');
    expect(calls[1].url).toBe('https://srv/sse/message?sid=ABC');
    expect(calls[1].init?.method).toBe('POST');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer TOK');
    vi.unstubAllGlobals();
  });

  it('listTools maps tool descriptors and shares one SSE session', async () => {
    const { calls } = setupSseFetch({
      onPost: (body, push) => {
        if (body.method === 'initialize') {
          push(
            `event: message\ndata: ${JSON.stringify({
              jsonrpc: '2.0',
              id: body.id,
              result: { protocolVersion: 'x', capabilities: {}, serverInfo: { name: 's' } },
            })}\n\n`,
          );
        } else if (body.method === 'tools/list') {
          push(
            `event: message\ndata: ${JSON.stringify({
              jsonrpc: '2.0',
              id: body.id,
              result: {
                tools: [{ name: 't1', description: 'd', inputSchema: { type: 'object' } }],
              },
            })}\n\n`,
          );
        }
      },
    });

    const c = new McpClient('https://srv/sse', tokenFn);
    await c.initialize();
    const tools = await c.listTools();
    c.close();

    expect(tools).toEqual([{ name: 't1', description: 'd', inputSchema: { type: 'object' } }]);
    const gets = calls.filter((c) => (c.init?.method ?? 'GET').toUpperCase() === 'GET');
    expect(gets).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('callTool passes name + arguments and returns content', async () => {
    let captured: unknown;
    setupSseFetch({
      onPost: (body, push) => {
        if (body.method === 'initialize') {
          push(
            `event: message\ndata: ${JSON.stringify({
              jsonrpc: '2.0',
              id: body.id,
              result: { protocolVersion: 'x', capabilities: {}, serverInfo: { name: 's' } },
            })}\n\n`,
          );
        } else if (body.method === 'tools/call') {
          captured = body.params;
          push(
            `event: message\ndata: ${JSON.stringify({
              jsonrpc: '2.0',
              id: body.id,
              result: { content: 'OK' },
            })}\n\n`,
          );
        }
      },
    });

    const c = new McpClient('https://srv/sse', tokenFn);
    await c.initialize();
    const r = await c.callTool('foo', { a: 1 });
    c.close();

    expect(captured).toEqual({ name: 'foo', arguments: { a: 1 } });
    expect(r.content).toBe('OK');
    vi.unstubAllGlobals();
  });

  it('throws on jsonrpc error response', async () => {
    setupSseFetch({
      onPost: (body, push) => {
        push(
          `event: message\ndata: ${JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            error: { code: -32000, message: 'nope' },
          })}\n\n`,
        );
      },
    });

    const c = new McpClient('https://srv/sse', tokenFn);
    await expect(c.initialize()).rejects.toThrow(/nope/);
    c.close();
    vi.unstubAllGlobals();
  });

  it('resolves endpoint URL relative to server URL', async () => {
    const { calls } = setupSseFetch({
      endpointUrl: '/relative/path?x=1',
      onPost: (body, push) => {
        push(
          `event: message\ndata: ${JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: { protocolVersion: 'x', capabilities: {}, serverInfo: { name: 's' } },
          })}\n\n`,
        );
      },
    });

    const c = new McpClient('https://srv/sse', tokenFn);
    await c.initialize();
    c.close();

    expect(calls[1].url).toBe('https://srv/relative/path?x=1');
    vi.unstubAllGlobals();
  });
});
