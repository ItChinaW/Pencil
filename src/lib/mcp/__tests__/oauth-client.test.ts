// src/lib/mcp/__tests__/oauth-client.test.ts
import { describe, it, expect } from 'vitest';
import { generateVerifier, generateChallenge, encodeState, decodeState } from '../oauth-client';

describe('mcp/oauth-client PKCE', () => {
  it('verifier is base64url and >= 43 chars', () => {
    const v = generateVerifier();
    expect(v).toMatch(/^[A-Za-z0-9_-]{43,}$/);
  });

  // RFC 7636 Appendix B test vector:
  // verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
  // challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
  it('challenge matches RFC 7636 vector', async () => {
    const c = await generateChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
    expect(c).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('encode/decode state round-trips', () => {
    const p = { serverId: 'cloudflare-workers-bindings', nonce: 'abc123' };
    expect(decodeState(encodeState(p))).toEqual(p);
  });
});
