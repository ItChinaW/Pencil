import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resetDB } from '@/lib/db';
import { useChatStore } from './useChatStore';
import { useSettingsStore } from './useSettingsStore';
import * as registry from '@/lib/providers/registry';
import type { ChatChunk, ProviderAdapter } from '@/lib/providers/types';

function makeAdapter(chunks: ChatChunk[], opts: { delay?: number } = {}): ProviderAdapter {
  return {
    id: 'openai-compatible',
    async *chat({ signal }) {
      for (const c of chunks) {
        if (opts.delay) await new Promise((r) => setTimeout(r, opts.delay));
        if (signal?.aborted) {
          yield { type: 'done' };
          return;
        }
        yield c;
      }
    },
  };
}

beforeEach(async () => {
  await useSettingsStore.getState().hydrate();
  await useSettingsStore.getState().setApiKey('openai', 'sk-test');
  await useSettingsStore.getState().selectModel({ providerId: 'openai', modelId: 'gpt-4o' });
});

afterEach(async () => {
  await resetDB();
  useSettingsStore.setState({ providers: {}, selectedModel: null, hydrated: false });
  useChatStore.setState({
    conversations: [],
    activeConversationId: null,
    messagesByConv: {},
    streamingMessageId: null,
    abortController: null,
  });
  vi.restoreAllMocks();
});

describe('useChatStore.sendMessage', () => {
  it('streams text and finishes complete', async () => {
    vi.spyOn(registry, 'getAdapter').mockReturnValue(
      makeAdapter([
        { type: 'text', delta: 'Hel' },
        { type: 'text', delta: 'lo' },
        { type: 'done' },
      ]),
    );
    await useChatStore.getState().sendMessage('hi');
    const convId = useChatStore.getState().activeConversationId!;
    const msgs = useChatStore.getState().messagesByConv[convId];
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({ role: 'user', content: 'hi', status: 'complete' });
    expect(msgs[1]).toMatchObject({ role: 'assistant', content: 'Hello', status: 'complete' });
  });

  it('marks assistant message as error on error chunk', async () => {
    vi.spyOn(registry, 'getAdapter').mockReturnValue(
      makeAdapter([{ type: 'error', code: 'auth', message: 'bad key' }]),
    );
    await useChatStore.getState().sendMessage('hi');
    const convId = useChatStore.getState().activeConversationId!;
    const msgs = useChatStore.getState().messagesByConv[convId];
    expect(msgs[1]).toMatchObject({
      role: 'assistant',
      status: 'error',
      errorMessage: 'bad key',
    });
  });

  it('stopGeneration aborts and preserves partial content', async () => {
    vi.spyOn(registry, 'getAdapter').mockReturnValue(
      makeAdapter(
        [
          { type: 'text', delta: 'A' },
          { type: 'text', delta: 'B' },
          { type: 'text', delta: 'C' },
          { type: 'done' },
        ],
        { delay: 30 },
      ),
    );
    const promise = useChatStore.getState().sendMessage('hi');
    await new Promise((r) => setTimeout(r, 40));
    useChatStore.getState().stopGeneration();
    await promise;
    const convId = useChatStore.getState().activeConversationId!;
    const msgs = useChatStore.getState().messagesByConv[convId];
    expect(msgs[1].status).toBe('complete');
    expect(msgs[1].content.length).toBeLessThan(3);
  });

  it('retryMessage re-runs and replaces error', async () => {
    const spy = vi.spyOn(registry, 'getAdapter');
    spy.mockReturnValueOnce(makeAdapter([{ type: 'error', code: 'network', message: 'down' }]));
    await useChatStore.getState().sendMessage('hi');
    const convId = useChatStore.getState().activeConversationId!;
    const errMsgId = useChatStore.getState().messagesByConv[convId][1].id;

    spy.mockReturnValueOnce(makeAdapter([{ type: 'text', delta: 'ok' }, { type: 'done' }]));
    await useChatStore.getState().retryMessage(errMsgId);
    const after = useChatStore.getState().messagesByConv[convId];
    expect(after[after.length - 1]).toMatchObject({ status: 'complete', content: 'ok' });
  });
});
