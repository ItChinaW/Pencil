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
