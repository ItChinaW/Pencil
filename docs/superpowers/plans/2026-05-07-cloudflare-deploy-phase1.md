# Cloudflare Pages Deploy — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace LLM-orchestrated MCP deploy chain with a deterministic `deploy_repo_to_pages` tool so weak models can no longer drop the deploy mid-stream. After Phase 1, "把 X 仓库部署到 Cloudflare" works end-to-end and shows live build progress.

**Architecture:** New `src/lib/deploy/` module with a pure-TS pipeline that takes a deps object (fetch, token getters, sleep, now). LLM tool calls one function `deploy_repo_to_pages({owner, repo, branch?, projectName?})`. Pipeline emits `DeployEvent`s via callback; ChatStore renders them into the assistant message as a live progress card. Cloudflare API access reuses the existing typed client in `src/lib/connectors/cloudflare-pages-api.ts`. Cloudflare bearer token comes from the existing MCP OAuth token store (`getMcpToken('cloudflare-api')`).

**Tech Stack:** TypeScript, Vitest, Zustand, IndexedDB (Dexie), React, existing `cloudflare-pages-api.ts`.

**Spec:** `docs/superpowers/specs/2026-05-07-cloudflare-deploy-refactor-design.md`

---

## File Structure

**Create**

- `src/lib/deploy/errors.ts` — Error classes with `toJSON()`
- `src/lib/deploy/events.ts` — `DeployEvent` discriminated union
- `src/lib/deploy/cloudflare-pages-pipeline.ts` — `runDeployment(input, deps, onEvent): Promise<DeployResult>`
- `src/lib/deploy/index.ts` — Barrel
- `src/lib/deploy/__tests__/errors.test.ts`
- `src/lib/deploy/__tests__/cloudflare-pages-pipeline.test.ts`
- `src/lib/tools/deploy-tools.ts` — `DEPLOY_TOOLS` array (LLM-facing schema)

**Modify**

- `src/lib/tools/executor.ts` — route `deploy_repo_to_pages` to pipeline; add `onEvent` param to `executeTool`
- `src/lib/connectors/cloudflare-pages-api.ts` — add `getDeployment(...)` helper for polling
- `src/store/useChatStore.ts` — inject `DEPLOY_TOOLS`; filter Cloudflare Pages MCP tools; remove `isDeploymentRequest` guards; thread `onEvent` callback through `executeTool`; persist deployEvents on the assistant message
- `src/types/index.ts` — `Message.deployEvents?: DeployEvent[]`
- `src/lib/db/messages.ts` — accept `deployEvents` in `appendMessage`/`updateMessage`
- `src/components/chat/MessageBubble.tsx` — render deployEvents as a folded progress card with URL chip
- `src/i18n/zh.ts`, `src/i18n/en.ts` — strings for deploy progress and errors (only if these files exist; otherwise inline)

---

## Task 1 — Error classes

**Files:**

- Create: `src/lib/deploy/errors.ts`
- Test: `src/lib/deploy/__tests__/errors.test.ts`

- [ ] **Step 1: Write failing test**

```ts
// src/lib/deploy/__tests__/errors.test.ts
import { describe, expect, it } from 'vitest';
import {
  BuildFailedError,
  BuildTimeoutError,
  GitHubAppNotInstalledError,
  MissingTokenError,
  NoCloudflareAccountError,
  ProjectNameConflictError,
  RepoNotFoundError,
} from '../errors';

describe('deploy errors', () => {
  it('MissingTokenError serialises to a stable JSON shape', () => {
    const err = new MissingTokenError('cloudflare');
    expect(err.toJSON()).toEqual({ error: 'missing_token', connector: 'cloudflare' });
    expect(err.message).toContain('cloudflare');
  });

  it('GitHubAppNotInstalledError preserves installUrl', () => {
    const err = new GitHubAppNotInstalledError(
      'acc-123',
      'https://github.com/apps/cloudflare-pages/installations/new',
    );
    expect(err.toJSON()).toEqual({
      error: 'github_app_not_installed',
      accountId: 'acc-123',
      installUrl: 'https://github.com/apps/cloudflare-pages/installations/new',
    });
  });

  it('ProjectNameConflictError keeps existing source', () => {
    const err = new ProjectNameConflictError('my-site', { owner: 'foo', repo: 'bar' });
    expect(err.toJSON()).toEqual({
      error: 'project_name_conflict',
      projectName: 'my-site',
      existingSource: { owner: 'foo', repo: 'bar' },
    });
  });

  it('BuildFailedError keeps deploymentId, stage, logs', () => {
    const err = new BuildFailedError('d1', 'build', 'last 3 lines\nof output');
    expect(err.toJSON()).toEqual({
      error: 'build_failed',
      deploymentId: 'd1',
      failedStage: 'build',
      logsExcerpt: 'last 3 lines\nof output',
    });
  });

  it('BuildTimeoutError, RepoNotFoundError, NoCloudflareAccountError serialise', () => {
    expect(new BuildTimeoutError('d2').toJSON()).toEqual({
      error: 'build_timeout',
      deploymentId: 'd2',
    });
    expect(new RepoNotFoundError('foo', 'bar').toJSON()).toEqual({
      error: 'repo_not_found',
      owner: 'foo',
      repo: 'bar',
    });
    expect(new NoCloudflareAccountError().toJSON()).toEqual({ error: 'no_cloudflare_account' });
  });
});
```

- [ ] **Step 2: Run test, expect fail**

```bash
npx vitest run src/lib/deploy/__tests__/errors.test.ts
```

Expected: cannot find module `../errors`.

- [ ] **Step 3: Implement**

