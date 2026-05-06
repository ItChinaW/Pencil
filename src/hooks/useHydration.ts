'use client';
import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useChatStore } from '@/store/useChatStore';

export function useHydration(): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    void (async () => {
      await useSettingsStore.getState().hydrate();
      await useChatStore.getState().hydrate();
      setDone(true);
    })();
  }, []);
  return done;
}
