# Cloudflare MCP OAuth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the manual-API-token Cloudflare connector with a generic OAuth 2.1 + MCP protocol layer; first server is `bindings.mcp.cloudflare.com`.

**Architecture:** New `src/lib/mcp/` module implements OAuth 2.1 PKCE + RFC 7591 dynamic client registration + minimal Streamable HTTP MCP client. A registry maps `connectorId → MCP server config`. `useConnectorStore` orchestrates the OAuth flow; `executor.ts` routes `mcp__<serverId>__<tool>` calls; `useChatStore` injects dynamically-discovered tools into the LLM tools array. The old REST + token Cloudflare path is deleted.

**Tech Stack:** Next.js 15 (app router), React 19, Zustand, Dexie/IndexedDB, Vitest. No new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-05-07-cloudflare-mcp-oauth-design.md`

---

## File Structure

**New files:**

- `src/lib/mcp/server-registry.ts` — registry of supported MCP servers
- `src/lib/mcp/token-store.ts` — IndexedDB persistence for `mcpServerTokens`
- `src/lib/mcp/oauth-client.ts` — PKCE + metadata discovery + DCR + token exchange/refresh
- `src/lib/mcp/mcp-client.ts` — JSON-RPC 2.0 over HTTP/SSE
- `src/app/auth/mcp/callback/page.tsx` — OAuth callback that postMessages opener
- `src/lib/mcp/__tests__/oauth-client.test.ts`
- `src/lib/mcp/__tests__/mcp-client.test.ts`
- `src/lib/mcp/__tests__/token-store.test.ts`

**Modified files:**

- `src/store/useConnectorStore.ts` — add MCP OAuth flow actions; flip Cloudflare to `authMode: 'oauth'`
- `src/lib/tools/executor.ts` — handle `mcp__` prefix; remove Cloudflare REST branch (already absent — only delete the import paths if present)
- `src/store/useChatStore.ts` — inject MCP tools into `activeTools`
- `src/components/connectors/ConnectorDetailModal.tsx` — Cloudflare uses oauth phase UI

**Deleted files:**

- `src/lib/connectors/cloudflare-api.ts`
- `src/lib/tools/cloudflare-tools.ts`

---

### Task 1: MCP server registry & shared types

**Files:**

- Create: `src/lib/mcp/server-registry.ts`

- [ ] **Step 1: Create the registry file**

```ts
// src/lib/mcp/server-registry.ts
/** 一个远程 MCP server 的配置 */
export interface McpServerDef {
  /** 全局唯一 id，会出现在工具命名前缀里。允许连字符。 */
  id: string;
  /** 关联到哪张 connector 卡（CONNECTOR_DEFS 的 id） */
  connectorId: string;
  displayName: string;
  /** MCP 服务端点（JSON-RPC POST 目标）。Cloudflare 使用 .../sse */
  serverUrl: string;
  /** 可选：authorize 请求中带的 scope */
  scopes?: string;
}

export const MCP_SERVERS: McpServerDef[] = [
  {
    id: 'cloudflare-workers-bindings',
    connectorId: 'cloudflare',
    displayName: 'Cloudflare Workers Bindings',
    serverUrl: 'https://bindings.mcp.cloudflare.com/sse',
  },
];

export function getServersByConnector(connectorId: string): McpServerDef[] {
  return MCP_SERVERS.filter((s) => s.connectorId === connectorId);
}

