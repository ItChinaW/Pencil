// src/lib/mcp/oauth-client.ts
// ─── PKCE & state utilities ───────────────────────────────────────────────────

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

export function generateVerifier(): string {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  return base64url(arr);
}

export async function generateChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64url(new Uint8Array(digest));
}

export interface StatePayload {
  serverId: string;
  nonce: string;
}

export function encodeState(payload: StatePayload): string {
  return base64url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function decodeState(state: string): StatePayload {
  // base64url → base64 → bytes → JSON
  const b64 = state.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((state.length + 3) % 4);
  const json = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
  return JSON.parse(json) as StatePayload;
}
