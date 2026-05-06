import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMediaQuery } from './useMediaQuery';

interface FakeMQL {
  matches: boolean;
  media: string;
  listeners: Set<(e: MediaQueryListEvent) => void>;
  addEventListener(type: 'change', cb: (e: MediaQueryListEvent) => void): void;
  removeEventListener(type: 'change', cb: (e: MediaQueryListEvent) => void): void;
  dispatchEvent(e: MediaQueryListEvent): boolean;
}

function makeMQL(initial: boolean, media: string): FakeMQL {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  return {
    matches: initial,
    media,
    listeners,
    addEventListener: (_t, cb) => listeners.add(cb),
    removeEventListener: (_t, cb) => listeners.delete(cb),
    dispatchEvent: (e) => {
      listeners.forEach((cb) => cb(e));
      return true;
    },
  };
}

describe('useMediaQuery', () => {
  let mql: FakeMQL;
  beforeEach(() => {
    mql = makeMQL(false, '(max-width: 768px)');
    window.matchMedia = ((q: string) => {
      mql.media = q;
      return mql;
    }) as unknown as typeof window.matchMedia;
  });

  it('returns initial match', () => {
    mql.matches = true;
    const { result } = renderHook(() => useMediaQuery('(max-width: 768px)'));
    expect(result.current).toBe(true);
  });

  it('updates on change event', () => {
    const { result } = renderHook(() => useMediaQuery('(max-width: 768px)'));
    expect(result.current).toBe(false);
    act(() => {
      mql.matches = true;
      mql.dispatchEvent({ matches: true, media: mql.media } as MediaQueryListEvent);
    });
    expect(result.current).toBe(true);
  });
});