export function getServerById(serverId: string): McpServerDef | undefined {
  return MCP_SERVERS.find((s) => s.id === serverId);
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm typecheck`
Expected: PASS (file is purely types/data, no callers yet)

- [ ] **Step 3: Commit**

```bash
git add src/lib/mcp/server-registry.ts
git commit -m "feat(mcp): add server registry with Cloudflare workers-bindings entry"
```

---

### Task 2: Token store

**Files:**

- Create: `src/lib/mcp/token-store.ts`
- Test: `src/lib/mcp/__tests__/token-store.test.ts`

- [ ] **Step 1: Write the token-store module**

```ts
// src/lib/mcp/token-store.ts
import { getSetting, setSetting } from '@/lib/db/settings';

/** MCP server 工具描述（OpenAI function schema 兼容） */
export interface McpToolDescriptor {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export interface McpServerToken {
  serverId: string;
  endpoint: string;
  clientId: string;
  clientSecret?: string;
  accessToken: string;
  refreshToken?: string;
  /** ms timestamp；0 表示无过期 */
  expiresAt: number;
  scope?: string;
  connectedAt: number;
  cachedTools?: McpToolDescriptor[];
  toolsRefreshedAt?: number;
}

const KEY = 'mcpServerTokens';

export async function loadAllTokens(): Promise<Record<string, McpServerToken>> {
  return (await getSetting<Record<string, McpServerToken>>(KEY)) ?? {};
}

export async function getToken(serverId: string): Promise<McpServerToken | undefined> {
  const all = await loadAllTokens();
  return all[serverId];
}

export async function saveToken(token: McpServerToken): Promise<Record<string, McpServerToken>> {
  const all = await loadAllTokens();
  all[token.serverId] = token;
  await setSetting(KEY, all);
  return all;
}

export async function patchToken(
  serverId: string,
  patch: Partial<McpServerToken>,
): Promise<McpServerToken | undefined> {
  const all = await loadAllTokens();
  const existing = all[serverId];
  if (!existing) return undefined;
  const next = { ...existing, ...patch };
  all[serverId] = next;
  await setSetting(KEY, all);
  return next;
}

export async function deleteToken(serverId: string): Promise<Record<string, McpServerToken>> {
  const all = await loadAllTokens();
  delete all[serverId];
  await setSetting(KEY, all);
  return all;
}
```

- [ ] **Step 2: Write the failing test**

```ts
// src/lib/mcp/__tests__/token-store.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mem = new Map<string, unknown>();
vi.mock('@/lib/db/settings', () => ({
  getSetting: async (k: string) => mem.get(k),
  setSetting: async (k: string, v: unknown) => {
    mem.set(k, v);
  },
}));

import {
  loadAllTokens,
  saveToken,
  patchToken,
  deleteToken,
  getToken,
  type McpServerToken,
} from '../token-store';

const sample: McpServerToken = {
  serverId: 's1',
  endpoint: 'https://x/sse',
  clientId: 'cid',
  accessToken: 'at',
  expiresAt: 0,
  connectedAt: 1,
};

describe('mcp/token-store', () => {
  beforeEach(() => mem.clear());

  it('saves and reads back', async () => {
    await saveToken(sample);
    expect(await getToken('s1')).toEqual(sample);
  });

  it('patches existing token', async () => {
    await saveToken(sample);
    const next = await patchToken('s1', { accessToken: 'new' });
    expect(next?.accessToken).toBe('new');
    expect((await getToken('s1'))?.accessToken).toBe('new');
  });

  it('patch on missing returns undefined', async () => {
    expect(await patchToken('s1', { accessToken: 'x' })).toBeUndefined();
  });

  it('deletes token', async () => {
    await saveToken(sample);
    await deleteToken('s1');
    expect(await getToken('s1')).toBeUndefined();
  });

  it('loadAllTokens returns {} when empty', async () => {
    expect(await loadAllTokens()).toEqual({});
  });
});
```

- [ ] **Step 3: Run tests**

Run: `pnpm test -- src/lib/mcp/__tests__/token-store.test.ts`
Expected: 5 PASS

- [ ] **Step 4: Commit**

```bash
git add src/lib/mcp/token-store.ts src/lib/mcp/__tests__/token-store.test.ts
git commit -m "feat(mcp): token-store backed by IndexedDB settings"
```

---

### Task 3: OAuth client — PKCE utilities

**Files:**

- Create: `src/lib/mcp/oauth-client.ts`
- Test: `src/lib/mcp/__tests__/oauth-client.test.ts`

- [ ] **Step 1: Write PKCE utilities (only this part for now)**

```ts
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
```

- [ ] **Step 2: Write the failing tests for PKCE**

```ts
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
```

- [ ] **Step 3: Run tests**

Run: `pnpm test -- src/lib/mcp/__tests__/oauth-client.test.ts`
Expected: 3 PASS

- [ ] **Step 4: Commit**

```bash
git add src/lib/mcp/oauth-client.ts src/lib/mcp/__tests__/oauth-client.test.ts
git commit -m "feat(mcp): PKCE + state encoding utilities"
```

---

### Task 4: OAuth client — metadata discovery + DCR

**Files:**

- Modify: `src/lib/mcp/oauth-client.ts` (append)
- Modify: `src/lib/mcp/__tests__/oauth-client.test.ts` (append)

- [ ] **Step 1: Append discovery + registration to oauth-client.ts**

```ts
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
```

- [ ] **Step 2: Append failing tests**

```ts
// 在 oauth-client.test.ts 末尾追加：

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
```

(Note: `vi` import — add `import { vi } from 'vitest'` at top of test file if not already imported.)

- [ ] **Step 3: Run tests**

Run: `pnpm test -- src/lib/mcp/__tests__/oauth-client.test.ts`
Expected: 3 + 5 = 8 PASS total

- [ ] **Step 4: Commit**

```bash
git add src/lib/mcp/oauth-client.ts src/lib/mcp/__tests__/oauth-client.test.ts
git commit -m "feat(mcp): OAuth metadata discovery + dynamic client registration"
```

---

### Task 5: OAuth client — token exchange & refresh

**Files:**

- Modify: `src/lib/mcp/oauth-client.ts` (append)
- Modify: `src/lib/mcp/__tests__/oauth-client.test.ts` (append)

- [ ] **Step 1: Append exchange + refresh**

```ts
// 追加到 oauth-client.ts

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
```

- [ ] **Step 2: Append failing tests**

```ts
// 追加到 oauth-client.test.ts

import { exchangeCode, refreshAccessToken } from '../oauth-client';

describe('mcp/oauth-client token endpoints', () => {
  it('exchangeCode posts authorization_code grant with PKCE verifier', async () => {
    let body: string | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init: RequestInit) => {
        body = init.body as string;
        return new Response(
          JSON.stringify({
            access_token: 'AT',
            refresh_token: 'RT',
            expires_in: 3600,
          }),
          { status: 200 },
        );
      }),
    );

    const result = await exchangeCode({
      tokenEndpoint: 'https://x/token',
      code: 'CODE',
      codeVerifier: 'VER',
      clientId: 'CID',
      redirectUri: 'https://a/cb',
    });

    expect(result.accessToken).toBe('AT');
    expect(result.refreshToken).toBe('RT');
    expect(result.expiresAt).toBeGreaterThan(Date.now() + 3500_000);
    const params = new URLSearchParams(body);
    expect(params.get('grant_type')).toBe('authorization_code');
    expect(params.get('code_verifier')).toBe('VER');
    expect(params.get('client_id')).toBe('CID');
    vi.unstubAllGlobals();
  });

  it('exchangeCode includes client_secret when provided', async () => {
    let body: string | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init: RequestInit) => {
        body = init.body as string;
        return new Response(JSON.stringify({ access_token: 'AT' }), { status: 200 });
      }),
    );
    await exchangeCode({
      tokenEndpoint: 'https://x/t',
      code: 'c',
      codeVerifier: 'v',
      clientId: 'CID',
      clientSecret: 'SEC',
      redirectUri: 'https://a/cb',
    });
    expect(new URLSearchParams(body).get('client_secret')).toBe('SEC');
    vi.unstubAllGlobals();
  });

  it('exchangeCode handles response without expires_in (expiresAt=0)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ access_token: 'AT' }), { status: 200 })),
    );
    const r = await exchangeCode({
      tokenEndpoint: 'https://x/t',
      code: 'c',
      codeVerifier: 'v',
      clientId: 'CID',
      redirectUri: 'https://a/cb',
    });
    expect(r.expiresAt).toBe(0);
    vi.unstubAllGlobals();
  });

  it('refreshAccessToken posts refresh_token grant', async () => {
    let body: string | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init: RequestInit) => {
        body = init.body as string;
        return new Response(JSON.stringify({ access_token: 'NEW', expires_in: 60 }), {
          status: 200,
        });
      }),
    );
    const r = await refreshAccessToken({
      tokenEndpoint: 'https://x/t',
      refreshToken: 'RT',
      clientId: 'CID',
    });
    expect(r.accessToken).toBe('NEW');
    expect(new URLSearchParams(body).get('grant_type')).toBe('refresh_token');
    vi.unstubAllGlobals();
  });

  it('exchangeCode throws on HTTP error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('boom', { status: 400 })),
    );
    await expect(
      exchangeCode({
        tokenEndpoint: 'https://x/t',
        code: 'c',
        codeVerifier: 'v',
        clientId: 'CID',
        redirectUri: 'https://a/cb',
      }),
    ).rejects.toThrow(/400/);
    vi.unstubAllGlobals();
  });
});
```

- [ ] **Step 3: Run tests**

Run: `pnpm test -- src/lib/mcp/__tests__/oauth-client.test.ts`
Expected: 8 + 5 = 13 PASS

- [ ] **Step 4: Commit**

```bash
git add src/lib/mcp/oauth-client.ts src/lib/mcp/__tests__/oauth-client.test.ts
git commit -m "feat(mcp): OAuth token exchange and refresh"
```

---

### Task 6: MCP client (JSON-RPC over HTTP/SSE)

**Files:**

- Create: `src/lib/mcp/mcp-client.ts`
- Test: `src/lib/mcp/__tests__/mcp-client.test.ts`

- [ ] **Step 1: Write the MCP client**

```ts
// src/lib/mcp/mcp-client.ts
import type { McpToolDescriptor } from './token-store';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse<T = unknown> {
  jsonrpc: '2.0';
  id: number;
  result?: T;
  error?: { code: number; message: string };
}