```ts
// src/lib/deploy/errors.ts
export type DeployErrorCode =
  | 'missing_token'
  | 'no_cloudflare_account'
  | 'repo_not_found'
  | 'github_app_not_installed'
  | 'project_name_conflict'
  | 'build_failed'
  | 'build_timeout'
  | 'unknown';

export interface DeployErrorJSON {
  error: DeployErrorCode;
  [k: string]: unknown;
}

export class MissingTokenError extends Error {
  constructor(public connector: 'github' | 'cloudflare') {
    super(`未连接 ${connector}，请先在连接应用中授权。`);
    this.name = 'MissingTokenError';
  }
  toJSON(): DeployErrorJSON {
    return { error: 'missing_token', connector: this.connector };
  }
}

export class NoCloudflareAccountError extends Error {
  constructor() {
    super('Cloudflare 账户列表为空。');
    this.name = 'NoCloudflareAccountError';
  }
  toJSON(): DeployErrorJSON {
    return { error: 'no_cloudflare_account' };
  }
}

export class RepoNotFoundError extends Error {
  constructor(
    public owner: string,
    public repo: string,
  ) {
    super(`仓库 ${owner}/${repo} 不存在或无访问权限。`);
    this.name = 'RepoNotFoundError';
  }
  toJSON(): DeployErrorJSON {
    return { error: 'repo_not_found', owner: this.owner, repo: this.repo };
  }
}

export class GitHubAppNotInstalledError extends Error {
  constructor(
    public accountId: string,
    public installUrl: string,
  ) {
    super('Cloudflare GitHub App 尚未安装到此仓库的账户。');
    this.name = 'GitHubAppNotInstalledError';
  }
  toJSON(): DeployErrorJSON {
    return {
      error: 'github_app_not_installed',
      accountId: this.accountId,
      installUrl: this.installUrl,
    };
  }
}

export class ProjectNameConflictError extends Error {
  constructor(
    public projectName: string,
    public existingSource: { owner?: string; repo?: string },
  ) {
    super(`Pages 项目 ${projectName} 已存在但绑定的是别的仓库。`);
    this.name = 'ProjectNameConflictError';
  }
  toJSON(): DeployErrorJSON {
    return {
      error: 'project_name_conflict',
      projectName: this.projectName,
      existingSource: this.existingSource,
    };
  }
}

export class BuildFailedError extends Error {
  constructor(
    public deploymentId: string,
    public failedStage: string,
    public logsExcerpt?: string,
  ) {
    super(`Pages 构建失败（阶段 ${failedStage}）。`);
    this.name = 'BuildFailedError';
  }
  toJSON(): DeployErrorJSON {
    return {
      error: 'build_failed',
      deploymentId: this.deploymentId,
      failedStage: this.failedStage,
      ...(this.logsExcerpt ? { logsExcerpt: this.logsExcerpt } : {}),
    };
  }
}

export class BuildTimeoutError extends Error {
  constructor(public deploymentId: string) {
    super('等待构建超时，构建可能仍在进行。');
    this.name = 'BuildTimeoutError';
  }
  toJSON(): DeployErrorJSON {
    return { error: 'build_timeout', deploymentId: this.deploymentId };
  }
}

export function isDeployError(e: unknown): e is { toJSON: () => DeployErrorJSON } {
  return (
    typeof e === 'object' &&
    e !== null &&
    'toJSON' in e &&
    typeof (e as { toJSON: unknown }).toJSON === 'function'
  );
}
```

- [ ] **Step 4: Run test, expect pass**

```bash
npx vitest run src/lib/deploy/__tests__/errors.test.ts
```

Expected: 5 passing.

- [ ] **Step 5: Commit**

```bash
git add src/lib/deploy/errors.ts src/lib/deploy/__tests__/errors.test.ts
git commit -m "feat(deploy): add structured error types for cloudflare pages pipeline"
```

---

## Task 2 — Event types

**Files:**

- Create: `src/lib/deploy/events.ts`

No tests — pure type definitions. The pipeline tests in Task 4 will exercise event emission.

- [ ] **Step 1: Implement**

```ts
// src/lib/deploy/events.ts
export type DeployPhase =
  | 'resolve_account'
  | 'resolve_repo'
  | 'find_or_create_project'
  | 'trigger_build'
  | 'wait_build'
  | 'finalize';

export type BuildStageName = 'queued' | 'initialize' | 'clone_repo' | 'build' | 'deploy';
export type BuildStageStatus = 'idle' | 'active' | 'success' | 'failure' | 'canceled';

export type DeployEvent =
  | { kind: 'phase'; phase: DeployPhase; message: string; at: number }
  | {
      kind: 'build_stage';
      stage: BuildStageName;
      status: BuildStageStatus;
      deploymentId: string;
      at: number;
    }
  | { kind: 'log'; level: 'info' | 'warn'; message: string; at: number };

export interface DeployResult {
  url: string;
  projectName: string;
  deploymentId: string;
  environment: 'production' | 'preview';
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/deploy/events.ts
git commit -m "feat(deploy): add DeployEvent and DeployResult types"
```

---

## Task 3 — Add `getPagesDeployment` helper

We need to poll a single deployment by id. The existing client only has `listPagesDeployments`. Add a single-deployment getter.

**Files:**

- Modify: `src/lib/connectors/cloudflare-pages-api.ts`

- [ ] **Step 1: Append the helper**

Add after `listPagesDeployments`:

```ts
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
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/connectors/cloudflare-pages-api.ts
git commit -m "feat(cf-pages): add single-deployment and logs getters"
```

---

## Task 4 — Pipeline core (TDD, six paths)

**Files:**

- Create: `src/lib/deploy/cloudflare-pages-pipeline.ts`
- Create: `src/lib/deploy/__tests__/cloudflare-pages-pipeline.test.ts`

The pipeline takes pure dependencies via `deps`; tests inject fakes. Each branch is one focused test.

- [ ] **Step 1: Write the full test file (failing)**

