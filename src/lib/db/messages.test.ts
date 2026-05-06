import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from './index';
import { appendMessage, deleteMessage, listMessages, updateMessage } from './messages';

afterEach(async () => {
  await resetDB();
});

describe('messages repo', () => {
  const conv = 'conv-1';

  it('appends and lists messages by createdAt asc', async () => {
    const a = await appendMessage({
      conversationId: conv,
      role: 'user',
      content: 'hi',
      status: 'complete',
    });
    await new Promise((r) => setTimeout(r, 5));
    const b = await appendMessage({
      conversationId: conv,
      role: 'assistant',
      content: 'hello',
      status: 'complete',
    });
    const list = await listMessages(conv);
    expect(list.map((m) => m.id)).toEqual([a.id, b.id]);
  });

  it('updates a message', async () => {
    const m = await appendMessage({
      conversationId: conv,
      role: 'assistant',
      content: '',
      status: 'streaming',
    });
    await updateMessage(m.id, { content: 'final', status: 'complete' });
    const list = await listMessages(conv);
    expect(list[0].content).toBe('final');
    expect(list[0].status).toBe('complete');
  });

  it('deletes a message', async () => {
    const m = await appendMessage({
      conversationId: conv,
      role: 'user',
      content: 'x',
      status: 'complete',
    });
    await deleteMessage(m.id);
    const list = await listMessages(conv);
    expect(list).toEqual([]);
  });

  it('isolates messages by conversation', async () => {
    await appendMessage({
      conversationId: 'c1',
      role: 'user',
      content: 'a',
      status: 'complete',
    });
    await appendMessage({
      conversationId: 'c2',
      role: 'user',
      content: 'b',
      status: 'complete',
    });
    const c1 = await listMessages('c1');
    expect(c1).toHaveLength(1);
    expect(c1[0].content).toBe('a');
  });
});
