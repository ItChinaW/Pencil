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
