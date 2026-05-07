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