```ts
// src/lib/deploy/__tests__/cloudflare-pages-pipeline.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runDeployment } from '../cloudflare-pages-pipeline';
import type { DeployDeps } from '../cloudflare-pages-pipeline';
import {
  BuildFailedError,
  BuildTimeoutError,
  GitHubAppNotInstalledError,
  MissingTokenError,
  NoCloudflareAccountError,
  ProjectNameConflictError,
  RepoNotFoundError,
} from '../errors';
import type { DeployEvent } from '../events';

function makeDeps(overrides: Partial<DeployDeps> = {}): DeployDeps {
  return {
    getCloudflareToken: vi.fn().mockResolvedValue('cf-token'),
    getGithubToken: vi.fn().mockResolvedValue('gh-token'),
    listAccounts: vi.fn().mockResolvedValue([{ id: 'acc-1', name: 'main' }]),
    getRepo: vi.fn().mockResolvedValue({
      id: 99,
      name: 'post',
      owner: { login: 'wangkai' },
      default_branch: 'main',
    }),
    getProject: vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('not found'), { httpStatus: 404 })),
    createProject: vi.fn().mockResolvedValue({
      id: 'p1',
      name: 'post',
      production_branch: 'main',
      source: { type: 'github', config: { owner: 'wangkai', repo_name: 'post' } },
    }),
    createDeployment: vi.fn().mockResolvedValue({
      id: 'd1',
      project_name: 'post',
      environment: 'production',
      latest_stage: { name: 'queued', status: 'idle' },
    }),
    getDeployment: vi
      .fn()
      .mockResolvedValueOnce({
        id: 'd1',
        project_name: 'post',
        environment: 'production',
        latest_stage: { name: 'build', status: 'active' },
      })
      .mockResolvedValueOnce({
        id: 'd1',
        project_name: 'post',
        environment: 'production',
        url: 'https://post.pages.dev',
        latest_stage: { name: 'deploy', status: 'success' },
      }),
    getDeploymentLogs: vi.fn().mockResolvedValue({ data: [] }),
    sleep: vi.fn().mockResolvedValue(undefined),
    now: () => 0,
    ...overrides,
  };
}

describe('runDeployment', () => {
  let events: DeployEvent[];
  let onEvent: (e: DeployEvent) => void;

  beforeEach(() => {
    events = [];
    onEvent = (e) => events.push(e);
  });

  it('happy path: creates project, triggers, polls to success, returns url', async () => {
    const deps = makeDeps();
    const result = await runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent);

    expect(result).toEqual({
      url: 'https://post.pages.dev',
      projectName: 'post',
      deploymentId: 'd1',
      environment: 'production',
    });
    expect(deps.createProject).toHaveBeenCalledWith(
      'cf-token',
      expect.objectContaining({
        accountId: 'acc-1',
        name: 'post',
        productionBranch: 'main',
        githubOwner: 'wangkai',
        githubRepoName: 'post',
        githubRepoId: 99,
      }),
    );
    const phases = events
      .filter((e) => e.kind === 'phase')
      .map((e) => e.kind === 'phase' && e.phase);
    expect(phases).toEqual([
      'resolve_account',
      'resolve_repo',
      'find_or_create_project',
      'trigger_build',
      'wait_build',
      'finalize',
    ]);
  });

  it('throws MissingTokenError when no cloudflare token', async () => {
    const deps = makeDeps({ getCloudflareToken: vi.fn().mockResolvedValue(null) });
    await expect(
      runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent),
    ).rejects.toBeInstanceOf(MissingTokenError);
  });

  it('throws NoCloudflareAccountError when account list empty', async () => {
    const deps = makeDeps({ listAccounts: vi.fn().mockResolvedValue([]) });
    await expect(
      runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent),
    ).rejects.toBeInstanceOf(NoCloudflareAccountError);
  });

  it('throws RepoNotFoundError when github says 404', async () => {
    const deps = makeDeps({
      getRepo: vi.fn().mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 })),
    });
    await expect(
      runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent),
    ).rejects.toBeInstanceOf(RepoNotFoundError);
  });

  it('reuses existing project when source matches', async () => {
    const deps = makeDeps({
      getProject: vi.fn().mockResolvedValue({
        id: 'p1',
        name: 'post',
        production_branch: 'main',
        source: { type: 'github', config: { owner: 'wangkai', repo_name: 'post' } },
      }),
    });
    await runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent);
    expect(deps.createProject).not.toHaveBeenCalled();
    expect(deps.createDeployment).toHaveBeenCalled();
  });

  it('throws ProjectNameConflictError when existing project bound to other repo', async () => {
    const deps = makeDeps({
      getProject: vi.fn().mockResolvedValue({
        id: 'p1',
        name: 'post',
        production_branch: 'main',
        source: { type: 'github', config: { owner: 'someone', repo_name: 'else' } },
      }),
    });
    await expect(
      runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent),
    ).rejects.toBeInstanceOf(ProjectNameConflictError);
  });

  it('translates cloudflare "github app not installed" error', async () => {
    const deps = makeDeps({
      createProject: vi
        .fn()
        .mockRejectedValue(
          new Error('GitHub repo not found or no permission to install Cloudflare Pages app'),
        ),
    });
    await expect(
      runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent),
    ).rejects.toBeInstanceOf(GitHubAppNotInstalledError);
  });

  it('throws BuildFailedError when stage status is failure', async () => {
    const deps = makeDeps({
      getDeployment: vi.fn().mockResolvedValue({
        id: 'd1',
        project_name: 'post',
        environment: 'production',
        latest_stage: { name: 'build', status: 'failure' },
      }),
      getDeploymentLogs: vi
        .fn()
        .mockResolvedValue({ data: Array.from({ length: 30 }, (_, i) => ({ line: `log ${i}` })) }),
    });
    await expect(
      runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent),
    ).rejects.toMatchObject({
      name: 'BuildFailedError',
      failedStage: 'build',
      logsExcerpt: expect.stringContaining('log 29'),
    });
  });

  it('throws BuildTimeoutError after MAX_POLLS without terminal status', async () => {
    const deps = makeDeps({
      getDeployment: vi.fn().mockResolvedValue({
        id: 'd1',
        project_name: 'post',
        environment: 'production',
        latest_stage: { name: 'build', status: 'active' },
      }),
    });
    await expect(
      runDeployment({ owner: 'wangkai', repo: 'post' }, deps, onEvent),
    ).rejects.toBeInstanceOf(BuildTimeoutError);
  });
});
```

