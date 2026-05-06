import { create } from 'zustand';
import type { Credential, ModelRef } from '@/types';
import {
  deleteCredential,
  getCredential,
  listCredentials,
  upsertCredential,
} from '@/lib/db/credentials';
import { getSetting, setSetting } from '@/lib/db/settings';

interface SettingsState {
  hydrated: boolean;
  providers: Record<string, Credential>;
  selectedModel: ModelRef | null;
  hydrate: () => Promise<void>;
  setApiKey: (providerId: string, apiKey: string) => Promise<void>;
  setBaseURL: (providerId: string, baseURL: string) => Promise<void>;
  toggleProvider: (providerId: string, enabled: boolean) => Promise<void>;
  removeProvider: (providerId: string) => Promise<void>;
  selectModel: (ref: ModelRef) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  hydrated: false,
  providers: {},
  selectedModel: null,

  hydrate: async () => {
    if (get().hydrated) return;
    const [creds, selected] = await Promise.all([
      listCredentials(),
      getSetting<ModelRef>('selectedModel'),
    ]);
    const providers: Record<string, Credential> = {};
    for (const c of creds) providers[c.providerId] = c;
    set({ providers, selectedModel: selected ?? null, hydrated: true });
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
}));