export interface McpInitializeResult {
  protocolVersion: string;
  capabilities: Record<string, unknown>;
  serverInfo: { name: string; version?: string };
}

export interface McpCallToolResult {
  content: unknown;
  isError?: boolean;
}

interface McpListToolsResult {
  tools: Array<{
    name: string;
    description?: string;
    inputSchema: Record<string, unknown>;
  }>;
}

const PROTOCOL_VERSION = '2024-11-05';
const CLIENT_INFO = { name: 'pencil', version: '0.1.0' };

export class McpClient {
  private nextId = 1;
  constructor(
    private readonly endpoint: string,
    private readonly getAccessToken: () => Promise<string>,
  ) {}

  async initialize(): Promise<McpInitializeResult> {
    return this.call<McpInitializeResult>('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: CLIENT_INFO,
    });
  }

  async listTools(): Promise<McpToolDescriptor[]> {
    const result = await this.call<McpListToolsResult>('tools/list', {});
    return result.tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    }));
  }

  async callTool(name: string, args: unknown): Promise<McpCallToolResult> {
    return this.call<McpCallToolResult>('tools/call', { name, arguments: args });
  }

  // ─── 内部 ────────────────────────────────────────────────────────────────
  private async call<T>(method: string, params: unknown): Promise<T> {
    const token = await this.getAccessToken();
    const req: JsonRpcRequest = { jsonrpc: '2.0', id: this.nextId++, method, params };

    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      throw new Error(`MCP HTTP ${res.status}：${await res.text().catch(() => '')}`);
    }

    const ct = res.headers.get('content-type') ?? '';
    let payload: JsonRpcResponse<T>;
    if (ct.includes('text/event-stream')) {
      payload = parseSseLastJson<T>(await res.text(), req.id);
    } else {
      payload = (await res.json()) as JsonRpcResponse<T>;
    }
    if (payload.error) throw new Error(`MCP error ${payload.error.code}：${payload.error.message}`);
    if (payload.result === undefined) throw new Error('MCP 响应缺少 result');
    return payload.result;
  }
}

/** 取 SSE 流中最后一条 data: 行（要求是匹配 id 的 JSON-RPC 响应） */
export function parseSseLastJson<T>(text: string, expectId: number): JsonRpcResponse<T> {
  const lines = text.split('\n');
  const datas: string[] = [];
  let cur = '';
  for (const line of lines) {
    if (line.startsWith('data:')) {
      cur += line.slice(5).trimStart();
    } else if (line === '' && cur) {
      datas.push(cur);
      cur = '';
    }
  }
  if (cur) datas.push(cur);

  for (let i = datas.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(datas[i]) as JsonRpcResponse<T>;
      if (parsed.id === expectId) return parsed;
    } catch {
      /* skip */
    }
  }
  throw new Error('未在 SSE 流中找到匹配的 JSON-RPC 响应');
}
```

- [ ] **Step 2: Write the failing tests**

```ts
// src/lib/mcp/__tests__/mcp-client.test.ts
import { describe, it, expect, vi } from 'vitest';
import { McpClient, parseSseLastJson } from '../mcp-client';

const tokenFn = async () => 'TOK';

describe('mcp/mcp-client', () => {
  it('initialize sends jsonrpc 2.0 with bearer auth', async () => {
    let captured: { url: string; init: RequestInit } | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        captured = { url, init };
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: {
              protocolVersion: '2024-11-05',
              capabilities: {},
              serverInfo: { name: 'srv' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const c = new McpClient('https://x/sse', tokenFn);
    const r = await c.initialize();

    expect(r.serverInfo.name).toBe('srv');
    const body = JSON.parse(captured!.init.body as string) as Record<string, unknown>;
    expect(body.jsonrpc).toBe('2.0');
    expect(body.method).toBe('initialize');
    expect((captured!.init.headers as Record<string, string>)['Authorization']).toBe('Bearer TOK');
    vi.unstubAllGlobals();
  });

  it('listTools returns mapped descriptors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              result: {
                tools: [{ name: 't1', description: 'd', inputSchema: { type: 'object' } }],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );

    const c = new McpClient('https://x', tokenFn);
    const tools = await c.listTools();
    expect(tools).toEqual([{ name: 't1', description: 'd', inputSchema: { type: 'object' } }]);
    vi.unstubAllGlobals();
  });

  it('callTool passes name + arguments', async () => {
    let body: unknown;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init: RequestInit) => {
        body = JSON.parse(init.body as string);
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: { content: 'OK' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );
    const c = new McpClient('https://x', tokenFn);
    await c.callTool('foo', { a: 1 });
    expect((body as { params: { name: string; arguments: unknown } }).params).toEqual({
      name: 'foo',
      arguments: { a: 1 },
    });
    vi.unstubAllGlobals();
  });

  it('throws on jsonrpc error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              error: { code: -32000, message: 'nope' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );
    const c = new McpClient('https://x', tokenFn);
    await expect(c.initialize()).rejects.toThrow(/nope/);
    vi.unstubAllGlobals();
  });

  it('parseSseLastJson picks last matching id', () => {
    const sse =
      `event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"a":1}}\n\n` +
      `data: {"jsonrpc":"2.0","id":2,"result":{"b":2}}\n\n`;
    expect(parseSseLastJson(sse, 2)).toEqual({ jsonrpc: '2.0', id: 2, result: { b: 2 } });
    expect(parseSseLastJson(sse, 1)).toEqual({ jsonrpc: '2.0', id: 1, result: { a: 1 } });
  });

  it('parses SSE response from server', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(`data: {"jsonrpc":"2.0","id":1,"result":{"tools":[]}}\n\n`, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          }),
      ),
    );
    const c = new McpClient('https://x', tokenFn);
    expect(await c.listTools()).toEqual([]);
    vi.unstubAllGlobals();
  });
});
```

- [ ] **Step 3: Run tests**

Run: `pnpm test -- src/lib/mcp/__tests__/mcp-client.test.ts`
Expected: 6 PASS

- [ ] **Step 4: Commit**

```bash
git add src/lib/mcp/mcp-client.ts src/lib/mcp/__tests__/mcp-client.test.ts
git commit -m "feat(mcp): minimal JSON-RPC client over HTTP/SSE"
```

---

### Task 7: ensureFreshToken helper (refresh on demand)

**Files:**

- Modify: `src/lib/mcp/token-store.ts` (append helper)
- Test: `src/lib/mcp/__tests__/token-store.test.ts` (append)

- [ ] **Step 1: Append `ensureFreshToken` to token-store.ts**

```ts
// 追加到 token-store.ts
import { discoverMetadata, refreshAccessToken } from './oauth-client';

