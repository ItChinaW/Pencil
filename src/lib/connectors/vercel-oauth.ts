/**
 * Vercel OAuth 2.0 PKCE Flow
 * 文档：https://vercel.com/docs/integrations/create-integration/submit-integration#oauth2
 *
 * 注册步骤：
 *   1. 打开 https://vercel.com/account/integrations → Create
 *   2. 填写名称、Logo、描述
 *   3. Redirect URL 填 http://localhost:3000/auth/vercel/callback/
 *   4. 复制 Client ID 填入 .env.local
 *      NEXT_PUBLIC_VERCEL_CLIENT_ID=your_client_id
 */

export const VERCEL_CLIENT_ID = process.env.NEXT_PUBLIC_VERCEL_CLIENT_ID ?? '';

const AUTH_URL = 'https://vercel.com/oauth/authorize';
const TOKEN_URL = 'https://api.vercel.com/v2/oauth/access_token';

// ─── PKCE 工具 ────────────────────────────────────────────────────────────────

function generateVerifier(): string {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  return btoa(String.fromCharCode(...arr))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

async function generateChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

function getRedirectUri(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/auth/vercel/callback/`;
}

// ─── 类型 ─────────────────────────────────────────────────────────────────────

export interface VercelAuthSession {
  codeVerifier: string;
  state: string;
}

export interface VercelTokenResult {
  accessToken: string;
  teamId?: string;
}

// ─── Step 1：打开授权弹窗 ─────────────────────────────────────────────────────

export async function startVercelOAuth(): Promise<VercelAuthSession> {
  if (!VERCEL_CLIENT_ID) {
    throw new Error(
      '未配置 VERCEL_CLIENT_ID，请在 .env.local 中设置 NEXT_PUBLIC_VERCEL_CLIENT_ID。',
    );
  }

  const codeVerifier = generateVerifier();
  const codeChallenge = await generateChallenge(codeVerifier);
  const state = generateVerifier();

  const params = new URLSearchParams({
    client_id: VERCEL_CLIENT_ID,
    redirect_uri: getRedirectUri(),
    response_type: 'code',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  const popup = window.open(
    `${AUTH_URL}?${params}`,
    'vercel-auth',
    'width=520,height=680,left=200,top=80',
  );
  if (!popup) throw new Error('弹窗被浏览器拦截，请允许弹窗后重试。');

  return { codeVerifier, state };
}

// ─── Step 2：用 code 换 token ─────────────────────────────────────────────────

export async function exchangeVercelCode(
  code: string,
  codeVerifier: string,
): Promise<VercelTokenResult> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: VERCEL_CLIENT_ID,
      redirect_uri: getRedirectUri(),
      code,
      code_verifier: codeVerifier,
    }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error_description?: string };
    throw new Error(err.error_description ?? `Token 交换失败：HTTP ${res.status}`);
  }

  const data = (await res.json()) as { access_token: string; team_id?: string };
  return { accessToken: data.access_token, teamId: data.team_id };
}

// ─── Step 3：监听回调 ─────────────────────────────────────────────────────────

export function waitForVercelCallback(
  session: VercelAuthSession,
  onSuccess: (result: VercelTokenResult) => void,
  onError: (message: string) => void,
): () => void {
  const handler = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data as { type?: string; code?: string; state?: string; error?: string };
    if (data.type !== 'vercel-oauth-callback') return;

    if (data.error) {
      onError(data.error);
      return;
    }
    if (data.state !== session.state) {
      onError('State 不匹配');
      return;
    }
    if (!data.code) {
      onError('未收到授权码');
      return;
    }

    void exchangeVercelCode(data.code, session.codeVerifier)
      .then(onSuccess)
      .catch((e: Error) => onError(e.message));
  };

  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}