- [ ] **Step 2: Run, expect fail**

```bash
npx vitest run src/lib/deploy/__tests__/cloudflare-pages-pipeline.test.ts
```

Expected: cannot find module `../cloudflare-pages-pipeline`.

- [ ] **Step 3: Implement pipeline**

```ts
// src/lib/deploy/cloudflare-pages-pipeline.ts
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
const MAX_POLLS = 60; // ~5 minutes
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
  const emit = (e: Omit<DeployEvent, 'at'>) => onEvent({ ...(e as DeployEvent), at: deps.now() });

  // 1. Tokens
  const cfToken = await deps.getCloudflareToken();
  if (!cfToken) throw new MissingTokenError('cloudflare');
  const ghToken = await deps.getGithubToken();
  if (!ghToken) throw new MissingTokenError('github');

  // 2. Account
  const accounts = await deps.listAccounts(cfToken);
  if (!accounts.length) throw new NoCloudflareAccountError();
  const accountId = input.accountId ?? accounts[0].id;
  emit({ kind: 'phase', phase: 'resolve_account', message: `已选 account: ${accounts[0].name}` });

  // 3. Repo facts (id + default_branch)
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

  // 4. Project: find or create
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

  // 5. Trigger deployment
  const deployment = await deps.createDeployment(cfToken, accountId, projectName, branch);
  emit({
    kind: 'phase',
    phase: 'trigger_build',
    message: `已触发 deployment ${deployment.id}`,
  });

  // 6. Poll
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

  // 7. Finalize
  const url = last.url ?? `https://${projectName}.pages.dev`;
  emit({ kind: 'phase', phase: 'finalize', message: `完成 → ${url}` });
  return {
    url,
    projectName,
    deploymentId: deployment.id,
    environment: last.environment ?? 'production',
  };
}
```

- [ ] **Step 4: Run tests, expect pass**

```bash
npx vitest run src/lib/deploy/__tests__/cloudflare-pages-pipeline.test.ts
```

Expected: 9 passing.

- [ ] **Step 5: Commit**

```bash
git add src/lib/deploy/cloudflare-pages-pipeline.ts src/lib/deploy/__tests__/cloudflare-pages-pipeline.test.ts src/lib/deploy/events.ts
git commit -m "feat(deploy): deterministic cloudflare pages deployment pipeline"
```

---

## Task 5 — Barrel export

**Files:**

- Create: `src/lib/deploy/index.ts`

- [ ] **Step 1: Implement**

```ts
// src/lib/deploy/index.ts
export { runDeployment } from './cloudflare-pages-pipeline';
export type { DeployDeps, DeployInput, GithubRepoFacts } from './cloudflare-pages-pipeline';
export type {
  DeployEvent,
  DeployResult,
  DeployPhase,
  BuildStageName,
  BuildStageStatus,
} from './events';
export {
  BuildFailedError,
  BuildTimeoutError,
  GitHubAppNotInstalledError,
  MissingTokenError,
  NoCloudflareAccountError,
  ProjectNameConflictError,
  RepoNotFoundError,
  isDeployError,
} from './errors';
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/deploy/index.ts
git commit -m "feat(deploy): barrel export"
```

---

## Task 6 — LLM tool definition

**Files:**

- Create: `src/lib/tools/deploy-tools.ts`

- [ ] **Step 1: Implement**

```ts
// src/lib/tools/deploy-tools.ts
import type { ToolDefinition } from './github-tools';

export const DEPLOY_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'deploy_repo_to_pages',
      description:
        '把指定的 GitHub 仓库部署到 Cloudflare Pages。会自动选择已连接的 Cloudflare 账户、查找或创建同名 Pages 项目、绑定 GitHub 仓库、触发部署并等待完成。完成后返回预览 URL。当用户要求把仓库部署、上线、发布到 Cloudflare 时调用此工具。',
      parameters: {
        type: 'object',
        properties: {
          owner: {
            type: 'string',
            description: 'GitHub 仓库所有者（用户名或组织名），如 "wangkai"',
          },
          repo: {
            type: 'string',
            description: 'GitHub 仓库名，如 "post"',
          },
          branch: {
            type: 'string',
            description: '要部署的分支。不传则使用仓库默认分支',
          },
          projectName: {
            type: 'string',
            description: 'Cloudflare Pages 项目名。不传则用 repo 名 sanitize 后作为项目名',
          },
        },
        required: ['owner', 'repo'],
      },
    },
  },
];
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/tools/deploy-tools.ts
git commit -m "feat(tools): add deploy_repo_to_pages tool definition"
```

---

## Task 7 — Executor wiring with progress callback

**Files:**

- Modify: `src/lib/tools/executor.ts`

The current `executeTool(call, tokens)` returns a single `ToolResult`. Add a third optional parameter `onEvent` that the deploy pipeline can use to stream progress. All other tools ignore it.

- [ ] **Step 1: Update signature and route deploy tool**

Replace the file with:

```ts
/**
 * 工具执行器 — 根据 AI 返回的 tool_call 调用对应的 API
 */
