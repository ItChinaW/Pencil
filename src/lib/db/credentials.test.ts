import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from './index';
import { deleteCredential, getCredential, listCredentials, upsertCredential } from './credentials';

afterEach(async () => {
  await resetDB();
});

describe('credentials repo', () => {
  it('upserts and reads back', async () => {
    await upsertCredential({ providerId: 'openai', apiKey: 'k1', enabled: true });
    const c = await getCredential('openai');
    expect(c?.apiKey).toBe('k1');
    await upsertCredential({ providerId: 'openai', apiKey: 'k2', enabled: true });
    expect((await getCredential('openai'))?.apiKey).toBe('k2');
  });

  it('lists and deletes', async () => {
    await upsertCredential({ providerId: 'a', apiKey: 'x', enabled: true });
    await upsertCredential({ providerId: 'b', apiKey: 'y', enabled: false });
    const all = await listCredentials();
    expect(all.map((c) => c.providerId).sort()).toEqual(['a', 'b']);
    await deleteCredential('a');
    expect(await getCredential('a')).toBeUndefined();
  });
});
