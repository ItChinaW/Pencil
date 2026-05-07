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