import {
  getAuthenticatedUser,
  listRepos,
  getFileContent,
  getRepo,
  listIssues,
  createIssue,
  listPullRequests,
  upsertFile,
} from '@/lib/connectors/github-api';
import {
  createPagesDeployment,
  createPagesProject,
  getPagesDeployment,
  getPagesDeploymentLogs,
  getPagesProject,
  listCloudflareAccounts,
} from '@/lib/connectors/cloudflare-pages-api';
import type { ToolDefinition } from './github-tools';
import { ensureFreshToken, getToken as getMcpToken } from '@/lib/mcp/token-store';
import { McpClient } from '@/lib/mcp/mcp-client';
import { analyzeWebsiteDeploymentRequest } from './deployment-tools';
import { runDeployment, isDeployError } from '@/lib/deploy';
import type { DeployEvent } from '@/lib/deploy';

export type { ToolDefinition };

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ToolResult {
  tool_call_id: string;
  role: 'tool';
  content: string;
}

export interface ConnectorTokens {
  github?: string;
  gmail?: string;
}

export interface ExecuteToolOptions {
  /** Called by long-running tools (e.g. deploy) to stream progress events. */
  onEvent?: (event: DeployEvent) => void;
}

export async function executeTool(
  call: ToolCall,
  tokens: ConnectorTokens,
  options: ExecuteToolOptions = {},
): Promise<ToolResult> {
  const name = call.function.name;
  let args: Record<string, unknown> = {};
  try {
    args = JSON.parse(call.function.arguments) as Record<string, unknown>;
  } catch {
    return {
      tool_call_id: call.id,
      role: 'tool',
      content: JSON.stringify({ error: '参数解析失败' }),
    };
  }

  try {
    let result: unknown;

    if (name === 'app_analyze_website_deployment_request') {
      result = analyzeWebsiteDeploymentRequest({
        user_request: args.user_request as string | undefined,
        repository_hint: args.repository_hint as string | undefined,
        cloudflare_project_hint: args.cloudflare_project_hint as string | undefined,
      });
    } else if (name === 'deploy_repo_to_pages') {
      result = await runDeployment(
        {
          owner: args.owner as string,
          repo: args.repo as string,
          branch: args.branch as string | undefined,
          projectName: args.projectName as string | undefined,
        },
        {
          getCloudflareToken: async () => {
            const rec = await getMcpToken('cloudflare-api');
            if (!rec) return null;
            return ensureFreshToken('cloudflare-api');
          },
          getGithubToken: async () => tokens.github ?? null,
          listAccounts: listCloudflareAccounts,
          getRepo: (token, owner, repo) => getRepo(token, owner, repo),
          getProject: getPagesProject,
          createProject: createPagesProject,
          createDeployment: createPagesDeployment,
          getDeployment: getPagesDeployment,
          getDeploymentLogs: getPagesDeploymentLogs,
          sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
          now: () => Date.now(),
        },
        options.onEvent ?? (() => {}),
      );
    } else if (name.startsWith('mcp__')) {
      const parts = name.split('__');
      if (parts.length < 3) throw new Error(`MCP 工具名格式错误：${name}`);
      const serverId = parts[1];
      const toolName = parts.slice(2).join('__');
      const record = await getMcpToken(serverId);
      if (!record) throw new Error(`MCP server ${serverId} 未连接`);
      const client = new McpClient(record.endpoint, () => ensureFreshToken(serverId));
      try {
        await client.initialize();
        const callResult = await client.callTool(toolName, args);
        result = callResult.content;
      } finally {
        client.close();
      }
    } else if (name.startsWith('github_')) {
      const token = tokens.github;
      if (!token) throw new Error('GitHub 未连接，请先在连接应用中连接 GitHub');
      switch (name) {
        case 'github_get_user':
          result = await getAuthenticatedUser(token);
          break;
        case 'github_list_repos':
          result = await listRepos(token, { per_page: (args.per_page as number) ?? 20 });
          break;
        case 'github_get_file':
          result = await getFileContent(
            token,
            args.owner as string,
            args.repo as string,
            args.path as string,
            args.ref as string | undefined,
          );
          break;
        case 'github_list_issues':
          result = await listIssues(token, args.owner as string, args.repo as string, {
            state: (args.state as 'open' | 'closed' | 'all') ?? 'open',
            per_page: (args.per_page as number) ?? 10,
          });
          break;
        case 'github_create_issue':
          result = await createIssue(
            token,
            args.owner as string,
            args.repo as string,
            args.title as string,
            args.body as string | undefined,
          );
          break;
        case 'github_list_pull_requests':
          result = await listPullRequests(token, args.owner as string, args.repo as string, {
            state: (args.state as 'open' | 'closed' | 'all') ?? 'open',
            per_page: (args.per_page as number) ?? 10,
          });
          break;
        case 'github_upsert_file':
          result = await upsertFile(
            token,
            args.owner as string,
            args.repo as string,
            args.path as string,
            args.content as string,
            args.message as string,
            { branch: args.branch as string | undefined },
          );
          break;
        default:
          result = { error: `未知 GitHub 工具：${name}` };
      }
    } else if (name.startsWith('gmail_')) {
      result = { error: `Gmail 工具尚未接入执行器：${name}` };
    } else {
      result = { error: `未知工具：${name}` };
    }

    return {
      tool_call_id: call.id,
      role: 'tool',
      content: typeof result === 'string' ? result : JSON.stringify(result, null, 2),
    };
  } catch (e) {
    if (isDeployError(e)) {
      return {
        tool_call_id: call.id,
        role: 'tool',
        content: JSON.stringify(e.toJSON()),
      };
    }
    return {
      tool_call_id: call.id,
      role: 'tool',
      content: JSON.stringify({ error: (e as Error).message }),
    };
  }
}
```

> **Note**: this assumes `getRepo` is exported from `@/lib/connectors/github-api`. Per the grep in plan prep, it is (`getRepo(token, owner, repo): Promise<GitHubRepo>`). If the existing `GitHubRepo` shape doesn't include `id` or `default_branch`, extend it (it should — these are standard GitHub `/repos` fields).

- [ ] **Step 2: Verify type-check**

```bash
npx tsc --noEmit
```

Expected: no errors. If `GitHubRepo` type is missing `id` or `default_branch`, add them in `src/lib/connectors/github-api.ts` to match the actual API response.

- [ ] **Step 3: Commit**

```bash
git add src/lib/tools/executor.ts src/lib/connectors/github-api.ts
git commit -m "feat(tools): wire deploy_repo_to_pages through executor with onEvent stream"
```

---

## Task 8 — Extend Message type to carry deployEvents

**Files:**

- Modify: `src/types/index.ts`
- Modify: `src/lib/db/messages.ts`

- [ ] **Step 1: Add field to Message**

In `src/types/index.ts`, add an import-free reference to a structural shape (we re-import from `@/lib/deploy` would create circular concern; keep the field as `unknown[]` typed via a simple inline interface re-declared, OR import the type — both modules are leaves so import is fine).

Replace the `Message` interface with:

```ts
import type { DeployEvent } from '@/lib/deploy/events';

