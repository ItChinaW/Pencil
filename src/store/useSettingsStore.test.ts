import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from '@/lib/db';
import { useSettingsStore } from './useSettingsStore';

afterEach(async () => {
  await resetDB();
  useSettingsStore.setState({ providers: {}, selectedModel: null, hydrated: false });
});

describe('useSettingsStore', () => {
  it('hydrates from empty db', async () => {
    await useSettingsStore.getState().hydrate();
    const s = useSettingsStore.getState();
    expect(s.hydrated).toBe(true);
    expect(s.providers).toEqual({});
    expect(s.selectedModel).toBeNull();
  });

  it('setApiKey persists and updates state', async () => {
    await useSettingsStore.getState().hydrate();
    await useSettingsStore.getState().setApiKey('openai', 'sk-x');
    expect(useSettingsStore.getState().providers.openai).toMatchObject({
      providerId: 'openai',
      apiKey: 'sk-x',
      enabled: true,
    });
    useSettingsStore.setState({ providers: {}, hydrated: false });
    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().providers.openai?.apiKey).toBe('sk-x');
  });

  it('selectModel persists', async () => {
    await useSettingsStore.getState().hydrate();
    await useSettingsStore.getState().selectModel({ providerId: 'openai', modelId: 'gpt-4o' });
    useSettingsStore.setState({ selectedModel: null, hydrated: false });
    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().selectedModel).toEqual({
      providerId: 'openai',
      modelId: 'gpt-4o',
    });
  });
});
