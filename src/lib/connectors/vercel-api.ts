/**
 * Vercel REST API 封装
 * 文档：https://vercel.com/docs/rest-api
 * 认证：Bearer Token（在 https://vercel.com/account/tokens 生成）
 */

const BASE = 'https://api.vercel.com';

async function vFetch<T>(token: string, path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message ?? `Vercel API error: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

// ─── 项目 ─────────────────────────────────────────────────────────────────────

export interface VercelProject {
  id: string;
  name: string;
  framework: string | null;
  latestDeployments?: VercelDeployment[];
  updatedAt: number;
}

export async function listProjects(
  token: string,
  options?: { limit?: number },
): Promise<{ projects: VercelProject[] }> {
  const params = new URLSearchParams({ limit: String(options?.limit ?? 20) });
  return vFetch(token, `/v9/projects?${params}`);
}

export async function getProject(token: string, projectId: string): Promise<VercelProject> {
  return vFetch(token, `/v9/projects/${projectId}`);
}

// ─── 部署 ─────────────────────────────────────────────────────────────────────

export interface VercelDeployment {
  uid: string;
  name: string;
  url: string;
  state: 'BUILDING' | 'ERROR' | 'INITIALIZING' | 'QUEUED' | 'READY' | 'CANCELED';
  createdAt: number;
  target: 'production' | 'staging' | null;
}

export async function listDeployments(
  token: string,
  options?: { projectId?: string; limit?: number; target?: 'production' | 'staging' },
): Promise<{ deployments: VercelDeployment[] }> {
  const params = new URLSearchParams({ limit: String(options?.limit ?? 10) });
  if (options?.projectId) params.set('projectId', options.projectId);
  if (options?.target) params.set('target', options.target);
  return vFetch(token, `/v6/deployments?${params}`);
}

export async function getDeployment(
  token: string,
  deploymentId: string,
): Promise<VercelDeployment> {
  return vFetch(token, `/v13/deployments/${deploymentId}`);
}

// ─── 环境变量 ─────────────────────────────────────────────────────────────────

export interface VercelEnvVar {
  id: string;
  key: string;
  value: string;
  target: string[];
  type: 'plain' | 'secret' | 'encrypted';
}

export async function listEnvVars(
  token: string,
  projectId: string,
): Promise<{ envs: VercelEnvVar[] }> {
  return vFetch(token, `/v9/projects/${projectId}/env`);
}

export async function upsertEnvVar(
  token: string,
  projectId: string,
  key: string,
  value: string,
  target: string[] = ['production', 'preview', 'development'],
): Promise<VercelEnvVar> {
  return vFetch(token, `/v10/projects/${projectId}/env`, {
    method: 'POST',
    body: JSON.stringify({ key, value, target, type: 'plain' }),
  });
}

// ─── 域名 ─────────────────────────────────────────────────────────────────────

export interface VercelDomain {
  name: string;
  apexName: string;
  verified: boolean;
  redirect?: string;
}

export async function listDomains(
  token: string,
  projectId: string,
): Promise<{ domains: VercelDomain[] }> {
  return vFetch(token, `/v9/projects/${projectId}/domains`);
}
