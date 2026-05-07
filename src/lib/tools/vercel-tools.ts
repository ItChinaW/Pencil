import type { ToolDefinition } from './github-tools';

export const VERCEL_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'vercel_list_projects',
      description: '列出 Vercel 账号下的所有项目。',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: '返回数量，默认 20' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'vercel_list_deployments',
      description: '列出 Vercel 部署记录，可按项目和环境过滤。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: '项目 ID 或名称（可选）' },
          target: {
            type: 'string',
            description: '环境：production 或 staging',
            enum: ['production', 'staging'],
          },
          limit: { type: 'number', description: '返回数量，默认 10' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'vercel_list_env_vars',
      description: '列出 Vercel 项目的环境变量。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: '项目 ID 或名称' },
        },
        required: ['projectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'vercel_upsert_env_var',
      description: '在 Vercel 项目中创建或更新一个环境变量。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: '项目 ID 或名称' },
          key: { type: 'string', description: '环境变量名称，如 DATABASE_URL' },
          value: { type: 'string', description: '环境变量值' },
        },
        required: ['projectId', 'key', 'value'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'vercel_list_domains',
      description: '列出 Vercel 项目绑定的域名。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: '项目 ID 或名称' },
        },
        required: ['projectId'],
      },
    },
  },
];
