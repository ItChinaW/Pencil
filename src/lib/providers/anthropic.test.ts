// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import fs from 'node:fs';
import path from 'node:path';
import { anthropicAdapter } from './anthropic';
import type { ChatChunk } from './types';

const fixturePath = (n: string) => path.join(__dirname, '../../../tests/fixtures/anthropic', n);

const server = setupServer();
beforeEach(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  server.close();
});

const sse = (body: string) =>
  new HttpResponse(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

async function collect(it: AsyncIterable<ChatChunk>) {
  const out: ChatChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

describe('anthropicAdapter', () => {
  it('streams text deltas and emits done with usage', async () => {
    const body = fs.readFileSync(fixturePath('simple.txt'), 'utf-8');
    server.use(http.post('https://api.anthropic.com/v1/messages', () => sse(body)));
    const chunks = await collect(
      anthropicAdapter.chat({
        apiKey: 'sk-ant',
        baseURL: 'https://api.anthropic.com',
        model: 'claude-haiku-4-5-20251001',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    const deltas = chunks
      .filter((c): c is Extract<ChatChunk, { type: 'text' }> => c.type === 'text')
      .map((c) => c.delta);
    expect(deltas).toEqual(['Hello', ' world']);
    expect(chunks[chunks.length - 1].type).toBe('done');
  });

  it('returns auth error on 401', async () => {
    server.use(
      http.post('https://api.anthropic.com/v1/messages', () =>
        HttpResponse.json({ error: { message: 'invalid' } }, { status: 401 }),
      ),
    );
    const chunks = await collect(
      anthropicAdapter.chat({
        apiKey: 'bad',
        baseURL: 'https://api.anthropic.com',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'auth' });
  });

  it('separates system message into top-level system field', async () => {
    let captured: { system?: string; messages?: Array<{ role: string }> } = {};
    server.use(
      http.post('https://api.anthropic.com/v1/messages', async ({ request }) => {
        captured = (await request.json()) as typeof captured;
        return sse(fs.readFileSync(fixturePath('simple.txt'), 'utf-8'));
      }),
    );
    await collect(
      anthropicAdapter.chat({
        apiKey: 'k',
        baseURL: 'https://api.anthropic.com',
        model: 'm',
        messages: [
          { role: 'system', content: 'you are helpful' },
          { role: 'user', content: 'hi' },
        ],
      }),
    );
    expect(captured.system).toBe('you are helpful');
    expect(captured.messages?.map((m) => m.role)).toEqual(['user']);
  });
});