export interface Message {
  id: string;
  conversationId: string;
  role: Role;
  content: string;
  /** 推理模型返回的 reasoning_content，仅用于续接 API 上下文，不展示给用户 */
  reasoningContent?: string;
  status: MessageStatus;
  errorMessage?: string;
  createdAt: number;
  modelRef?: ModelRef;
  /** Live progress events captured during deploy tool calls. */
  deployEvents?: DeployEvent[];
}
```

- [ ] **Step 2: Update db helpers**

In `src/lib/db/messages.ts`:

```ts
import { v4 as uuid } from 'uuid';
import type { DeployEvent } from '@/lib/deploy/events';
import type { Message, MessageStatus, ModelRef, Role } from '@/types';
import { getDB } from './index';

export async function appendMessage(input: {
  conversationId: string;
  role: Role;
  content: string;
  reasoningContent?: string;
  status: MessageStatus;
  modelRef?: ModelRef;
  errorMessage?: string;
  deployEvents?: DeployEvent[];
}): Promise<Message> {
  const m: Message = {
    id: uuid(),
    conversationId: input.conversationId,
    role: input.role,
    content: input.content,
    reasoningContent: input.reasoningContent,
    status: input.status,
    modelRef: input.modelRef,
    errorMessage: input.errorMessage,
    deployEvents: input.deployEvents,
    createdAt: Date.now(),
  };
  await getDB().messages.add(m);
  return m;
}

export async function listMessages(conversationId: string): Promise<Message[]> {
  return getDB()
    .messages.where('[conversationId+createdAt]')
    .between([conversationId, 0], [conversationId, Number.MAX_SAFE_INTEGER])
    .toArray();
}

export async function updateMessage(
  id: string,
  patch: Partial<
    Pick<Message, 'content' | 'reasoningContent' | 'status' | 'errorMessage' | 'deployEvents'>
  >,
): Promise<void> {
  await getDB().messages.update(id, patch);
}

export async function deleteMessage(id: string): Promise<void> {
  await getDB().messages.delete(id);
}
```

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/types/index.ts src/lib/db/messages.ts
git commit -m "feat(types): persist deployEvents on Message"
```

---

## Task 9 — ChatStore wiring

**Files:**

- Modify: `src/store/useChatStore.ts`

This is the largest single change. Three concerns:

1. Inject `DEPLOY_TOOLS` into the LLM tools list. Filter out `mcp__cloudflare-api__pages_*` MCP tools to prevent collision.
2. Pass an `onEvent` callback into `executeTool` that appends to the streaming message's `deployEvents`.
3. Remove the two `isDeploymentRequest` post-hoc guards (`useChatStore.ts:339-358` in current file). Keep the round-limit guard.

- [ ] **Step 1: Patch imports and tools list**

At top of file, near the other tool imports, add:

```ts
import { DEPLOY_TOOLS } from '@/lib/tools/deploy-tools';
import type { DeployEvent } from '@/lib/deploy';
```

Find this block (around line 188):

```ts
const mcpToolDefs = Object.entries(mcpTokens).flatMap(([serverId, rec]) => {
  if (!getServerById(serverId)) return [];
  return (rec.cachedTools ?? []).map((t) => ({
    type: 'function' as const,
    function: {
      name: `mcp__${serverId}__${t.name}`,
      description: t.description ?? '',
      parameters: t.inputSchema as Record<string, unknown>,
    },
  }));
});
```

Replace with:

```ts
const mcpToolDefs = Object.entries(mcpTokens).flatMap(([serverId, rec]) => {
  if (!getServerById(serverId)) return [];
  return (rec.cachedTools ?? [])
    .filter((t) => !(serverId === 'cloudflare-api' && /^pages[_/]/i.test(t.name)))
    .map((t) => ({
      type: 'function' as const,
      function: {
        name: `mcp__${serverId}__${t.name}`,
        description: t.description ?? '',
        parameters: t.inputSchema as Record<string, unknown>,
      },
    }));
});
```

Then find the `tools` assembly (around line 201):

```ts
const tools =
  preset.adapter === 'openai-compatible'
    ? [...DEPLOYMENT_ASSISTANT_TOOLS, ...(githubToken ? GITHUB_TOOLS : []), ...mcpToolDefs]
    : undefined;
```

Replace with:

```ts
const tools =
  preset.adapter === 'openai-compatible'
    ? [
        ...DEPLOYMENT_ASSISTANT_TOOLS,
        ...DEPLOY_TOOLS,
        ...(githubToken ? GITHUB_TOOLS : []),
        ...mcpToolDefs,
      ]
    : undefined;
```

- [ ] **Step 2: Thread onEvent through executeTool**

Find the `Promise.all(...executeTool(tc, ...))` block (around line 309). Replace with:

