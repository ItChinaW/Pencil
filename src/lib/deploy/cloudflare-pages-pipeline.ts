import type {
  CloudflareAccount,
  CloudflarePagesDeployment,
  CloudflarePagesProject,
  PagesProjectCreateInput,
} from '@/lib/connectors/cloudflare-pages-api';
import {
  BuildFailedError,
  BuildTimeoutError,
  GitHubAppNotInstalledError,
  MissingTokenError,
  NoCloudflareAccountError,
  ProjectNameConflictError,
  RepoNotFoundError,
} from './errors';
import type { BuildStageName, BuildStageStatus, DeployEvent, DeployResult } from './events';

export interface DeployInput {
  owner: string;
  repo: string;
  branch?: string;
  projectName?: string;
  /** Optional explicit Cloudflare account ID. Default: first account. */
  accountId?: string;
}

export interface GithubRepoFacts {
  id: number;
  name: string;
  owner: { login: string };
  default_branch: string;
}

export interface DeployDeps {
  getCloudflareToken: () => Promise<string | null | undefined>;
  getGithubToken: () => Promise<string | null | undefined>;
  listAccounts: (token: string) => Promise<CloudflareAccount[]>;
  getRepo: (token: string, owner: string, repo: string) => Promise<GithubRepoFacts>;
  getProject: (
    token: string,
    accountId: string,
    projectName: string,
  ) => Promise<CloudflarePagesProject>;
  createProject: (token: string, input: PagesProjectCreateInput) => Promise<CloudflarePagesProject>;
  createDeployment: (
    token: string,
    accountId: string,
    projectName: string,
    branch?: string,
  ) => Promise<CloudflarePagesDeployment>;
  getDeployment: (
    token: string,
    accountId: string,
    projectName: string,
    deploymentId: string,
  ) => Promise<CloudflarePagesDeployment>;
  getDeploymentLogs: (
    token: string,
    accountId: string,
    projectName: string,
    deploymentId: string,
  ) => Promise<{ data?: Array<{ ts?: string; line?: string }> }>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

const POLL_INTERVAL_MS = 5_000;
const MAX_POLLS = 60;
const TERMINAL_OK = new Set(['success']);
const TERMINAL_BAD = new Set(['failure', 'canceled']);

function sanitizeProjectName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 58);
}

function isNotFound(e: unknown): boolean {
  if (typeof e !== 'object' || e === null) return false;
  const r = e as { status?: number; httpStatus?: number; message?: string };
  return r.status === 404 || r.httpStatus === 404 || /not[\s_]?found/i.test(r.message ?? '');
}

function looksLikeGithubAppNotInstalled(message: string): boolean {
  return /(install.*cloudflare|cloudflare pages app|repo .*permission|repository .*not found)/i.test(
    message,
  );
}

export async function runDeployment(
  input: DeployInput,
  deps: DeployDeps,
  onEvent: (e: DeployEvent) => void,
): Promise<DeployResult> {
  type WithoutAt<T> = T extends unknown ? Omit<T, 'at'> : never;
  const emit = (e: WithoutAt<DeployEvent>) => onEvent({ ...e, at: deps.now() } as DeployEvent);

  const cfToken = await deps.getCloudflareToken();
  if (!cfToken) throw new MissingTokenError('cloudflare');
  const ghToken = await deps.getGithubToken();
  if (!ghToken) throw new MissingTokenError('github');

  const accounts = await deps.listAccounts(cfToken);
  if (!accounts.length) throw new NoCloudflareAccountError();
  const accountId = input.accountId ?? accounts[0].id;
  emit({ kind: 'phase', phase: 'resolve_account', message: `已选 account: ${accounts[0].name}` });

  let repo: GithubRepoFacts;
  try {
    repo = await deps.getRepo(ghToken, input.owner, input.repo);
  } catch (e) {
    if (isNotFound(e)) throw new RepoNotFoundError(input.owner, input.repo);
    throw e;
  }
  const branch = input.branch ?? repo.default_branch;
  emit({
    kind: 'phase',
    phase: 'resolve_repo',
    message: `仓库 ${input.owner}/${input.repo}#${branch} (id=${repo.id})`,
  });

  const projectName = input.projectName ?? sanitizeProjectName(input.repo);
  let project: CloudflarePagesProject | null = null;
  try {
    project = await deps.getProject(cfToken, accountId, projectName);
  } catch (e) {
    if (!isNotFound(e)) throw e;
  }

  if (project) {
    const src = project.source?.config;
    const sameRepo =
      src?.owner?.toLowerCase() === input.owner.toLowerCase() &&
      src?.repo_name?.toLowerCase() === input.repo.toLowerCase();
    if (!sameRepo) {
      throw new ProjectNameConflictError(projectName, {
        owner: src?.owner,
        repo: src?.repo_name,
      });
    }
    emit({
      kind: 'phase',
      phase: 'find_or_create_project',
      message: `已存在项目 ${projectName}`,
    });
  } else {
    try {
      project = await deps.createProject(cfToken, {
        accountId,
        name: projectName,
        productionBranch: branch,
        githubOwner: input.owner,
        githubRepoName: input.repo,
        githubRepoId: repo.id,
      });
    } catch (e) {
      const msg = (e as Error).message ?? '';
      if (looksLikeGithubAppNotInstalled(msg)) {
        throw new GitHubAppNotInstalledError(
          accountId,
          'https://github.com/apps/cloudflare-pages/installations/new',
        );
      }
      throw e;
    }
    emit({
      kind: 'phase',
      phase: 'find_or_create_project',
      message: `已创建项目 ${projectName}，绑定 ${input.owner}/${input.repo}#${branch}`,
    });
  }

  const deployment = await deps.createDeployment(cfToken, accountId, projectName, branch);
  emit({
    kind: 'phase',
    phase: 'trigger_build',
    message: `已触发 deployment ${deployment.id}`,
  });

  emit({ kind: 'phase', phase: 'wait_build', message: '正在构建…' });
  let last: CloudflarePagesDeployment = deployment;
  for (let i = 0; i < MAX_POLLS; i++) {
    await deps.sleep(POLL_INTERVAL_MS);
    last = await deps.getDeployment(cfToken, accountId, projectName, deployment.id);
    const stage = last.latest_stage;
    if (stage) {
      emit({
        kind: 'build_stage',
        stage: stage.name as BuildStageName,
        status: stage.status as BuildStageStatus,
        deploymentId: deployment.id,
      });
      if (TERMINAL_OK.has(stage.status) && stage.name === 'deploy') break;
      if (TERMINAL_BAD.has(stage.status)) {
        let logsExcerpt: string | undefined;
        try {
          const logs = await deps.getDeploymentLogs(cfToken, accountId, projectName, deployment.id);
          const lines = (logs.data ?? []).map((l) => l.line ?? '').filter(Boolean);
          const tail = lines.slice(-20);
          const truncated = lines.length - tail.length;
          logsExcerpt =
            (truncated > 0 ? `[…${truncated} lines truncated]\n` : '') + tail.join('\n');
        } catch {
          /* logs are best-effort */
        }
        throw new BuildFailedError(deployment.id, stage.name, logsExcerpt);
      }
    }
    if (i === MAX_POLLS - 1) throw new BuildTimeoutError(deployment.id);
  }

  const url = last.url ?? `https://${projectName}.pages.dev`;
  emit({ kind: 'phase', phase: 'finalize', message: `完成 → ${url}` });
  return {
    url,
    projectName,
    deploymentId: deployment.id,
    environment: last.environment ?? 'production',
  };
}
