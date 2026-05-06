// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import fs from 'node:fs';
import path from 'node:path';
import { geminiAdapter } from './gemini';
import type { ChatChunk } from './types';

const fixturePath = (n: string) => path.join(__dirname, '../../../tests/fixtures/gemini', n);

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

const BASE = 'https://generativelanguage.googleapis.com';

describe('geminiAdapter', () => {
  it('streams text deltas and emits done with usage', async () => {
    const body = fs.readFileSync(fixturePath('simple.txt'), 'utf-8');
    server.use(
      http.post(`${BASE}/v1beta/models/gemini-2.5-flash:streamGenerateContent`, () => sse(body)),
    );
    const chunks = await collect(
      geminiAdapter.chat({
        apiKey: 'k',
        baseURL: BASE,
        model: 'gemini-2.5-flash',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    const deltas = chunks
      .filter((c): c is Extract<ChatChunk, { type: 'text' }> => c.type === 'text')
      .map((c) => c.delta);
    expect(deltas).toEqual(['Hello', ' world']);
    const last = chunks[chunks.length - 1];
    expect(last.type).toBe('done');
    if (last.type === 'done') {
      expect(last.usage).toEqual({ promptTokens: 5, completionTokens: 2 });
    }
  });

  it('passes apiKey via querystring and maps assistant→model role', async () => {
    let capturedURL = '';
    let capturedBody: { contents?: Array<{ role: string }> } = {};
    server.use(
      http.post(
        `${BASE}/v1beta/models/gemini-2.5-flash:streamGenerateContent`,
        async ({ request }) => {
          capturedURL = request.url;
          capturedBody = (await request.json()) as typeof capturedBody;
          return sse(fs.readFileSync(fixturePath('simple.txt'), 'utf-8'));
        },
      ),
    );
    await collect(
      geminiAdapter.chat({
        apiKey: 'sk-test',
        baseURL: BASE,
        model: 'gemini-2.5-flash',
        messages: [
          { role: 'user', content: 'q1' },
          { role: 'assistant', content: 'a1' },
          { role: 'user', content: 'q2' },
        ],
      }),
    );
    expect(capturedURL).toContain('key=sk-test');
    expect(capturedURL).toContain('alt=sse');
    expect(capturedBody.contents?.map((c) => c.role)).toEqual(['user', 'model', 'user']);
  });

  it('returns auth error on 403', async () => {
    server.use(
      http.post(`${BASE}/v1beta/models/gemini-2.5-flash:streamGenerateContent`, () =>
        HttpResponse.json({ error: { message: 'denied' } }, { status: 403 }),
      ),
    );
    const chunks = await collect(
      geminiAdapter.chat({
        apiKey: 'k',
        baseURL: BASE,
        model: 'gemini-2.5-flash',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'auth' });
  });
});
