'use client';
import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useChatStore } from '@/store/useChatStore';
import { useConnectorStore } from '@/store/useConnectorStore';

export function useHydration(): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    void (async () => {
      await useSettingsStore.getState().hydrate();
      await useChatStore.getState().hydrate();
      await useConnectorStore.getState().hydrate();
      setDone(true);
    })();
  }, []);
  return done;
}