```ts
const accumulatedEvents: DeployEvent[] = [];
const onDeployEvent = (e: DeployEvent) => {
  accumulatedEvents.push(e);
  set((s) => ({
    messagesByConv: {
      ...s.messagesByConv,
      [convId!]: (s.messagesByConv[convId!] ?? []).map((m) =>
        m.id === assistantMsg.id ? { ...m, deployEvents: [...(m.deployEvents ?? []), e] } : m,
      ),
    },
  }));
};

const toolResults = await withTimeout(
  Promise.all(
    pendingToolCalls.map((tc) =>
      executeTool(tc, { github: githubToken, gmail: gmailToken }, { onEvent: onDeployEvent }),
    ),
  ),
  TOOL_BATCH_TIMEOUT_MS,
  '工具调用',
);
```

Note: the variable `accumulatedEvents` is unused in Phase 1 outside the closure (the events are written incrementally to message state). Persisting them to DB happens at the end via `updateMessage` — extend that call:

Find the final `await updateMessage(...)` block (around line 360). Replace with:

```ts
const finalEvents = (get().messagesByConv[convId!] ?? []).find(
  (m) => m.id === assistantMsg.id,
)?.deployEvents;

await updateMessage(assistantMsg.id, {
  content: buffer,
  reasoningContent: reasoningBuffer || undefined,
  status: finalStatus,
  errorMessage,
  deployEvents: finalEvents,
});
```

And in the trailing `set((s) => ({...}))` that mirrors message state, include `deployEvents: finalEvents` on the patched message.

- [ ] **Step 3: Remove the two isDeploymentRequest guards**

Delete these two blocks (currently at `useChatStore.ts:339-358`):

```ts
if (
  finalStatus !== 'error' &&
  conversationHasDeploymentIntent &&
  !executedToolNames.some((name) => name.startsWith('mcp__cloudflare-api__'))
) {
  finalStatus = 'error';
  errorMessage = '部署没有完成：模型没有发起 Cloudflare API MCP 工具调用。';
  buffer = ...
}

if (
  finalStatus !== 'error' &&
  conversationHasDeploymentIntent &&
  !hasDeploymentCompletionEvidence(buffer)
) {
  finalStatus = 'error';
  errorMessage = '部署没有完成：没有拿到 Cloudflare Pages 部署成功状态或 pages.dev URL。';
  buffer = ...
}
```

Also delete the now-unused `conversationHasDeploymentIntent`, `isDeploymentRequest`, `hasDeploymentCompletionEvidence` references — keep `isDeploymentRequest` removed entirely (search the file and confirm no other usages remain).

Keep the `hitRoundLimit` guard untouched.

- [ ] **Step 4: Update system prompt to reference the new tool**

Find `ASSISTANT_SYSTEM_PROMPT` (around line 61) and replace the bullets section with:

```
- 用户要求把已有 GitHub 仓库部署、上线、发布到 Cloudflare 时，调用 deploy_repo_to_pages({owner, repo, branch?, projectName?})，应用会自动完成账户选择、项目创建、Git 绑定、构建轮询，并返回 pages.dev URL。
- 工具返回 {error:'github_app_not_installed', installUrl} 时，告诉用户去 installUrl 安装 Cloudflare Pages GitHub App，然后回到此处点击重试。
- 工具返回 {error:'project_name_conflict', existingSource} 时，提示用户改一个 projectName 重试。
- 工具返回 {error:'build_failed', failedStage, logsExcerpt} 时，把 failedStage 和 logsExcerpt 转述给用户，建议下一步。
- GitHub 已连接时可使用 github_* 工具读写仓库。
- Cloudflare API MCP 已连接时可使用 mcp__cloudflare-api__* 工具操作 Pages 之外的 Cloudflare 资源（Workers / DNS / KV / R2）。
- 如果当前模型不能产生 tool_calls，必须明确说明"当前模型没有发起工具调用"，并建议切换到支持 OpenAI function calling 的模型。
```

- [ ] **Step 5: Type-check + run all tests**

```bash
npx tsc --noEmit
npx vitest run
```

Expected: no errors; all existing + new tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/store/useChatStore.ts
git commit -m "feat(chat): route deploys through deterministic pipeline with live events"
```

---

## Task 10 — MessageBubble UI: progress card

**Files:**

- Modify: `src/components/chat/MessageBubble.tsx`

- [ ] **Step 1: Replace the file**

```tsx
'use client';
import { Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { memo, useState } from 'react';
import type { Message } from '@/types';
import type { DeployEvent } from '@/lib/deploy';
import { useChatStore } from '@/store/useChatStore';
import { MarkdownRenderer } from '@/lib/markdown/MarkdownRenderer';
import { useT } from '@/i18n';

function eventLabel(e: DeployEvent): string {
  if (e.kind === 'phase') return e.message;
  if (e.kind === 'build_stage') return `构建 · ${e.stage} · ${e.status}`;
  return e.message;
}

function findFinalUrl(events: DeployEvent[] | undefined): string | null {
  if (!events) return null;
  const finalize = [...events].reverse().find((e) => e.kind === 'phase' && e.phase === 'finalize');
  if (!finalize || finalize.kind !== 'phase') return null;
  const m = /https?:\/\/\S+\.pages\.dev/.exec(finalize.message);
  return m?.[0] ?? null;
}

function DeployProgress({ events }: { events: DeployEvent[] }) {
  const [open, setOpen] = useState(true);
  const url = findFinalUrl(events);
  const lastIdx = events.length - 1;

  return (
    <div className="mt-2 rounded-md border bg-background/60 p-2 text-xs">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between font-medium"
      >
        <span>部署进度（{events.length} 条）</span>
        <span>{open ? '收起' : '展开'}</span>
      </button>
      {open && (
        <ul className="mt-1 space-y-0.5">
          {events.map((e, i) => (
            <li
              key={i}
              className={`truncate ${i === lastIdx ? 'text-foreground' : 'text-muted-foreground'}`}
            >
              {eventLabel(e)}
            </li>
          ))}
        </ul>
      )}
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-xs text-primary-foreground"
        >
          {url} <ExternalLink size={10} />
        </a>
      )}
    </div>
  );
}

