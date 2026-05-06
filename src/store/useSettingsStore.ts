import { create } from 'zustand';
import { v4 as uuid } from 'uuid';
import type { Credential, ModelRef } from '@/types';
import type { ProviderPreset } from '@/lib/providers/types';
import {
  deleteCredential,
  getCredential,
  listCredentials,
  upsertCredential,
} from '@/lib/db/credentials';
import { getSetting, setSetting } from '@/lib/db/settings';
import { PRESETS } from '@/lib/providers/presets';
import type { Locale } from '@/i18n/types';
import { detectLocale } from '@/i18n/detect';

interface SettingsState {
  hydrated: boolean;
  providers: Record<string, Credential>;
  customProviders: ProviderPreset[];
  selectedModel: ModelRef | null;
  locale: Locale;
  hydrate: () => Promise<void>;
  setLocale: (l: Locale) => Promise<void>;
  setApiKey: (providerId: string, apiKey: string) => Promise<void>;
  setBaseURL: (providerId: string, baseURL: string) => Promise<void>;
  toggleProvider: (providerId: string, enabled: boolean) => Promise<void>;
  removeProvider: (providerId: string) => Promise<void>;
  selectModel: (ref: ModelRef) => Promise<void>;
  setBuiltinCustomModels: (
    providerId: string,
    models: { id: string; name: string }[],
  ) => Promise<void>;
  setCustomProviderModels: (
    providerId: string,
    models: { id: string; name: string }[],
  ) => Promise<void>;
  addCustomProvider: (input: { name: string; baseURL?: string }) => Promise<string>;
  updateCustomProvider: (
    id: string,
    patch: Partial<Pick<ProviderPreset, 'name' | 'baseURL'>>,
  ) => Promise<void>;
  removeCustomProvider: (id: string) => Promise<void>;
  addCustomModel: (providerId: string, model: { id: string; name: string }) => Promise<void>;
  removeCustomModel: (providerId: string, modelId: string) => Promise<void>;
}

async function persistCustom(list: ProviderPreset[]): Promise<void> {
  await setSetting('customProviders', list);
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  hydrated: false,
  providers: {},
  customProviders: [],
  selectedModel: null,
  locale: 'zh',

  hydrate: async () => {
    if (get().hydrated) return;
    const [creds, selected, custom, savedLocale] = await Promise.all([
      listCredentials(),
      getSetting<ModelRef>('selectedModel'),
      getSetting<ProviderPreset[]>('customProviders'),
      getSetting<Locale>('locale'),
    ]);
    const providers: Record<string, Credential> = {};
    for (const c of creds) providers[c.providerId] = c;
    set({
      providers,
      selectedModel: selected ?? null,
      customProviders: custom ?? [],
      locale: savedLocale ?? detectLocale(),
      hydrated: true,
    });
  },

  setLocale: async (l) => {
    await setSetting('locale', l);
    set({ locale: l });
  },

  setApiKey: async (providerId, apiKey) => {
    const existing = (await getCredential(providerId)) ?? {
      providerId,
      apiKey: '',
      enabled: true,
    };
    const next: Credential = { ...existing, apiKey, enabled: true };
    await upsertCredential(next);
    set((s) => ({ providers: { ...s.providers, [providerId]: next } }));
  },

  setBaseURL: async (providerId, baseURL) => {
    const existing = (await getCredential(providerId)) ?? {
      providerId,
      apiKey: '',
      enabled: true,
    };
    const next: Credential = { ...existing, baseURL };
    await upsertCredential(next);
    set((s) => ({ providers: { ...s.providers, [providerId]: next } }));
  },

  toggleProvider: async (providerId, enabled) => {
    const existing = await getCredential(providerId);
    if (!existing) return;
    const next: Credential = { ...existing, enabled };
    await upsertCredential(next);
    set((s) => ({ providers: { ...s.providers, [providerId]: next } }));
  },

  removeProvider: async (providerId) => {
    await deleteCredential(providerId);
    set((s) => {
      const rest = { ...s.providers };
      delete rest[providerId];
      return { providers: rest };
    });
  },

  selectModel: async (ref) => {
    await setSetting('selectedModel', ref);
    set({ selectedModel: ref });
  },

  setBuiltinCustomModels: async (providerId, models) => {
    const existing = (await getCredential(providerId)) ?? {
      providerId,
      apiKey: '',
      enabled: true,
    };
    const next: Credential = { ...existing, customModels: models };
    await upsertCredential(next);
    set((s) => ({ providers: { ...s.providers, [providerId]: next } }));
  },

  setCustomProviderModels: async (providerId, models) => {
    const next = get().customProviders.map((p) => (p.id === providerId ? { ...p, models } : p));
    await persistCustom(next);
    set({ customProviders: next });
  },

  addCustomProvider: async ({ name, baseURL }) => {
    const id = `custom:${uuid()}`;
    const preset: ProviderPreset = {
      id,
      name,
      adapter: 'openai-compatible',
      baseURL: baseURL ?? '',
      keyURL: '',
      models: [],
    };
    const next = [...get().customProviders, preset];
    await persistCustom(next);
    set({ customProviders: next });
    return id;
  },

  updateCustomProvider: async (id, patch) => {
    const next = get().customProviders.map((p) => (p.id === id ? { ...p, ...patch } : p));
    await persistCustom(next);
    set({ customProviders: next });
  },

  removeCustomProvider: async (id) => {
    const next = get().customProviders.filter((p) => p.id !== id);
    await persistCustom(next);
    await deleteCredential(id);
    set((s) => {
      const rest = { ...s.providers };
      delete rest[id];
      return { customProviders: next, providers: rest };
    });
  },

  addCustomModel: async (providerId, model) => {
    const next = get().customProviders.map((p) =>
      p.id === providerId
        ? { ...p, models: [...p.models.filter((m) => m.id !== model.id), model] }
        : p,
    );
    await persistCustom(next);
    set({ customProviders: next });
  },

  removeCustomModel: async (providerId, modelId) => {
    const next = get().customProviders.map((p) =>
      p.id === providerId ? { ...p, models: p.models.filter((m) => m.id !== modelId) } : p,
    );
    await persistCustom(next);
    set({ customProviders: next });
  },
}));

export function getEffectivePreset(
  providerId: string,
  customProviders: ProviderPreset[],
): ProviderPreset | undefined {
  return (
    PRESETS.find((p) => p.id === providerId) ?? customProviders.find((p) => p.id === providerId)
  );
}
