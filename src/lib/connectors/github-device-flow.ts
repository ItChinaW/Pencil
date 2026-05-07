/**
 * GitHub Device Flow 实现
 * 文档：https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow
 *
 * 注意：GitHub 的 /login/device/code 和 /login/oauth/access_token 不支持 CORS。
 * 开发期通过 CORS 代理转发；生产环境替换 PROXY_BASE 为你自己的代理或 Cloudflare Worker。
 */

// ─── 配置 ────────────────────────────────────────────────────────────────────

/**
 * 替换为你在 GitHub Developer Settings 注册的 OAuth App Client ID。
 * Settings → Developer settings → OAuth Apps → New OAuth App
 * 注意：Device Flow 需要在 OAuth App 设置中手动开启（Edit → Device Flow → Enable）
 */
export const GITHUB_CLIENT_ID = process.env.NEXT_PUBLIC_GITHUB_CLIENT_ID ?? '';

/**
 * CORS 代理前缀。
 * 开发期可用 https://corsproxy.io/?url= 或 https://cors-anywhere.herokuapp.com/
 * 生产环境建议部署自己的 Cloudflare Worker 代理，替换此值。
 */
const PROXY_BASE = 'https://corsproxy.io/?url=';

const DEVICE_CODE_URL = `${PROXY_BASE}https://github.com/login/device/code`;
const ACCESS_TOKEN_URL = `${PROXY_BASE}https://github.com/login/oauth/access_token`;

// ─── 类型 ────────────────────────────────────────────────────────────────────

export interface DeviceCodeResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  expires_in: number; // 秒，默认 900
  interval: number; // 轮询最小间隔秒数，默认 5
}

export type PollResult =
  | { status: 'authorized'; access_token: string; scope: string }
  | { status: 'pending' }
  | { status: 'slow_down'; new_interval: number }
  | { status: 'expired' }
  | { status: 'denied' }
  | { status: 'error'; message: string };

// ─── Step 1：请求 device code ─────────────────────────────────────────────────

/**
 * 向 GitHub 请求 device_code 和 user_code。
 * 用户需要在 verification_uri 输入 user_code 完成授权。
 */
export async function requestDeviceCode(scopes = 'repo read:user'): Promise<DeviceCodeResponse> {
  if (!GITHUB_CLIENT_ID) {
    throw new Error(
      '未配置 GITHUB_CLIENT_ID。请在 .env.local 中设置 NEXT_PUBLIC_GITHUB_CLIENT_ID。',
    );
  }

  const res = await fetch(DEVICE_CODE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ client_id: GITHUB_CLIENT_ID, scope: scopes }),
  });

  if (!res.ok) {
    throw new Error(`请求 device code 失败：HTTP ${res.status}`);
  }

  const data = (await res.json()) as DeviceCodeResponse & { error?: string };
  if (data.error) {
    throw new Error(`GitHub 错误：${data.error}`);
  }

  return data;
}

// ─── Step 2：轮询 access token ────────────────────────────────────────────────

/**
 * 单次轮询，检查用户是否已在浏览器完成授权。
 * 调用方负责按 interval 控制轮询频率。
 */
export async function pollAccessToken(deviceCode: string): Promise<PollResult> {
  if (!GITHUB_CLIENT_ID) {
    return { status: 'error', message: '未配置 GITHUB_CLIENT_ID' };
  }

  let res: Response;
  try {
    res = await fetch(ACCESS_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: GITHUB_CLIENT_ID,
        device_code: deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
    });
  } catch (e) {
    return { status: 'error', message: (e as Error).message };
  }

  if (!res.ok) {
    return { status: 'error', message: `HTTP ${res.status}` };
  }

  const data = (await res.json()) as {
    access_token?: string;
    scope?: string;
    error?: string;
    interval?: number;
  };

  if (data.access_token) {
    return {
      status: 'authorized',
      access_token: data.access_token,
      scope: data.scope ?? '',
    };
  }

  switch (data.error) {
    case 'authorization_pending':
      return { status: 'pending' };
    case 'slow_down':
      return { status: 'slow_down', new_interval: data.interval ?? 10 };
    case 'expired_token':
      return { status: 'expired' };
    case 'access_denied':
      return { status: 'denied' };
    default:
      return { status: 'error', message: data.error ?? '未知错误' };
  }
}

// ─── 高层封装：完整轮询循环 ───────────────────────────────────────────────────

export type DeviceFlowPhase =
  | 'idle'
  | 'requesting' // 正在请求 device code
  | 'waiting' // 等待用户在浏览器输入 user_code
  | 'polling' // 轮询中
  | 'authorized' // 授权成功
  | 'expired' // 超时
  | 'denied' // 用户拒绝
  | 'error'; // 其他错误

export interface DeviceFlowState {
  phase: DeviceFlowPhase;
  userCode?: string;
  verificationUri?: string;
  expiresIn?: number;
  errorMessage?: string;
}

/**
 * 启动完整的 Device Flow 轮询循环。
 *
 * @param onStateChange  每次状态变化时回调，用于驱动 UI
 * @param onSuccess      授权成功时回调，携带 access_token
 * @returns              cancel 函数，调用后停止轮询
 */
export function startDeviceFlow(
  onStateChange: (state: DeviceFlowState) => void,
  onSuccess: (accessToken: string, scope: string) => void,
): () => void {
  let cancelled = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    cancelled = true;
    if (pollTimer) clearTimeout(pollTimer);
  };

  void (async () => {
    // Step 1
    onStateChange({ phase: 'requesting' });
    let deviceData: DeviceCodeResponse;
    try {
      deviceData = await requestDeviceCode();
    } catch (e) {
      if (!cancelled) {
        onStateChange({ phase: 'error', errorMessage: (e as Error).message });
      }
      return;
    }

    if (cancelled) return;

    onStateChange({
      phase: 'waiting',
      userCode: deviceData.user_code,
      verificationUri: deviceData.verification_uri,
      expiresIn: deviceData.expires_in,
    });

    // Step 2：轮询
    let interval = deviceData.interval * 1000; // 转毫秒
    const expiresAt = Date.now() + deviceData.expires_in * 1000;

    const poll = async () => {
      if (cancelled) return;
      if (Date.now() >= expiresAt) {
        onStateChange({ phase: 'expired' });
        return;
      }

      onStateChange({
        phase: 'polling',
        userCode: deviceData.user_code,
        verificationUri: deviceData.verification_uri,
      });

      const result = await pollAccessToken(deviceData.device_code);

      if (cancelled) return;

      switch (result.status) {
        case 'authorized':
          onStateChange({ phase: 'authorized' });
          onSuccess(result.access_token, result.scope);
          break;
        case 'pending':
          pollTimer = setTimeout(() => void poll(), interval);
          break;
        case 'slow_down':
          interval = result.new_interval * 1000;
          pollTimer = setTimeout(() => void poll(), interval);
          break;
        case 'expired':
          onStateChange({ phase: 'expired' });
          break;
        case 'denied':
          onStateChange({ phase: 'denied' });
          break;
        case 'error':
          onStateChange({ phase: 'error', errorMessage: result.message });
          break;
      }
    };

    pollTimer = setTimeout(() => void poll(), interval);
  })();

  return cancel;
}
