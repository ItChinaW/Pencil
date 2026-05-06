import { describe, it, expect } from 'vitest';
import { getAdapter } from './registry';

describe('getAdapter', () => {
  it.each(['openai-compatible', 'anthropic', 'gemini'] as const)('returns %s adapter', (id) => {
    expect(getAdapter(id).id).toBe(id);
  });
});
