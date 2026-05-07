import { describe, it, expect, beforeEach, vi } from 'vitest';

const mem = new Map<string, unknown>();
vi.mock('@/lib/db/settings', () => ({
  getSetting: async (k: string) => mem.get(k),
  setSetting: async (k: string, v: unknown) => {
    mem.set(k, v);
  },
}));

vi.mock('../oauth-client', () => ({
  discoverMetadata: vi.fn(async () => ({
    authorization_endpoint: 'https://x/auth',
    token_endpoint: 'https://x/token',
  })),
  refreshAccessToken: vi.fn(async () => ({
    accessToken: 'NEW',
    refreshToken: 'RT2',
    expiresAt: Date.now() + 3600_000,
  })),
}));

import {
  loadAllTokens,
  saveToken,
  patchToken,
  deleteToken,
  getToken,
  type McpServerToken,
} from '../token-store';
import { ensureFreshToken } from '../token-store';
import * as oauth from '../oauth-client';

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

describe('mcp/token-store ensureFreshToken', () => {
  beforeEach(() => {
    mem.clear();
    vi.clearAllMocks();
  });

  it('returns existing token when not expiring', async () => {
    await saveToken({ ...sample, expiresAt: Date.now() + 3600_000, accessToken: 'OLD' });
    expect(await ensureFreshToken('s1')).toBe('OLD');
    expect(oauth.refreshAccessToken).not.toHaveBeenCalled();
  });

  it('returns existing token when expiresAt=0 (no expiry)', async () => {
    await saveToken({ ...sample, expiresAt: 0, accessToken: 'PERMA' });
    expect(await ensureFreshToken('s1')).toBe('PERMA');
  });

  it('refreshes when within leeway', async () => {
    await saveToken({
      ...sample,
      expiresAt: Date.now() + 30_000,
      refreshToken: 'RT',
      accessToken: 'OLD',
    });
    expect(await ensureFreshToken('s1')).toBe('NEW');
    const stored = await getToken('s1');
    expect(stored?.accessToken).toBe('NEW');
    expect(stored?.refreshToken).toBe('RT2');
  });

  it('throws when expired and no refresh token', async () => {
    await saveToken({ ...sample, expiresAt: Date.now() - 1, refreshToken: undefined });
    await expect(ensureFreshToken('s1')).rejects.toThrow(/重新连接/);
  });

  it('throws when server unknown', async () => {
    await expect(ensureFreshToken('nope')).rejects.toThrow(/未连接/);
  });
});
