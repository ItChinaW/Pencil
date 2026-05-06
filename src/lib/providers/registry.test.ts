import { describe, it, expect } from 'vitest';
import { getAdapter } from './registry';

describe('getAdapter', () => {
  it('returns openai-compatible adapter', () => {
    const a = getAdapter('openai-compatible');
    expect(a.id).toBe('openai-compatible');
  });

  it('throws for unimplemented adapter', () => {
    expect(() => getAdapter('anthropic')).toThrow();
  });
});