const REFRESH_LEEWAY_MS = 60_000;

/**
 * 返回该 server 的有效 access token。临近过期会自动用 refresh_token 续期。
 * 续期失败抛错（调用方应当把对应 server 标记为 disconnected）。
 */
export async function ensureFreshToken(serverId: string): Promise<string> {
  const t = await getToken(serverId);
  if (!t) throw new Error(`MCP server ${serverId} 未连接`);
  if (t.expiresAt === 0 || t.expiresAt - Date.now() > REFRESH_LEEWAY_MS) {
    return t.accessToken;
  }
  if (!t.refreshToken) {
    throw new Error(`MCP server ${serverId} 的 access token 已过期且无 refresh token，请重新连接`);
  }
  const meta = await discoverMetadata(t.endpoint);
  const next = await refreshAccessToken({
    tokenEndpoint: meta.token_endpoint,
    refreshToken: t.refreshToken,
    clientId: t.clientId,
    clientSecret: t.clientSecret,
  });
  await patchToken(serverId, {
    accessToken: next.accessToken,
    refreshToken: next.refreshToken ?? t.refreshToken,
    expiresAt: next.expiresAt,
  });
  return next.accessToken;
}
```

- [ ] **Step 2: Append failing tests**

```ts
// 追加到 token-store.test.ts

vi.mock('../oauth-client', () => ({
  discoverMetadata: vi.fn(async () => ({
    authorization_endpoint: 'https://x/auth',
    token_endpoint: 'https://x/token',
  })),
  refreshAccessToken: vi.fn(async () => ({
    accessToken: 'NEW',
    refreshToken: 'RT2',
    expiresAt: Date.now() + 3600_000,
  })),
}));

import { ensureFreshToken } from '../token-store';
import * as oauth from '../oauth-client';

describe('mcp/token-store ensureFreshToken', () => {
  beforeEach(() => {
    mem.clear();
    vi.clearAllMocks();
  });

  it('returns existing token when not expiring', async () => {
    await saveToken({ ...sample, expiresAt: Date.now() + 3600_000, accessToken: 'OLD' });
    expect(await ensureFreshToken('s1')).toBe('OLD');
    expect(oauth.refreshAccessToken).not.toHaveBeenCalled();
  });

  it('returns existing token when expiresAt=0 (no expiry)', async () => {
    await saveToken({ ...sample, expiresAt: 0, accessToken: 'PERMA' });
    expect(await ensureFreshToken('s1')).toBe('PERMA');
  });

  it('refreshes when within leeway', async () => {
    await saveToken({
      ...sample,
      expiresAt: Date.now() + 30_000, // <60s leeway
      refreshToken: 'RT',
      accessToken: 'OLD',
    });
    expect(await ensureFreshToken('s1')).toBe('NEW');
    const stored = await getToken('s1');
    expect(stored?.accessToken).toBe('NEW');
    expect(stored?.refreshToken).toBe('RT2');
  });

  it('throws when expired and no refresh token', async () => {
    await saveToken({ ...sample, expiresAt: Date.now() - 1, refreshToken: undefined });
    await expect(ensureFreshToken('s1')).rejects.toThrow(/重新连接/);
  });

  it('throws when server unknown', async () => {
    await expect(ensureFreshToken('nope')).rejects.toThrow(/未连接/);
  });
});
```

- [ ] **Step 3: Run tests**

Run: `pnpm test -- src/lib/mcp/__tests__/token-store.test.ts`
Expected: 5 + 5 = 10 PASS

- [ ] **Step 4: Commit**

```bash
git add src/lib/mcp/token-store.ts src/lib/mcp/__tests__/token-store.test.ts
git commit -m "feat(mcp): ensureFreshToken with auto-refresh"
```

---

### Task 8: OAuth callback page

**Files:**

- Create: `src/app/auth/mcp/callback/page.tsx`

- [ ] **Step 1: Inspect Vercel callback as reference**

Run: `ls src/app/auth/vercel/`
Then read `src/app/auth/vercel/callback/page.tsx` (or whichever file exists) to mirror style.

- [ ] **Step 2: Write the callback page**

```tsx
// src/app/auth/mcp/callback/page.tsx
'use client';
import { useEffect } from 'react';

export default function McpOAuthCallback() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code') ?? undefined;
    const state = params.get('state') ?? undefined;
    const error = params.get('error') ?? undefined;
    const errorDesc = params.get('error_description') ?? undefined;

    const target = window.opener as Window | null;
    if (target) {
      target.postMessage(
        {
          type: 'mcp-oauth-callback',
          code,
          state,
          error: error ? (errorDesc ?? error) : undefined,
        },
        window.location.origin,
      );
    }
    // 给 opener 一点时间处理消息再关
    setTimeout(() => window.close(), 200);
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
      授权完成，正在关闭窗口…
    </main>
  );
}
```

- [ ] **Step 3: Verify build/typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/app/auth/mcp/callback/page.tsx
git commit -m "feat(mcp): generic OAuth callback page that postMessages opener"
```

---

### Task 9: useConnectorStore — wire up MCP OAuth flow

**Files:**

- Modify: `src/store/useConnectorStore.ts`

- [ ] **Step 1: Add MCP state, actions, and Cloudflare flip**

Read current `src/store/useConnectorStore.ts` first; then make the following edits:

**Edit 1 — at top, add imports:**

```ts
import { getServersByConnector, getServerById } from '@/lib/mcp/server-registry';
import {
  loadAllTokens as loadMcpTokens,
  saveToken as saveMcpToken,
  patchToken as patchMcpToken,
  deleteToken as deleteMcpToken,
  type McpServerToken,
  type McpToolDescriptor,
} from '@/lib/mcp/token-store';
import {
  discoverMetadata,
  registerClient,
  exchangeCode,
  generateVerifier,
  generateChallenge,
  encodeState,
  decodeState,
} from '@/lib/mcp/oauth-client';
import { McpClient } from '@/lib/mcp/mcp-client';
```

**Edit 2 — flip Cloudflare to oauth in `CONNECTOR_DEFS`:**

```ts
{
  id: 'cloudflare',
  name: 'Cloudflare',
  description: '通过 OAuth 接入 Cloudflare Workers Bindings MCP，让 AI 直接管理 Workers / KV / R2 / D1。',
  type: '应用', author: 'Pencil', authMode: 'oauth',
  website: 'https://cloudflare.com',
  privacyURL: 'https://www.cloudflare.com/privacypolicy/',
},
```

