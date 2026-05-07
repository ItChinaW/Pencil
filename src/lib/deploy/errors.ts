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
