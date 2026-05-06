import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from './index';
import {
  createConversation,
  deleteConversation,
  listConversations,
  renameConversation,
} from './conversations';

afterEach(async () => {
  await resetDB();
});

describe('conversations repo', () => {
  it('creates and lists conversation ordered by updatedAt desc', async () => {
    const a = await createConversation({
      title: 'A',
      modelRef: { providerId: 'openai', modelId: 'gpt-4o' },
    });
    await new Promise((r) => setTimeout(r, 5));
    const b = await createConversation({
      title: 'B',
      modelRef: { providerId: 'openai', modelId: 'gpt-4o' },
    });
    const list = await listConversations();
    expect(list.map((c) => c.id)).toEqual([b.id, a.id]);
  });

  it('renames a conversation and bumps updatedAt', async () => {
    const c = await createConversation({
      title: 'old',
      modelRef: { providerId: 'openai', modelId: 'gpt-4o' },
    });
    const original = c.updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    await renameConversation(c.id, 'new');
    const list = await listConversations();
    expect(list[0].title).toBe('new');
    expect(list[0].updatedAt).toBeGreaterThan(original);
  });

  it('deletes a conversation', async () => {
    const c = await createConversation({
      title: 'x',
      modelRef: { providerId: 'openai', modelId: 'gpt-4o' },
    });
    await deleteConversation(c.id);
    const list = await listConversations();
    expect(list).toEqual([]);
  });
});