**Edit 3 — extend ConnectorState (between existing `vercelFlowError?` and `_cancelDeviceFlow`):**

```ts
  mcpFlowConnectorId: string | null;
  mcpFlowPhase: 'idle' | 'discovering' | 'registering' | 'awaiting-approval' | 'exchanging' | 'fetching-tools' | 'error';
  mcpFlowError?: string;
  mcpServerTokens: Record<string, McpServerToken>;
  _mcpAbort: (() => void) | null;
```

And in the actions section:

```ts
startMcpOAuth: (connectorId: string) => Promise<void>;
refreshMcpTools: (serverId: string) => Promise<void>;
```

**Edit 4 — add to initial state in `create((set, get) => ({` block:**

```ts
  mcpFlowConnectorId: null,
  mcpFlowPhase: 'idle',
  mcpFlowError: undefined,
  mcpServerTokens: {},
  _mcpAbort: null,
```

**Edit 5 — in `hydrate`, also load mcp tokens and mark connectors connected:**

Replace the existing `hydrate` body with:

```ts
  hydrate: async () => {
    const saved = await getSetting<Record<string, ConnectorToken>>(TOKENS_SETTING_KEY);
    const mcp = await loadMcpTokens();

    // 反向：哪些 connector 因为有 MCP token 而算"已连接"
    const mcpConnectorIds = new Set<string>();
    for (const serverId of Object.keys(mcp)) {
      const def = getServerById(serverId);
      if (def) mcpConnectorIds.add(def.connectorId);
    }

    set((s) => ({
      tokens: saved ?? {},
      mcpServerTokens: mcp,
      connectors: s.connectors.map((c) => {
        const isConnected =
          (saved && saved[c.id]) ||
          mcpConnectorIds.has(c.id);
        return isConnected ? { ...c, status: 'connected' } : c;
      }),
    }));
  },
```

**Edit 6 — add `startMcpOAuth` and `refreshMcpTools` to the returned object** (place after `startVercelOAuth`):

```ts
  startMcpOAuth: async (connectorId: string) => {
    const servers = getServersByConnector(connectorId);
    if (servers.length === 0) {
      set({ mcpFlowPhase: 'error', mcpFlowError: `connector ${connectorId} 没有关联任何 MCP server` });
      return;
    }
    // 第一期：一对一
    const server = servers[0];
    const redirectUri = `${window.location.origin}/auth/mcp/callback/`;

    set({
      mcpFlowConnectorId: connectorId,
      mcpFlowPhase: 'discovering',
      mcpFlowError: undefined,
    });

    try {
      const meta = await discoverMetadata(server.serverUrl);

      let existing = get().mcpServerTokens[server.id];
      let clientId = existing?.clientId;
      let clientSecret = existing?.clientSecret;

      if (!clientId) {
        if (!meta.registration_endpoint) {
          throw new Error('该 MCP server 不支持动态客户端注册（registration_endpoint 缺失），暂未支持手填 client_id');
        }
        set({ mcpFlowPhase: 'registering' });
        const reg = await registerClient(meta.registration_endpoint, redirectUri, 'Pencil');
        clientId = reg.client_id;
        clientSecret = reg.client_secret;
      }

      const codeVerifier = generateVerifier();
      const codeChallenge = await generateChallenge(codeVerifier);
      const nonce = generateVerifier().slice(0, 16);
      const state = encodeState({ serverId: server.id, nonce });

      sessionStorage.setItem(
        `mcp-oauth:${state}`,
        JSON.stringify({ codeVerifier, serverId: server.id, clientId, clientSecret, endpoint: server.serverUrl }),
      );

      const authParams = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      if (server.scopes) authParams.set('scope', server.scopes);

      const popup = window.open(
        `${meta.authorization_endpoint}?${authParams}`,
        'mcp-oauth',
        'width=520,height=680,left=200,top=80',
      );
      if (!popup) throw new Error('弹窗被浏览器拦截，请允许弹窗后重试。');

      set({ mcpFlowPhase: 'awaiting-approval' });

      // 监听回调
      const handler = async (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        const data = event.data as { type?: string; code?: string; state?: string; error?: string };
        if (data.type !== 'mcp-oauth-callback') return;

        window.removeEventListener('message', handler);
        set({ _mcpAbort: null });

        const stored = sessionStorage.getItem(`mcp-oauth:${data.state ?? ''}`);
        sessionStorage.removeItem(`mcp-oauth:${data.state ?? ''}`);

        try {
          if (data.error) throw new Error(data.error);
          if (!data.code || !data.state) throw new Error('授权回调缺少 code/state');
          if (!stored) throw new Error('state 不匹配（sessionStorage 中无对应记录）');

          const decoded = decodeState(data.state);
          if (decoded.serverId !== server.id) throw new Error('state 中的 serverId 不匹配');

          const ctx = JSON.parse(stored) as {
            codeVerifier: string; clientId: string; clientSecret?: string; endpoint: string;
          };

          set({ mcpFlowPhase: 'exchanging' });
          const tokens = await exchangeCode({
            tokenEndpoint: meta.token_endpoint,
            code: data.code,
            codeVerifier: ctx.codeVerifier,
            clientId: ctx.clientId,
            clientSecret: ctx.clientSecret,
            redirectUri,
          });

          let saved: McpServerToken = {
            serverId: server.id,
            endpoint: ctx.endpoint,
            clientId: ctx.clientId,
            clientSecret: ctx.clientSecret,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            expiresAt: tokens.expiresAt,
            scope: tokens.scope,
            connectedAt: Date.now(),
          };
          await saveMcpToken(saved);

          set({ mcpFlowPhase: 'fetching-tools' });
          const client = new McpClient(ctx.endpoint, async () => tokens.accessToken);
          await client.initialize();
          const tools = await client.listTools();
          saved = { ...saved, cachedTools: tools, toolsRefreshedAt: Date.now() };
          await saveMcpToken(saved);

          const all = { ...get().mcpServerTokens, [server.id]: saved };
          set((s) => ({
            mcpServerTokens: all,
            mcpFlowPhase: 'idle',
            mcpFlowConnectorId: null,
            connectors: s.connectors.map((c) =>
              c.id === connectorId ? { ...c, status: 'connected' } : c,
            ),
          }));
        } catch (e) {
          set({
            mcpFlowPhase: 'error',
            mcpFlowError: (e as Error).message,
          });
        }
      };
      window.addEventListener('message', handler);
      set({ _mcpAbort: () => window.removeEventListener('message', handler) });
    } catch (e) {
      set({ mcpFlowPhase: 'error', mcpFlowError: (e as Error).message });
    }
  },

  refreshMcpTools: async (serverId: string) => {
    const t = get().mcpServerTokens[serverId];
    if (!t) return;
    const { ensureFreshToken } = await import('@/lib/mcp/token-store');
    const client = new McpClient(t.endpoint, () => ensureFreshToken(serverId));
    const tools = await client.listTools();
    const updated = await patchMcpToken(serverId, {
      cachedTools: tools,
      toolsRefreshedAt: Date.now(),
    });
    if (updated) {
      set((s) => ({ mcpServerTokens: { ...s.mcpServerTokens, [serverId]: updated } }));
    }
  },
```

