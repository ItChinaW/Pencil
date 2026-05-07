/**
 * GitHub REST API 封装
 * 使用 Device Flow 获取的 access_token 调用 GitHub API
 */

const BASE = 'https://api.github.com';

async function ghFetch<T>(token: string, path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message ?? `GitHub API error: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

// ─── 用户信息 ─────────────────────────────────────────────────────────────────

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  public_repos: number;
}

export async function getAuthenticatedUser(token: string): Promise<GitHubUser> {
  return ghFetch<GitHubUser>(token, '/user');
}

// ─── 仓库 ─────────────────────────────────────────────────────────────────────

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  stargazers_count: number;
  language: string | null;
  default_branch: string;
  updated_at: string;
  owner: { login: string };
}

export async function listRepos(
  token: string,
  options?: { per_page?: number; sort?: 'updated' | 'pushed' | 'full_name' },
): Promise<GitHubRepo[]> {
  const params = new URLSearchParams({
    per_page: String(options?.per_page ?? 20),
    sort: options?.sort ?? 'updated',
  });
  return ghFetch<GitHubRepo[]>(token, `/user/repos?${params}`);
}

export async function getRepo(token: string, owner: string, repo: string): Promise<GitHubRepo> {
  return ghFetch<GitHubRepo>(token, `/repos/${owner}/${repo}`);
}

// ─── 文件内容 ─────────────────────────────────────────────────────────────────

export async function getFileContent(
  token: string,
  owner: string,
  repo: string,
  path: string,
  ref?: string,
): Promise<string> {
  const query = ref ? `?ref=${encodeURIComponent(ref)}` : '';
  const data = await ghFetch<{ content?: string; encoding?: string }>(
    token,
    `/repos/${owner}/${repo}/contents/${path}${query}`,
  );
  if (data.encoding === 'base64' && data.content) {
    return atob(data.content.replace(/\n/g, ''));
  }
  throw new Error('无法解码文件内容');
}

// ─── Issues ───────────────────────────────────────────────────────────────────

export interface GitHubIssue {
  number: number;
  title: string;
  state: 'open' | 'closed';
  body: string | null;
  user: { login: string };
  created_at: string;
  html_url: string;
}

export async function listIssues(
  token: string,
  owner: string,
  repo: string,
  options?: { state?: 'open' | 'closed' | 'all'; per_page?: number },
): Promise<GitHubIssue[]> {
  const params = new URLSearchParams({
    state: options?.state ?? 'open',
    per_page: String(options?.per_page ?? 10),
  });
  return ghFetch<GitHubIssue[]>(token, `/repos/${owner}/${repo}/issues?${params}`);
}

export async function createIssue(
  token: string,
  owner: string,
  repo: string,
  title: string,
  body?: string,
): Promise<GitHubIssue> {
  return ghFetch<GitHubIssue>(token, `/repos/${owner}/${repo}/issues`, {
    method: 'POST',
    body: JSON.stringify({ title, body }),
  });
}

// ─── Pull Requests ────────────────────────────────────────────────────────────

export interface GitHubPR {
  number: number;
  title: string;
  state: 'open' | 'closed';
  body: string | null;
  user: { login: string };
  head: { ref: string };
  base: { ref: string };
  created_at: string;
  html_url: string;
}

export async function listPullRequests(
  token: string,
  owner: string,
  repo: string,
  options?: { state?: 'open' | 'closed' | 'all'; per_page?: number },
): Promise<GitHubPR[]> {
  const params = new URLSearchParams({
    state: options?.state ?? 'open',
    per_page: String(options?.per_page ?? 10),
  });
  return ghFetch<GitHubPR[]>(token, `/repos/${owner}/${repo}/pulls?${params}`);
}

// ─── 写文件 ───────────────────────────────────────────────────────────────────

/**
 * 创建或更新仓库文件（需要 Contents: Read and write 权限）
 */
export async function upsertFile(
  token: string,
  owner: string,
  repo: string,
  path: string,
  content: string,
  message: string,
  options?: { branch?: string; sha?: string }, // sha 是更新已有文件时必填
): Promise<{ content: { path: string; html_url: string } }> {
  // 先尝试获取现有文件的 sha（如果存在）
  let sha = options?.sha;
  if (!sha) {
    try {
      const existing = await ghFetch<{ sha: string }>(
        token,
        `/repos/${owner}/${repo}/contents/${path}`,
      );
      sha = existing.sha;
    } catch {
      // 文件不存在，创建新文件，sha 留空
    }
  }

  // base64 编码内容
  const encoded = btoa(unescape(encodeURIComponent(content)));

  return ghFetch(token, `/repos/${owner}/${repo}/contents/${path}`, {
    method: 'PUT',
    body: JSON.stringify({
      message,
      content: encoded,
      ...(sha ? { sha } : {}),
      ...(options?.branch ? { branch: options.branch } : {}),
    }),
  });
}
