// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import fs from 'node:fs';
import path from 'node:path';
import { openaiCompatibleAdapter } from './openai-compatible';
import type { ChatChunk } from './types';

const fixturePath = (name: string) =>
  path.join(__dirname, '../../../tests/fixtures/openai-compatible', name);

const server = setupServer();
beforeEach(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  server.close();
});

async function collect(it: AsyncIterable<ChatChunk>): Promise<ChatChunk[]> {
  const out: ChatChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

function sseResponse(body: string) {
  return new HttpResponse(body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('openaiCompatibleAdapter', () => {
  it('streams text deltas and a final done chunk', async () => {
    const body = fs.readFileSync(fixturePath('simple.txt'), 'utf-8');
    server.use(http.post('https://api.example.com/v1/chat/completions', () => sseResponse(body)));

    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'sk-test',
        baseURL: 'https://api.example.com/v1',
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );

    const textDeltas = chunks
      .filter((c): c is Extract<ChatChunk, { type: 'text' }> => c.type === 'text')
      .map((c) => c.delta);
    expect(textDeltas).toEqual(['Hello', ' world']);
    const last = chunks[chunks.length - 1];
    expect(last.type).toBe('done');
    if (last.type === 'done') {
      expect(last.usage).toEqual({ promptTokens: 4, completionTokens: 2 });
    }
  });

  it('does not expose reasoning_content as visible text', async () => {
    const body = [
      'data: {"choices":[{"delta":{"reasoning_content":"正在读取"},"finish_reason":null}]}',
      '',
      'data: {"choices":[{"delta":{"reasoning_content":"仓库"},"finish_reason":null}]}',
      '',
      'data: [DONE]',
      '',
    ].join('\n');
    server.use(http.post('https://api.example.com/v1/chat/completions', () => sseResponse(body)));

    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'sk-test',
        baseURL: 'https://api.example.com/v1',
        model: 'mimo-v2.5-pro',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );

    const textDeltas = chunks
      .filter((c): c is Extract<ChatChunk, { type: 'text' }> => c.type === 'text')
      .map((c) => c.delta);
    expect(textDeltas).toEqual([]);
  });

  it('emits auth error on 401', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', () =>
        HttpResponse.json({ error: { message: 'invalid key' } }, { status: 401 }),
      ),
    );
    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'bad',
        baseURL: 'https://api.example.com/v1',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'auth' });
  });

  it('emits rate_limit on 429', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', () =>
        HttpResponse.json({ error: { message: 'too many' } }, { status: 429 }),
      ),
    );
    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'k',
        baseURL: 'https://api.example.com/v1',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'rate_limit' });
  });

  it('emits network error when fetch throws', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', () => HttpResponse.error()),
    );
    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'k',
        baseURL: 'https://api.example.com/v1',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'network' });
  });

  it('respects AbortSignal', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', async () => {
        await new Promise((r) => setTimeout(r, 1000));
        return sseResponse('data: [DONE]\n\n');
      }),
    );
    const ac = new AbortController();
    const promise = collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'k',
        baseURL: 'https://api.example.com/v1',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
        signal: ac.signal,
      }),
    );
    ac.abort();
    const chunks = await promise;
    expect(chunks.length).toBeGreaterThan(0);
    const last = chunks[chunks.length - 1];
    expect(last.type === 'error' || last.type === 'done').toBe(true);
  });
});
