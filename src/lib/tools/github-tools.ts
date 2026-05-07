/**
 * GitHub 工具定义 — OpenAI function calling 格式
 * 这些工具会在 AI 对话时注入，让 AI 可以调用 GitHub API
 */

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const GITHUB_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'github_get_user',
      description: '获取当前已授权的 GitHub 用户信息，包括用户名、姓名、公开仓库数量。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'github_list_repos',
      description: '列出当前用户的 GitHub 仓库列表，按最近更新排序。',
      parameters: {
        type: 'object',
        properties: {
          per_page: {
            type: 'number',
            description: '返回数量，默认 20，最大 100',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'github_get_file',
      description: '读取 GitHub 仓库中某个文件的内容。',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: '仓库所有者（用户名或组织名）' },
          repo: { type: 'string', description: '仓库名称' },
          path: { type: 'string', description: '文件路径，如 src/index.ts' },
          ref: { type: 'string', description: '分支名或 commit SHA，默认为默认分支' },
        },
        required: ['owner', 'repo', 'path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'github_list_issues',
      description: '列出 GitHub 仓库的 Issues。',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: '仓库所有者' },
          repo: { type: 'string', description: '仓库名称' },
          state: {
            type: 'string',
            description: 'Issue 状态',
            enum: ['open', 'closed', 'all'],
          },
          per_page: { type: 'number', description: '返回数量，默认 10' },
        },
        required: ['owner', 'repo'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'github_create_issue',
      description: '在 GitHub 仓库中创建一个新的 Issue。',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: '仓库所有者' },
          repo: { type: 'string', description: '仓库名称' },
          title: { type: 'string', description: 'Issue 标题' },
          body: { type: 'string', description: 'Issue 正文内容（支持 Markdown）' },
        },
        required: ['owner', 'repo', 'title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'github_list_pull_requests',
      description: '列出 GitHub 仓库的 Pull Requests。',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: '仓库所有者' },
          repo: { type: 'string', description: '仓库名称' },
          state: {
            type: 'string',
            description: 'PR 状态',
            enum: ['open', 'closed', 'all'],
          },
          per_page: { type: 'number', description: '返回数量，默认 10' },
        },
        required: ['owner', 'repo'],
      },
    },
  },
];

// 追加写文件工具
GITHUB_TOOLS.push({
  type: 'function',
  function: {
    name: 'github_upsert_file',
    description: '在 GitHub 仓库中创建或更新一个文件。需要仓库已安装 GitHub App 且有写入权限。',
    parameters: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: '仓库所有者' },
        repo: { type: 'string', description: '仓库名称' },
        path: { type: 'string', description: '文件路径，如 README.md 或 src/index.ts' },
        content: { type: 'string', description: '文件完整内容（字符串）' },
        message: { type: 'string', description: 'commit 消息' },
        branch: { type: 'string', description: '目标分支，默认为仓库默认分支' },
      },
      required: ['owner', 'repo', 'path', 'content', 'message'],
    },
  },
});
