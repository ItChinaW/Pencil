const BASE = 'https://api.cloudflare.com/client/v4';

interface CloudflareEnvelope<T> {
  success: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  messages?: Array<{ code?: number; message?: string }>;
  result: T;
}

async function cfFetch<T>(token: string, path: string, options?: RequestInit): Promise<T> {
  const isFormData = options?.body instanceof FormData;
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(options?.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers ?? {}),
    },
  });

  const payload = (await res.json().catch(() => null)) as CloudflareEnvelope<T> | null;
  if (!res.ok || !payload?.success) {
    const message =
      payload?.errors
        ?.map((e) => e.message)
        .filter(Boolean)
        .join('; ') || `Cloudflare API error: HTTP ${res.status}`;
    throw new Error(message);
  }

  return payload.result;
}

export interface CloudflareAccount {
  id: string;
  name: string;
}

export interface CloudflarePagesProject {
  id: string;
  name: string;
  subdomain?: string;
  domains?: string[];
  production_branch?: string;
  created_on?: string;
  canonical_deployment?: CloudflarePagesDeployment | null;
  source?: {
    type?: 'github' | 'gitlab';
    config?: {
      owner?: string;
      repo_name?: string;
      repo_id?: string;
      production_branch?: string;
      production_deployments_enabled?: boolean;
      preview_deployment_setting?: 'all' | 'none' | 'custom';
    };
  };
}

export interface CloudflarePagesDeployment {
  id: string;
  project_name: string;
  url?: string;
  aliases?: string[];
  environment?: 'preview' | 'production';
  created_on?: string;
  modified_on?: string;
  latest_stage?: {
    name: string;
    status: 'success' | 'idle' | 'active' | 'failure' | 'canceled';
    started_on?: string | null;
    ended_on?: string | null;
  };
}

export interface PagesProjectCreateInput {
  accountId: string;
  name: string;
  productionBranch: string;
  buildCommand?: string;
  destinationDir?: string;
  rootDir?: string;
  githubOwner?: string;
  githubRepoName?: string;
  githubRepoId?: string | number;
}

export async function listCloudflareAccounts(token: string): Promise<CloudflareAccount[]> {
  return cfFetch<CloudflareAccount[]>(token, '/accounts');
}

export async function listPagesProjects(
  token: string,
  accountId: string,
): Promise<CloudflarePagesProject[]> {
  return cfFetch<CloudflarePagesProject[]>(
    token,
    `/accounts/${encodeURIComponent(accountId)}/pages/projects`,
  );
}

export async function getPagesProject(
  token: string,
  accountId: string,
  projectName: string,
): Promise<CloudflarePagesProject> {
  return cfFetch<CloudflarePagesProject>(
    token,
    `/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(projectName)}`,
  );
}

export async function createPagesProject(
  token: string,
  input: PagesProjectCreateInput,
): Promise<CloudflarePagesProject> {
  const buildConfig =
    input.buildCommand || input.destinationDir || input.rootDir
      ? {
          build_command: input.buildCommand ?? '',
          destination_dir: input.destinationDir ?? '',
          root_dir: input.rootDir ?? '',
        }
      : undefined;

  const source =
    input.githubOwner && input.githubRepoName
      ? {
          type: 'github',
          config: {
            owner: input.githubOwner,
            repo_name: input.githubRepoName,
            ...(input.githubRepoId ? { repo_id: String(input.githubRepoId) } : {}),
            production_branch: input.productionBranch,
            production_deployments_enabled: true,
            preview_deployment_setting: 'all',
            pr_comments_enabled: true,
          },
        }
      : undefined;

  return cfFetch<CloudflarePagesProject>(
    token,
    `/accounts/${encodeURIComponent(input.accountId)}/pages/projects`,
    {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        production_branch: input.productionBranch,
        ...(buildConfig ? { build_config: buildConfig } : {}),
        ...(source ? { source } : {}),
      }),
    },
  );
}

export async function createPagesDeployment(
  token: string,
  accountId: string,
  projectName: string,
  branch?: string,
): Promise<CloudflarePagesDeployment> {
  const form = new FormData();
  if (branch) form.set('branch', branch);

  return cfFetch<CloudflarePagesDeployment>(
    token,
    `/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(
      projectName,
    )}/deployments`,
    {
      method: 'POST',
      body: form,
    },
  );
}

export async function listPagesDeployments(
  token: string,
  accountId: string,
  projectName: string,
): Promise<CloudflarePagesDeployment[]> {
  return cfFetch<CloudflarePagesDeployment[]>(
    token,
    `/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(
      projectName,
    )}/deployments`,
  );
}

export async function getPagesDeployment(
  token: string,
  accountId: string,
  projectName: string,
  deploymentId: string,
): Promise<CloudflarePagesDeployment> {
  return cfFetch<CloudflarePagesDeployment>(
    token,
    `/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(
      projectName,
    )}/deployments/${encodeURIComponent(deploymentId)}`,
  );
}

export async function getPagesDeploymentLogs(
  token: string,
  accountId: string,
  projectName: string,
  deploymentId: string,
): Promise<{ data?: Array<{ ts?: string; line?: string }>; total?: number }> {
  return cfFetch(
    token,
    `/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(
      projectName,
    )}/deployments/${encodeURIComponent(deploymentId)}/history/logs`,
  );
}