export const MessageBubble = memo(function MessageBubble({ msg }: { msg: Message }) {
  const t = useT();
  const isUser = msg.role === 'user';
  const isEmptyAssistantStream =
    msg.role === 'assistant' && msg.status === 'streaming' && msg.content.trim().length === 0;
  const retry = useChatStore((s) => s.retryMessage);
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    await navigator.clipboard.writeText(msg.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`group max-w-[80%] rounded-lg px-3 py-2 text-sm ${
          isUser ? 'bg-primary text-primary-foreground' : 'bg-muted'
        }`}
      >
        {msg.status === 'streaming' || msg.role === 'user' ? (
          <pre
            className={`whitespace-pre-wrap break-words font-sans ${
              isEmptyAssistantStream ? 'text-muted-foreground' : ''
            }`}
          >
            {isEmptyAssistantStream ? '正在等待模型响应…' : msg.content}
            {msg.status === 'streaming' && <span className="ml-0.5 animate-pulse">▌</span>}
          </pre>
        ) : (
          <MarkdownRenderer content={msg.content} />
        )}
        {msg.deployEvents && msg.deployEvents.length > 0 && (
          <DeployProgress events={msg.deployEvents} />
        )}
        {msg.status === 'error' && (
          <p className="mt-1 text-xs text-destructive">
            {t('error.unknown')}：{msg.errorMessage}
          </p>
        )}
        <div className="mt-1 flex gap-2 opacity-0 transition group-hover:opacity-100">
          <button onClick={() => void onCopy()} aria-label={t('common.copy')} className="text-xs">
            <Copy size={12} className="inline" /> {copied ? t('common.copied') : t('common.copy')}
          </button>
          {msg.role === 'assistant' && msg.status === 'error' && (
            <button
              onClick={() => void retry(msg.id)}
              aria-label={t('common.retry')}
              className="text-xs"
            >
              <RefreshCw size={12} className="inline" /> {t('common.retry')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/chat/MessageBubble.tsx
git commit -m "feat(chat): show deploy progress card in assistant bubble"
```

---

## Task 11 — Manual smoke test

No automated test for the end-to-end flow in Phase 1. Run through this checklist before opening a PR.

- [ ] **Step 1: Verify prerequisites in the UI**

1. `npm run dev`
2. Open http://localhost:3001
3. Ensure GitHub connector is connected (token issued via existing flow).
4. Ensure Cloudflare connector is connected via MCP OAuth (existing flow).
5. Pick a test repo you control that's small and static (e.g. a single `index.html`).

- [ ] **Step 2: Happy path**

In a new conversation, send: `把 <your-username>/<your-repo> 部署到 Cloudflare Pages`. Use a model with strong function calling (Claude Sonnet, GPT-4o).

Expected:

- Assistant emits `tool_call: deploy_repo_to_pages` (no preceding "正在搜索 API…" wandering)
- Progress card appears under the assistant bubble within ~5s, showing `resolve_account` → `resolve_repo` → `find_or_create_project` → `trigger_build` → `wait_build` → build_stage events → `finalize`
- Final pages.dev chip is clickable and opens the live site
- Assistant text summary references the URL

- [ ] **Step 3: GitHub App not installed**

Use a repo whose owning account has not installed the Cloudflare Pages GitHub App.

Expected:

- Tool result returns `{error:'github_app_not_installed', installUrl}`
- Assistant guides user to install URL
- Bubble does not display "构建中…" hanging state

- [ ] **Step 4: Repo not found**

Send: `把 nonexistent-owner-xyz/foo 部署到 Cloudflare`.

Expected: tool result `{error:'repo_not_found', owner, repo}`; assistant explains.

- [ ] **Step 5: DeepSeek regression check**

Switch model to DeepSeek v4-pro. Send the same happy-path prompt.

Expected behavior depends on whether DeepSeek emits `tool_calls`:

- If it does: deploy succeeds (this is the win Phase 1 buys us).
- If it doesn't: it replies in plain text. Confirm the bubble does NOT silently end without status — it should either (a) finish normally with the model's text and no progress card, or (b) we accept this as a known model-side limitation. No regression in either case; the old "戛然而止" bug is gone because tool execution is now atomic.

- [ ] **Step 6: Commit any UI tweaks discovered during smoke**

```bash
git status
# if nothing changed, no commit needed
```

---

## Self-Review Notes

- Spec coverage check: Phase 1 covers all "已有仓库 → 部署" flows and the live-progress UI. `inspect_pages_project`, `list_pages_projects`, and `create_site_and_deploy` are explicitly Phase 2/3 — out of scope here.
- Type consistency: `DeployEvent`, `DeployResult`, `DeployDeps`, `runDeployment` names match across all tasks.
- The pipeline test for "GitHub App not installed" uses a regex-based detection on Cloudflare's error string. If smoke testing reveals Cloudflare returns a different message format, tighten the regex inline (one-line fix in Task 4 implementation).
- The polling interval is 5s × 60 = 5 min ceiling. Cloudflare Pages static-site builds normally finish in <60s; small framework projects in <3min. If users hit the timeout regularly in Phase 1, raise `MAX_POLLS` or shorten `POLL_INTERVAL_MS`.

---

## Out of Scope (Phase 2/3)

These are intentionally deferred to keep Phase 1 small and shippable:

- `inspect_pages_project` / `list_pages_projects` tools and UI
- "Install Cloudflare GitHub App" actionable button (Phase 1 surfaces it as plain assistant text via `installUrl`)
- "Retry deploy" UI button (Phase 1 relies on the user re-sending the prompt or copy-pasting)
- `create_site_and_deploy` (AI writes files, pushes to GitHub, then deploys)
- Build log "view full log" link
- Custom build commands / framework auto-detection

Each gets its own plan once Phase 1 lands.
