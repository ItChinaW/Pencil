/**
 * 工具执行器 — 根据 AI 返回的 tool_call 调用对应的 API
 */
import {
  getAuthenticatedUser,
  listRepos,
  getFileContent,
  listIssues,
  createIssue,
  listPullRequests,
  upsertFile,
} from '@/lib/connectors/github-api';
import { ensureFreshToken, getToken as getMcpToken } from '@/lib/mcp/token-store';
import { McpClient } from '@/lib/mcp/mcp-client';

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

export interface ToolResult {
  tool_call_id: string;
  role: 'tool';
  content: string;
}

export interface ConnectorTokens {
  github?: string;
}

/**
 * 执行单个工具调用，返回结果字符串（JSON 或错误信息）
 */
export async function executeTool(call: ToolCall, tokens: ConnectorTokens): Promise<ToolResult> {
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

    // ── 远程 MCP 工具 ────────────────────────────────────────────────────────
    if (name.startsWith('mcp__')) {
      const parts = name.split('__');
      // mcp__<serverId>__<toolName...>
      if (parts.length < 3) {
        throw new Error(`MCP 工具名格式错误：${name}`);
      }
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
      // ── GitHub 工具 ──────────────────────────────────────────────────────────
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
    }

    // ── Gmail 工具 ───────────────────────────────────────────────────────────
    else if (name.startsWith('gmail_')) {
      const token = tokens.gmail;
      if (!token) throw new Error('Gmail 未连接，请先在连接应用中连接 Gmail');

      switch (name) {
        case 'gmail_get_profile':
          result = await getGmailProfile(token);
          break;

        case 'gmail_list_messages': {
          const list = await gmailListMessages(token, {
            q: args.q as string | undefined,
            maxResults: (args.maxResults as number) ?? 10,
          });
          // 批量获取摘要信息
          const previews = await Promise.all(
            (list.messages ?? []).slice(0, 10).map(async (ref) => {
              const msg = await getMessage(token, ref.id, 'metadata');
              return {
                id: ref.id,
                from: getHeader(msg.payload, 'from'),
                subject: getHeader(msg.payload, 'subject'),
                date: getHeader(msg.payload, 'date'),
                snippet: msg.snippet,
                unread: msg.labelIds?.includes('UNREAD') ?? false,
              };
            }),
          );
          result = previews;
          break;
        }

        case 'gmail_get_message': {
          const msg = await getMessage(token, args.messageId as string, 'full');
          result = {
            id: msg.id,
            from: getHeader(msg.payload, 'from'),
            to: getHeader(msg.payload, 'to'),
            subject: getHeader(msg.payload, 'subject'),
            date: getHeader(msg.payload, 'date'),
            snippet: msg.snippet,
            body: extractBody(msg.payload).slice(0, 3000), // 限制长度
          };
          break;
        }

        case 'gmail_send_email':
          result = await sendEmail(token, {
            to: args.to as string,
            subject: args.subject as string,
            body: args.body as string,
          });
          break;

        case 'gmail_mark_as_read':
          await markAsRead(token, args.messageId as string);
          result = { success: true, messageId: args.messageId };
          break;

        case 'gmail_archive_message':
          await archiveMessage(token, args.messageId as string);
          result = { success: true, messageId: args.messageId };
          break;

        default:
          result = { error: `未知 Gmail 工具：${name}` };
      }
    } else {
      result = { error: `未知工具：${name}` };
    }

    return {
      tool_call_id: call.id,
      role: 'tool',
      content: typeof result === 'string' ? result : JSON.stringify(result, null, 2),
    };
  } catch (e) {
    return {
      tool_call_id: call.id,
      role: 'tool',
      content: JSON.stringify({ error: (e as Error).message }),
    };
  }
}
