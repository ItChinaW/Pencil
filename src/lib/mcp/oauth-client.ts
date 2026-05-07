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

// ─── 1) Authorization Server Metadata 发现 ────────────────────────────────────

export interface AuthServerMetadata {
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  code_challenge_methods_supported?: string[];
  scopes_supported?: string[];
}

/** RFC 8414：在 serverUrl 的 origin 上查 .well-known */
export async function discoverMetadata(serverUrl: string): Promise<AuthServerMetadata> {
  const origin = new URL(serverUrl).origin;
  const url = `${origin}/.well-known/oauth-authorization-server`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`OAuth metadata 发现失败：HTTP ${res.status}`);
  }
  const data = (await res.json()) as Partial<AuthServerMetadata>;
  if (!data.authorization_endpoint || !data.token_endpoint) {
    throw new Error('OAuth metadata 缺少 authorization_endpoint 或 token_endpoint');
  }
  return data as AuthServerMetadata;
}

// ─── 2) Dynamic Client Registration (RFC 7591) ───────────────────────────────

export interface RegisteredClient {
  client_id: string;
  client_secret?: string;
}

export async function registerClient(
  registrationEndpoint: string,
  redirectUri: string,
  clientName: string,
): Promise<RegisteredClient> {
  const res = await fetch(registrationEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: clientName,
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none', // public client (PKCE)
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`动态客户端注册失败：HTTP ${res.status} ${text}`);
  }
  const data = (await res.json()) as RegisteredClient;
  if (!data.client_id) throw new Error('注册响应缺少 client_id');
  return data;
}

// ─── 3) Token Exchange & Refresh ─────────────────────────────────────────────

export interface TokenResponse {
  accessToken: string;
  refreshToken?: string;
  /** ms timestamp，0 表示未告知过期 */
  expiresAt: number;
  scope?: string;
}

interface RawTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

function toTokenResponse(raw: RawTokenResponse): TokenResponse {
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresAt: raw.expires_in ? Date.now() + raw.expires_in * 1000 : 0,
    scope: raw.scope,
  };
}

export async function exchangeCode(args: {
  tokenEndpoint: string;
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
}): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: args.code,
    code_verifier: args.codeVerifier,
    client_id: args.clientId,
    redirect_uri: args.redirectUri,
  });
  if (args.clientSecret) body.set('client_secret', args.clientSecret);

  const res = await fetch(args.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Token 交换失败：HTTP ${res.status} ${text}`);
  }
  return toTokenResponse((await res.json()) as RawTokenResponse);
}

export async function refreshAccessToken(args: {
  tokenEndpoint: string;
  refreshToken: string;
  clientId: string;
  clientSecret?: string;
}): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: args.refreshToken,
    client_id: args.clientId,
  });
  if (args.clientSecret) body.set('client_secret', args.clientSecret);

  const res = await fetch(args.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    throw new Error(`Token 刷新失败：HTTP ${res.status}`);
  }
  return toTokenResponse((await res.json()) as RawTokenResponse);
}
