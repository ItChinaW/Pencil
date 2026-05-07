import { describe, it, expect, beforeEach, vi } from 'vitest';

const mem = new Map<string, unknown>();
vi.mock('@/lib/db/settings', () => ({
  getSetting: async (k: string) => mem.get(k),
  setSetting: async (k: string, v: unknown) => {
    mem.set(k, v);
  },
}));

import {
  loadAllTokens,
  saveToken,
  patchToken,
  deleteToken,
  getToken,
  type McpServerToken,
} from '../token-store';

const sample: McpServerToken = {
  serverId: 's1',
  endpoint: 'https://x/sse',
  clientId: 'cid',
  accessToken: 'at',
  expiresAt: 0,
  connectedAt: 1,
};

describe('mcp/token-store', () => {
  beforeEach(() => mem.clear());

  it('saves and reads back', async () => {
    await saveToken(sample);
    expect(await getToken('s1')).toEqual(sample);
  });

  it('patches existing token', async () => {
    await saveToken(sample);
    const next = await patchToken('s1', { accessToken: 'new' });
    expect(next?.accessToken).toBe('new');
    expect((await getToken('s1'))?.accessToken).toBe('new');
  });

  it('patch on missing returns undefined', async () => {
    expect(await patchToken('s1', { accessToken: 'x' })).toBeUndefined();
  });

  it('deletes token', async () => {
    await saveToken(sample);
    await deleteToken('s1');
    expect(await getToken('s1')).toBeUndefined();
  });

  it('loadAllTokens returns {} when empty', async () => {
    expect(await loadAllTokens()).toEqual({});
  });
});