**Edit 7 — extend `disconnect` to also clear MCP tokens for this connector:**

Replace the existing disconnect body with:

```ts
  disconnect: async (id) => {
    const nextTokens = { ...get().tokens };
    delete nextTokens[id];
    await setSetting(TOKENS_SETTING_KEY, nextTokens);

    const servers = getServersByConnector(id);
    let mcpNext = get().mcpServerTokens;
    for (const s of servers) {
      mcpNext = await deleteMcpToken(s.id);
    }

    set((s) => ({
      tokens: nextTokens,
      mcpServerTokens: mcpNext,
      connectors: s.connectors.map((c) => c.id === id ? { ...c, status: 'disconnected' } : c),
      deviceFlowState: { phase: 'idle' },
      vercelFlowPhase: 'idle',
      mcpFlowPhase: 'idle',
      mcpFlowConnectorId: null,
    }));
  },
```

**Edit 8 — extend `cancelDeviceFlow` (which is the generic "cancel any flow" action) to also abort MCP listener:**

```ts
  cancelDeviceFlow: () => {
    get()._cancelDeviceFlow?.();
    get()._mcpAbort?.();
    set({
      deviceFlowState: { phase: 'idle' },
      vercelFlowPhase: 'idle',
      vercelFlowError: undefined,
      mcpFlowPhase: 'idle',
      mcpFlowConnectorId: null,
      mcpFlowError: undefined,
      _cancelDeviceFlow: null,
      _mcpAbort: null,
      _vercelSession: null,
    });
  },
```

- [ ] **Step 2: Typecheck**

Run: `pnpm typecheck`
Expected: PASS. If errors, fix import paths or missing types.

- [ ] **Step 3: Lint**

Run: `pnpm lint`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/store/useConnectorStore.ts
git commit -m "feat(connectors): wire MCP OAuth flow into useConnectorStore"
```

---

### Task 10: ConnectorDetailModal — Cloudflare OAuth UI

**Files:**

- Modify: `src/components/connectors/ConnectorDetailModal.tsx`

- [ ] **Step 1: Add Cloudflare flow state hookup**

In the component body, alongside the existing `isVercel` branch, add:

```tsx
const isMcp =
  connector?.authMode === 'oauth' && connector.id !== 'github' && connector.id !== 'vercel';
const mcpFlowPhase = useConnectorStore((s) => s.mcpFlowPhase);
const mcpFlowError = useConnectorStore((s) => s.mcpFlowError);
const mcpServerTokens = useConnectorStore((s) => s.mcpServerTokens);
const startMcpOAuth = useConnectorStore((s) => s.startMcpOAuth);
const refreshMcpTools = useConnectorStore((s) => s.refreshMcpTools);
```

Replace the `phase`/`userCode`/etc. derivation with:

```tsx
// 根据连接器类型选择 flow 状态
const phase = isMcp ? mcpFlowPhase : isVercel ? vercelFlowPhase : deviceFlowState.phase;
const userCode = !isMcp && !isVercel ? deviceFlowState.userCode : undefined;
const verificationUri = !isMcp && !isVercel ? deviceFlowState.verificationUri : undefined;
const errorMessage = isMcp
  ? mcpFlowError
  : isVercel
    ? vercelFlowError
    : deviceFlowState.errorMessage;
```

Update `handlePrimaryAction`:

```tsx
const handlePrimaryAction = () => {
  if (isConnected) {
    void disconnect(connector.id);
    return;
  }
  if (isFlowing) {
    cancelDeviceFlow();
    return;
  }
  if (connector.id === 'github') startGitHubDeviceFlow();
  else if (connector.id === 'vercel') startVercelFlow();
  else if (isMcp) void startMcpOAuth(connector.id);
};
```

Update `isFlowing`:

```tsx
const mcpFlowing =
  isMcp &&
  ['discovering', 'registering', 'awaiting-approval', 'exchanging', 'fetching-tools'].includes(
    phase,
  );
