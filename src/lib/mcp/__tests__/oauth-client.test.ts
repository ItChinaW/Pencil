// src/lib/mcp/__tests__/oauth-client.test.ts
import { describe, it, expect, vi } from 'vitest';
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

import { discoverMetadata, registerClient } from '../oauth-client';

describe('mcp/oauth-client discovery', () => {
  it('hits .well-known on origin (not on path)', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(
        JSON.stringify({
          authorization_endpoint: 'https://x/auth',
          token_endpoint: 'https://x/token',
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await discoverMetadata('https://bindings.mcp.cloudflare.com/sse');

    expect(calls[0]).toBe(
      'https://bindings.mcp.cloudflare.com/.well-known/oauth-authorization-server',
    );
    vi.unstubAllGlobals();
  });

  it('throws on 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 })),
    );
    await expect(discoverMetadata('https://x/sse')).rejects.toThrow(/404/);
    vi.unstubAllGlobals();
  });

  it('throws when endpoints missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })),
    );
    await expect(discoverMetadata('https://x/sse')).rejects.toThrow(/缺少/);
    vi.unstubAllGlobals();
  });
});

describe('mcp/oauth-client DCR', () => {
  it('POSTs registration with PKCE public-client fields', async () => {
    let captured: RequestInit | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        captured = init;
        return new Response(JSON.stringify({ client_id: 'abc' }), { status: 200 });
      }),
    );

    const client = await registerClient('https://x/register', 'https://app/cb', 'Pencil');

    expect(client.client_id).toBe('abc');
    const body = JSON.parse(captured!.body as string) as Record<string, unknown>;
    expect(body.client_name).toBe('Pencil');
    expect(body.redirect_uris).toEqual(['https://app/cb']);
    expect(body.token_endpoint_auth_method).toBe('none');
    vi.unstubAllGlobals();
  });

  it('throws when client_id missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })),
    );
    await expect(registerClient('https://x/r', 'https://a/c', 'p')).rejects.toThrow(/client_id/);
    vi.unstubAllGlobals();
  });
});
