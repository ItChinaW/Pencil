// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import { generateTitle, _resetInflight } from './generate';
import { resetDB } from '@/lib/db';
import { useSettingsStore } from '@/store/useSettingsStore';
import { appendMessage } from '@/lib/db/messages';
import { createConversation } from '@/lib/db/conversations';

const fixture = fs.readFileSync(
  path.join(__dirname, '../../../tests/fixtures/openai-compatible/simple.txt'),
  'utf-8',
);

const server = setupServer();
beforeEach(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(async () => {
  server.resetHandlers();
  server.close();
  _resetInflight();
  useSettingsStore.setState({
    providers: {},
    customProviders: [],
    selectedModel: null,
    locale: 'zh',
    hydrated: false,
  });
  await resetDB();
});

async function setup() {
  await useSettingsStore.getState().hydrate();
  const id = await useSettingsStore.getState().addCustomProvider({
    name: 'test',
    baseURL: 'https://api.example.com/v1',
  });
  await useSettingsStore.getState().setApiKey(id, 'sk-x');
  await useSettingsStore.getState().addCustomModel(id, { id: 'm', name: 'M' });
  const conv = await createConversation({
    title: '新会话',
    modelRef: { providerId: id, modelId: 'm' },
  });
  await appendMessage({
    conversationId: conv.id,
    role: 'user',
    content: '解释什么是闭包',
    status: 'complete',
  });
  return conv.id;
}

describe('generateTitle', () => {
  it('returns trimmed title from adapter response', async () => {
    server.use(
      http.post(
        'https://api.example.com/v1/chat/completions',
        () =>
          new HttpResponse(fixture, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          }),
      ),
    );
    const convId = await setup();
    const title = await generateTitle(convId);
    expect(title).toBe('Hello world');
  });

  it('rejects when called twice for the same conversation', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', async () => {
        await new Promise((r) => setTimeout(r, 30));
        return new HttpResponse(fixture, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );
    const convId = await setup();
    const p1 = generateTitle(convId);
    const p2 = generateTitle(convId);
    await expect(p2).rejects.toThrow(/正在生成/);
    await p1;
  });
});