const isFlowing = ['requesting', 'waiting', 'polling'].includes(phase) || mcpFlowing;
```

Replace `isTokenMode` removal? No — keep `isTokenMode` for backward compat with other token-mode connectors (none currently, but harmless).

- [ ] **Step 2: Render MCP phase text**

In the existing flow rendering area (`{!isConnected && phase !== 'idle' && (`), add a branch for MCP:

```tsx
{
  !isConnected && phase !== 'idle' && (
    <div className="mt-4 rounded-xl border border-border p-4">
      {isMcp ? (
        <McpFlowStep phase={mcpFlowPhase} errorMessage={mcpFlowError} />
      ) : (
        <DeviceFlowStep
          phase={phase as DeviceFlowPhase}
          userCode={userCode}
          verificationUri={verificationUri}
          errorMessage={errorMessage}
        />
      )}
    </div>
  );
}
```

Add the `McpFlowStep` component above the main component:

```tsx
function McpFlowStep({
  phase,
  errorMessage,
}: {
  phase:
    | 'idle'
    | 'discovering'
    | 'registering'
    | 'awaiting-approval'
    | 'exchanging'
    | 'fetching-tools'
    | 'error';
  errorMessage?: string;
}) {
  const labels: Record<typeof phase, string> = {
    idle: '',
    discovering: '正在查询授权服务器…',
    registering: '正在注册客户端…',
    'awaiting-approval': '请在弹出的窗口中完成授权',
    exchanging: '正在换取访问令牌…',
    'fetching-tools': '正在拉取工具列表…',
    error: errorMessage ?? '出错了，请重试',
  };
  if (phase === 'idle') return null;
  if (phase === 'error') {
    return (
      <div className="flex flex-col items-center gap-2 py-2 text-sm">
        <XCircle size={20} className="text-destructive" />
        <span className="text-center text-muted-foreground">{labels.error}</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2 py-2 text-sm text-muted-foreground">
      <Loader2 size={20} className="animate-spin" />
      <span>{labels[phase]}</span>
    </div>
  );
}
```

- [ ] **Step 3: Show MCP-specific connected info + refresh button**

In the connected block, add a branch for MCP:

```tsx
{
  isConnected &&
    isMcp &&
    (() => {
      const serverId = `cloudflare-workers-bindings`; // TODO when one connector → many servers, iterate
      const t = mcpServerTokens[serverId];
      if (!t) return null;
      return (
        <div className="mt-4 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 size={13} className="text-green-500" />
            <span>已连接 · 工具数 {t.cachedTools?.length ?? 0}</span>
          </div>
          <div className="mt-1 pl-5">连接于 {new Date(t.connectedAt).toLocaleString()}</div>
          <button
            type="button"
            onClick={() => void refreshMcpTools(serverId)}
            className="ml-5 mt-2 text-blue-500 hover:underline"
          >
            刷新工具列表
          </button>
        </div>
      );
    })();
}
```

(The serverId here is hard-coded for the Cloudflare connector. Acceptable for first iteration — when we add a second MCP server in registry, generalize using `getServersByConnector(connector.id)`.)

Update the existing `{isConnected && token && ...}` to `{isConnected && token && !isMcp && ...}` so the two blocks don't double-render.

- [ ] **Step 4: Update primaryLabel**

```tsx
const primaryLabel = () => {
  if (isConnected) return '断开连接';
  if (phase === 'requesting') return '获取中…';
  if (mcpFlowing) return '取消';
  if (isVercel && phase === 'waiting') return '取消';
  if (isFlowing) return '取消';
  if (phase === 'expired' || phase === 'denied' || phase === 'error') return '重新连接';
  return '+ 连接';
};
```

- [ ] **Step 5: Typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 6: Manual smoke**

Run: `pnpm dev` and open the app. Open the connectors panel. Verify:

- Cloudflare card now shows "+ 连接" (not the old API token UI).
- Click "+ 连接" → see "正在查询授权服务器…" then a popup opens to `bindings.mcp.cloudflare.com/oauth/authorize`.

(If the popup hits CORS preflight failure during discovery, see Task 13.)

- [ ] **Step 7: Commit**

```bash
git add src/components/connectors/ConnectorDetailModal.tsx
git commit -m "feat(connectors): MCP OAuth UI in connector detail modal"
```

---

### Task 11: executor — route mcp\_\_ tool calls

**Files:**

- Modify: `src/lib/tools/executor.ts`

- [ ] **Step 1: Update ConnectorTokens shape & add MCP routing**

At top, add:

```ts
import { ensureFreshToken, getToken as getMcpToken } from '@/lib/mcp/token-store';
import { McpClient } from '@/lib/mcp/mcp-client';
```

(Note: `executor.ts` had a Gmail block referencing functions that may not be imported. If `pnpm typecheck` already fails on master, fix only the parts you touch. The Gmail branch is dead code — leave it; we don't make it worse.)

In `executeTool`, **above** the GitHub branch (or in a place that runs first when name starts with `mcp__`), insert:

```ts
    // ── 远程 MCP 工具 ────────────────────────────────────────────────────────
    if (name.startsWith('mcp__')) {
      const parts = name.split('__');
      // mcp__<serverId>__<toolName...>
      if (parts.length < 3) {
        throw new Error(`MCP 工具名格式错误：${name}`);
      }
      const serverId = parts[1];
      const toolName = parts.slice(2).join('__');
      const record = await getMcpToken(serverId);
      if (!record) throw new Error(`MCP server ${serverId} 未连接`);
      const client = new McpClient(record.endpoint, () => ensureFreshToken(serverId));
      const callResult = await client.callTool(toolName, args);
      result = callResult.content;
    } else if (name.startsWith('github_')) {
      // ... 现有 GitHub 分支保持不变
```

Adjust the existing `if (name.startsWith('github_'))` to `else if (name.startsWith('github_'))`.

- [ ] **Step 2: Typecheck**

Run: `pnpm typecheck`
Expected: PASS (or no NEW failures beyond pre-existing Gmail issues).

- [ ] **Step 3: Commit**

```bash
git add src/lib/tools/executor.ts
git commit -m "feat(tools): route mcp__<serverId>__<tool> calls to MCP client"
```

---

### Task 12: useChatStore — inject MCP tools into LLM tools array

**Files:**

- Modify: `src/store/useChatStore.ts`

- [ ] **Step 1: Build mcp tools array**

Find the block where `tools` is computed (around line 145):

```ts
const tools =
  preset.adapter === 'openai-compatible' ? [...(githubToken ? GITHUB_TOOLS : [])] : undefined;
```

Replace with:

```ts
// 把已连接的 MCP server 缓存的工具转换成 OpenAI function schema
const mcpTokens = connectorState.mcpServerTokens ?? {};
const mcpToolDefs = Object.entries(mcpTokens).flatMap(([serverId, rec]) =>
  (rec.cachedTools ?? []).map((t) => ({
    type: 'function' as const,
    function: {
      name: `mcp__${serverId}__${t.name}`,
      description: t.description ?? '',
      parameters: t.inputSchema as Record<string, unknown>,
    },
  })),
);

const tools =
  preset.adapter === 'openai-compatible'
    ? [...(githubToken ? GITHUB_TOOLS : []), ...mcpToolDefs]
    : undefined;
```

- [ ] **Step 2: Typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/store/useChatStore.ts
git commit -m "feat(chat): inject MCP server tools into LLM tools array"
```

---

### Task 13: CORS pre-flight check + optional proxy route

**Files:**

- (Optional) Create: `src/app/api/mcp/proxy/route.ts`

- [ ] **Step 1: Manually verify CORS**

In a browser dev console at http://localhost:3001, run:

```js
fetch('https://bindings.mcp.cloudflare.com/.well-known/oauth-authorization-server')
  .then((r) => r.json())
  .then(console.log)
  .catch(console.error);
```

If it succeeds → no proxy needed; **skip steps 2–4 and go to Step 5**.

If it fails with CORS error → continue to Step 2.

- [ ] **Step 2: Add proxy route**

```ts
// src/app/api/mcp/proxy/route.ts
import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_PREFIXES = [
  'https://bindings.mcp.cloudflare.com/',
  // 之后加新 server 时在这里补
];

export async function POST(req: NextRequest) {
  return forward(req);
}
export async function GET(req: NextRequest) {
  return forward(req);
}

async function forward(req: NextRequest) {
  const target = req.headers.get('x-mcp-target');
  if (!target || !ALLOWED_PREFIXES.some((p) => target.startsWith(p))) {
    return NextResponse.json({ error: 'invalid target' }, { status: 400 });
  }
  const headers: Record<string, string> = {};
  const auth = req.headers.get('authorization');
  if (auth) headers['Authorization'] = auth;
  const ct = req.headers.get('content-type');
  if (ct) headers['Content-Type'] = ct;
  headers['Accept'] = req.headers.get('accept') ?? 'application/json';

  const upstream = await fetch(target, {
    method: req.method,
    headers,
    body: req.method === 'GET' ? undefined : await req.text(),
  });

  const respHeaders = new Headers();
  const upCt = upstream.headers.get('content-type');
  if (upCt) respHeaders.set('Content-Type', upCt);
  return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
}
```

- [ ] **Step 3: Add proxy support to mcp-client.ts and oauth-client.ts**

Add a tiny helper in `src/lib/mcp/proxy.ts`:

```ts
// src/lib/mcp/proxy.ts
const NEEDS_PROXY = true; // flip after CORS verification
const PROXY_PATH = '/api/mcp/proxy';

export function maybeProxy(url: string): { url: string; extraHeaders: Record<string, string> } {
  if (!NEEDS_PROXY || typeof window === 'undefined') return { url, extraHeaders: {} };
  return { url: PROXY_PATH, extraHeaders: { 'x-mcp-target': url } };
}
```

In `oauth-client.ts` and `mcp-client.ts`, route every `fetch` through `maybeProxy`. Example for `discoverMetadata`:

```ts
import { maybeProxy } from './proxy';
// ...
const { url: realUrl, extraHeaders } = maybeProxy(url);
const res = await fetch(realUrl, { headers: extraHeaders });
```

Do similarly for `registerClient`, `exchangeCode`, `refreshAccessToken`, and `McpClient.call`.

- [ ] **Step 4: Re-run all unit tests**

Run: `pnpm test -- src/lib/mcp/__tests__/`
Expected: All previous tests still pass (proxy is no-op in test env where `window` is undefined, or update the constant).

- [ ] **Step 5: Commit (with appropriate message)**

If proxy was needed:

```bash
git add src/app/api/mcp/proxy/route.ts src/lib/mcp/proxy.ts src/lib/mcp/oauth-client.ts src/lib/mcp/mcp-client.ts
git commit -m "feat(mcp): proxy MCP requests through Next.js API to bypass CORS"
```

If not needed: skip the commit and document the result in the next task's PR description.

---

### Task 14: Delete dead Cloudflare REST code

**Files:**

- Delete: `src/lib/connectors/cloudflare-api.ts`
- Delete: `src/lib/tools/cloudflare-tools.ts`

- [ ] **Step 1: Verify no remaining imports**

Run: `grep -r "cloudflare-api\|CLOUDFLARE_TOOLS" src/`
Expected: zero results (or only inside the two files about to be deleted).

If results found → fix the importing file (likely `useChatStore.ts` or `executor.ts`).

- [ ] **Step 2: Delete files**

```bash
rm src/lib/connectors/cloudflare-api.ts
rm src/lib/tools/cloudflare-tools.ts
```

- [ ] **Step 3: Typecheck + lint + test**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore(cloudflare): remove obsolete REST API + hardcoded tools"
```

---

### Task 15: Manual E2E + final cleanup

**Files:** none (verification only)

- [ ] **Step 1: Run dev server**

```bash
pnpm dev
```

- [ ] **Step 2: Walk through E2E checklist**

In the running app:

1. Open connectors panel → click Cloudflare → click "+ 连接"
2. Verify popup opens to Cloudflare's OAuth page (looks like the screenshot)
3. Click Approve in the popup
4. Popup closes; modal shows "已连接 · 工具数 N" where N > 0
5. Open chat → ask "list my Cloudflare accounts" → verify a tool call happens (UI shows `🔧 正在调用工具：mcp__cloudflare-workers-bindings__...`) and response includes account info
6. In DevTools → Application → IndexedDB → find `mcpServerTokens` → manually edit the row's `expiresAt` to `Date.now() - 1` (set in console: a workaround is to call `await (await import('/_next/static/chunks/...')).patchToken('cloudflare-workers-bindings', { expiresAt: 0 })` — easier: just disconnect+reconnect to verify clientId reuse). Reconnect; verify a NEW authorization happens but **no new DCR call** (check Network tab — only one POST to registration_endpoint over the lifetime of the connection).
7. Click "断开连接" → status flips to disconnected; `mcpServerTokens` entry removed from IndexedDB
8. Open chat with GitHub still connected → verify GitHub tools still appear and work (regression)

- [ ] **Step 3: Run all tests one more time**

```bash
pnpm typecheck && pnpm lint && pnpm test
```

Expected: all green.

- [ ] **Step 4: Verify "extensibility check" with fake registry entry**

Temporarily add to `MCP_SERVERS` in `server-registry.ts`:

```ts
{ id: 'fake-test', connectorId: 'github', displayName: 'Fake', serverUrl: 'https://example.com/sse' },
```

Then verify (without running) that the code compiles and `getServersByConnector('github')` would return it. Revert the change before committing.

Run: `pnpm typecheck`
Expected: PASS. Then `git checkout src/lib/mcp/server-registry.ts` to revert.

- [ ] **Step 5: Final commit (if any cleanup made)**

```bash
git status
# If clean, nothing to commit. Otherwise:
git add -A && git commit -m "chore(mcp): post-E2E cleanup"
```

- [ ] **Step 6: Push and open PR**

```bash
git push -u origin feat/m4-release-engineering
gh pr create --title "feat: Cloudflare MCP OAuth (workers-bindings)" --body "$(cat <<'EOF'
## Summary
- Replaces manual Cloudflare API token with OAuth 2.1 + RFC 7591 dynamic client registration
- Connects to `bindings.mcp.cloudflare.com` MCP server via JSON-RPC over HTTP/SSE
- Generic `src/lib/mcp/` module: adding new MCP servers later = one row in `server-registry.ts` + one card in `CONNECTOR_DEFS`
- Old `cloudflare-api.ts` + `cloudflare-tools.ts` deleted

## Migration note
Existing users with a manually-entered Cloudflare API token will need to reconnect — the old token is silently dropped on first run.

## Test plan
- [ ] Connect Cloudflare → OAuth popup → approve → tools loaded
- [ ] Chat: "list my Cloudflare accounts" → tool call succeeds
- [ ] Token refresh path triggers correctly (manually expire & re-call tool)
- [ ] Disconnect + reconnect reuses registered client_id (no second DCR)
- [ ] GitHub connector still works (regression)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

---

## Self-Review Notes

- ✅ Spec coverage: §1 architecture (Tasks 1, 2, 6, 8); §2 OAuth flow (Tasks 3–5, 8, 9); §3 MCP & routing (Tasks 6, 7, 11, 12); §4 data + UI (Tasks 9, 10); §5 testing + risks (Tasks 13, 15).
- ✅ All function signatures match between definition (Task 2/3/4/5/6/7) and use sites (Tasks 9, 11, 12).
- ✅ Tool name format `mcp__<serverId>__<toolName>` consistent across Tasks 11 and 12.
- ✅ Task 13 explicitly conditional based on observed CORS behavior — not a placeholder.
- ⚠️ Task 11 leaves dead Gmail code untouched — that's pre-existing and out of scope for this PR.
