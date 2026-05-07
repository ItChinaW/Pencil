import { describe, it, expect, vi } from 'vitest';
import { McpClient, parseSseLastJson } from '../mcp-client';

const tokenFn = async () => 'TOK';

describe('mcp/mcp-client', () => {
  it('initialize sends jsonrpc 2.0 with bearer auth', async () => {
    let captured: { url: string; init: RequestInit } | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        captured = { url, init };
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: {
              protocolVersion: '2024-11-05',
              capabilities: {},
              serverInfo: { name: 'srv' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const c = new McpClient('https://x/sse', tokenFn);
    const r = await c.initialize();

    expect(r.serverInfo.name).toBe('srv');
    const body = JSON.parse(captured!.init.body as string) as Record<string, unknown>;
    expect(body.jsonrpc).toBe('2.0');
    expect(body.method).toBe('initialize');
    expect((captured!.init.headers as Record<string, string>)['Authorization']).toBe('Bearer TOK');
    vi.unstubAllGlobals();
  });

  it('listTools returns mapped descriptors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              result: {
                tools: [{ name: 't1', description: 'd', inputSchema: { type: 'object' } }],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );

    const c = new McpClient('https://x', tokenFn);
    const tools = await c.listTools();
    expect(tools).toEqual([{ name: 't1', description: 'd', inputSchema: { type: 'object' } }]);
    vi.unstubAllGlobals();
  });

  it('callTool passes name + arguments', async () => {
    let body: unknown;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init: RequestInit) => {
        body = JSON.parse(init.body as string);
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: { content: 'OK' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );
    const c = new McpClient('https://x', tokenFn);
    await c.callTool('foo', { a: 1 });
    expect((body as { params: { name: string; arguments: unknown } }).params).toEqual({
      name: 'foo',
      arguments: { a: 1 },
    });
    vi.unstubAllGlobals();
  });

  it('throws on jsonrpc error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              error: { code: -32000, message: 'nope' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );
    const c = new McpClient('https://x', tokenFn);
    await expect(c.initialize()).rejects.toThrow(/nope/);
    vi.unstubAllGlobals();
  });

  it('parseSseLastJson picks last matching id', () => {
    const sse =
      `event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"a":1}}\n\n` +
      `data: {"jsonrpc":"2.0","id":2,"result":{"b":2}}\n\n`;
    expect(parseSseLastJson(sse, 2)).toEqual({ jsonrpc: '2.0', id: 2, result: { b: 2 } });
    expect(parseSseLastJson(sse, 1)).toEqual({ jsonrpc: '2.0', id: 1, result: { a: 1 } });
  });

  it('parses SSE response from server', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(`data: {"jsonrpc":"2.0","id":1,"result":{"tools":[]}}\n\n`, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          }),
      ),
    );
    const c = new McpClient('https://x', tokenFn);
    expect(await c.listTools()).toEqual([]);
    vi.unstubAllGlobals();
  });
});
