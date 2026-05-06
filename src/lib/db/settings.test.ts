import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from './index';
import { getSetting, setSetting } from './settings';

afterEach(async () => {
  await resetDB();
});

describe('settings KV', () => {
  it('returns undefined for missing key', async () => {
    expect(await getSetting('theme')).toBeUndefined();
  });

  it('round-trips a value', async () => {
    await setSetting('selectedModel', { providerId: 'openai', modelId: 'gpt-4o' });
    expect(await getSetting('selectedModel')).toEqual({
      providerId: 'openai',
      modelId: 'gpt-4o',
    });
  });
});
