# Cloudflare MCP OAuth 接入设计

**日期**：2026-05-07
**分支**：`feat/m4-release-engineering`
**作者**：Claude + wangkai

## 背景

当前 Cloudflare connector 使用手动填写的 API Token（`authMode: 'token'`）+ 直接调用 `api.cloudflare.com` REST 端点。本设计用 **OAuth 2.1 (PKCE) + RFC 7591 动态客户端注册** 接入 Cloudflare 官方远程 MCP 服务器（首期：`bindings.mcp.cloudflare.com`），并把"远程 MCP server"做成与具体 connector 解耦的能力层，便于将来扩展到 Observability、DNS Analytics 等其它官方 MCP server。

参考截图中 `bindings.mcp.cloudflare.com/oauth/authorize` 显示的授权页是本期接入目标。

## 目标 / 非目标

**目标：**

1. Cloudflare connector 切换到 OAuth + MCP 协议；删除现有 REST 调用与硬编码工具表。
2. OAuth 客户端、MCP 客户端、token 持久化做成"按 server 配置"的通用模块。
3. 加新 MCP server 应当只是在 registry 增加一行 + 在 connector 列表加一项，不改协议层代码。
4. 与现有 GitHub / Vercel connector 互不影响。

**非目标（YAGNI，本期不做）：**

- 通用"Add MCP Server"入口（用户粘贴 URL 接入任意 server）。
- 一个 connector 关联多个 MCP server 的子列表 UI。
- MCP Resources / Prompts（仅做 Tools）。
- 旧 API Token 数据自动迁移（不可转换，让用户重连）。

## 架构

### 模块结构

```
src/lib/mcp/
├── server-registry.ts    # MCP server 配置表
├── oauth-client.ts       # OAuth 2.1 PKCE + RFC 7591 DCR（通用）
├── mcp-client.ts         # 最小化 Streamable HTTP MCP 客户端
└── token-store.ts        # 持久化 mcpServerTokens

src/app/auth/mcp/callback/page.tsx   # 通用 OAuth 回调页
```

### 改动现有文件

| 文件                                                 | 改动                                                                                                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `src/store/useConnectorStore.ts`                     | Cloudflare 改 `authMode: 'oauth'`；新增 `startMcpOAuth` / `refreshMcpTools`；hydrate 时一并读 mcpServerTokens；disconnect 时清对应条目 |
| `src/lib/tools/executor.ts`                          | 删除 Cloudflare 分支；新增 `mcp__<serverId>__<toolName>` 前缀的统一路由                                                                |
| `src/components/connectors/ConnectorDetailModal.tsx` | Cloudflare 走 oauth 分支（与 Vercel 同款 popup + phase 文案）；新增"刷新工具列表"按钮                                                  |
| `src/lib/connectors/cloudflare-api.ts`               | **删除**                                                                                                                               |
| `src/lib/tools/cloudflare-tools.ts`                  | **删除**（工具改运行时拉）                                                                                                             |

### 关键架构原则

MCP server registry 是"配置即扩展点"。第一期 registry 只有一行 `cloudflare-workers-bindings`，但所有协议层代码不假设"只有 Cloudflare"。下一步加 Observability：registry 加一行 + connector 列表加一项 + UI 不改。

## OAuth + MCP 发现/授权流程

```
[用户点击 Cloudflare 卡片 → Connect]
        ↓
[1] registry 取 serverUrl = https://bindings.mcp.cloudflare.com/sse
        ↓
[2] GET <serverUrl 的 origin>/.well-known/oauth-authorization-server
    （注意：拿 serverUrl 的 origin，不是直接拼到 SSE 路径后面。
     例：serverUrl = https://bindings.mcp.cloudflare.com/sse
        → 实际请求 https://bindings.mcp.cloudflare.com/.well-known/...）
    ← { authorization_endpoint, token_endpoint, registration_endpoint, ... }
        ↓
[3] token-store 中是否已有该 server 的 clientId？
    ├─ 没有 → POST registration_endpoint  { redirect_uris, client_name: 'Pencil' }
    │         ← { client_id, client_secret? }，写入 token-store
    └─ 有   → 复用
        ↓
[4] 生成 PKCE { verifier, challenge }；state = base64({ serverId, nonce })
    sessionStorage 暂存 { state → { verifier, serverId } }
        ↓
[5] window.open(authorize_endpoint?
        client_id=<step3>
        &redirect_uri=<origin>/auth/mcp/callback/
        &response_type=code
        &code_challenge=<challenge>&code_challenge_method=S256
        &state=<state>
        &scope=<registry 中可选>)
        ↓ (Cloudflare 显示授权页 → 用户 Approve)
[6] 重定向到 /auth/mcp/callback/?code=...&state=...
    callback 页 postMessage({ type:'mcp-oauth-callback', code, state }, opener.origin)
        ↓
[7] opener 校验 state → 取 verifier + serverId
    POST token_endpoint  grant_type=authorization_code, code, code_verifier, client_id (+secret)
    ← { access_token, refresh_token, expires_in }
    写入 token-store
        ↓
[8] 立即 MCP `initialize` → `tools/list`，缓存 tools 到 token-store
        ↓
[9] connector status → 'connected'，UI 收尾
```

### 关键决策

- **state 编码 serverId**：多 server 共用 `/auth/mcp/callback/`，靠 state 区分回调来源。
- **动态客户端注册 (DCR, RFC 7591)**：第一次连接时自动注册，无需任何 env var / 用户预配置。这是 MCP 规范的标准做法，也是 Cloudflare 授权页能直接显示应用名（`client_name`）的原因。
- **不支持 DCR 的兜底**：本期不做。第一期 Cloudflare 支持 DCR；遇到不支持的再加 registry 手填 client_id 的字段。
- **PKCE verifier 持久化**：sessionStorage（弹窗回来时 opener tab 仍在）。比现 vercel-oauth.ts 的内存方案更可靠，多 server 并发授权也不冲突。

## MCP 协议调用 & 工具路由

### MCP 客户端能力（`mcp-client.ts`，最小集）

```ts
class McpClient {
  constructor(endpoint: string, getAccessToken: () => Promise<string>) {}
  initialize(): Promise<{ serverInfo; capabilities }>;
  listTools(): Promise<McpTool[]>;
  callTool(name: string, args: unknown): Promise<{ content: unknown; isError: boolean }>;
}
```

底层即 **JSON-RPC 2.0 over Streamable HTTP**：每次调用 `POST <endpoint>`，body 是 JSON-RPC 请求，header `Authorization: Bearer <token>` + `Accept: application/json, text/event-stream`。响应可能是单个 JSON 或 SSE 流（取末条）。

**不引入 `@modelcontextprotocol/sdk` 整包**：浏览器环境，整包过大；自写约 150 行可覆盖本期所需。

### 工具命名 & 路由

- MCP server 返回的工具名（如 `accounts_list`）注入 LLM 时统一 prefix 为 `mcp__<serverId>__<toolName>`，例：`mcp__cloudflare-workers-bindings__accounts_list`。
- 双下划线分隔，避开 serverId 中可能含的连字符。
- `executor.ts` 见 `mcp__` 前缀 → 切出 serverId → 从 token-store 取 token+endpoint → 实例化 `McpClient` → `tools/call`。

### 工具数组组装（`useChatStore`）

发请求前拼接：

1. GitHub / Vercel 静态 tools（保持现状）
2. 每个已连接的 MCP server：从 token-store 读缓存 tools，转换为 OpenAI function schema，name 加 `mcp__<serverId>__` 前缀
3. 未连接的 server 不出现

### tools 缓存刷新

- 连接成功时拉一次缓存
- 打开 chat 页面/新建会话时后台刷新（fire-and-forget，失败用旧）
- 用户主动点"刷新工具列表"按钮强制刷新

### Token 自动刷新

`McpClient` 的 `getAccessToken()` 回调内：

- 若 `expiresAt - now < 60s` 且有 `refresh_token` → 走 token endpoint 续期 → 写回 store → 返回新 token
- 续期失败（refresh_token 过期等）→ 抛特定错误，store 标记 disconnected，UI 提示重连
- 全过程对调用方透明

## 数据形态 & UI 改动

### token-store 数据结构

新 settings key `mcpServerTokens`，与现有 `connectorTokens` **完全分开**：

```ts
interface McpServerToken {
  serverId: string;
  endpoint: string; // 冗余存一份，避免 registry 改动后失联
  clientId: string;
  clientSecret?: string; // DCR 返回 confidential client 时才有
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // ms timestamp
  scope?: string;
  connectedAt: number;
  cachedTools?: McpTool[];
  toolsRefreshedAt?: number;
}

// settings: 'mcpServerTokens' → Record<serverId, McpServerToken>
```

### server-registry

```ts
export interface McpServerDef {
  id: string; // 'cloudflare-workers-bindings'
  connectorId: string; // 'cloudflare' — 关联到哪张 connector 卡
  displayName: string;
  serverUrl: string;
  scopes?: string;
}

export const MCP_SERVERS: McpServerDef[] = [
  {
    id: 'cloudflare-workers-bindings',
    connectorId: 'cloudflare',
    displayName: 'Workers Bindings',
    serverUrl: 'https://bindings.mcp.cloudflare.com/sse',
  },
];
```

### useConnectorStore 改动

```ts
// CONNECTOR_DEFS: cloudflare 改 authMode: 'oauth'

// 新增 state
mcpFlowPhase: 'idle' | 'discovering' | 'registering' | 'awaiting-approval'
            | 'exchanging' | 'fetching-tools' | 'error'
mcpFlowError?: string
mcpServerTokens: Record<string, McpServerToken>

// 新增 action
startMcpOAuth(connectorId: string): void
refreshMcpTools(serverId: string): Promise<void>

// disconnect 复用现有，同时清 mcpServerTokens 中对应条目
```

### connector ↔ MCP server 关联

通过 registry 的 `connectorId` 字段。第一期 cloudflare → cloudflare-workers-bindings 一对一。一对多需求出现时再扩 UI（本期不做）。

### UI（ConnectorDetailModal.tsx）

- Cloudflare 走 `authMode === 'oauth'` 分支（已有给 GitHub/Vercel 用，复用）
- 显示 phase 文案：`discovering → registering → awaiting-approval → exchanging → fetching-tools → connected`
- 已连接：`Connected as <serverInfo.name>，已加载 N 个工具` + "刷新工具列表" + "断开连接"
- 错误态显示 `mcpFlowError` + 重试

### executor.ts MCP 分支

```ts
if (name.startsWith('mcp__')) {
  const [, serverId, ...rest] = name.split('__');
  const toolName = rest.join('__');
  const tokenRecord = mcpServerTokens[serverId];
  if (!tokenRecord) throw new Error(`MCP server ${serverId} 未连接`);
  const client = new McpClient(tokenRecord.endpoint, () => ensureFreshToken(serverId));
  result = await client.callTool(toolName, args);
}
```

## 测试 / 风险

### 测试

**单元测试（Vitest）**

1. OAuth 客户端：`discoverMetadata` 成功 / 404 兜底；DCR 注册成功 / 失败；PKCE verifier+challenge 对照 RFC 7636 vector；state 编解码 + 校验；用手写 fetch stub。
2. MCP 客户端：JSON-RPC 请求格式；单 JSON / SSE（取末条）解析；错误响应抛出。
3. Token 刷新：临近过期自动续期；续期失败标记 disconnected。

**手动 E2E（写入 PR test plan）**

- 连接 Cloudflare → 走完截图授权页 → 回调完成 → tools 非空
- chat "list my Cloudflare accounts" → 工具被调用 → 非空返回
- 手动改 expiresAt 触发 refresh → 再调一次工具
- 断开后重连一次（验证 clientId 复用）
- GitHub / Vercel 仍正常（回归）

### 风险（按概率×影响排序）

| #   | 风险                                                                   | 概率  | 应对                                                                                      |
| --- | ---------------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------- |
| 1   | `bindings.mcp.cloudflare.com` 浏览器 CORS 不通                         | 中    | 实施第 1 步先 `OPTIONS` 验证；不通则启用 `/api/mcp/proxy` Next.js route 透传              |
| 2   | DCR 端点要求额外字段（`software_id`、`token_endpoint_auth_method` 等） | 中    | 按 metadata 的 `*_supported` 动态构造请求；E2E 第一次跑暴露                               |
| 3   | SSE 流多消息时"取末条"漏数据                                           | 低-中 | 本期所有 MCP 调用都是单次 req-resp，不订阅推送；如 Cloudflare 强制 SSE 多消息再加完整解析 |
| 4   | Cloudflare 不颁发 refresh_token                                        | 低    | 退化：到期直接断开，UI 文案说明                                                           |
| 5   | 浏览器 popup 被拦截                                                    | 已知  | 沿用 vercel-oauth.ts 现有处理                                                             |

### 数据迁移

旧 `connectorTokens['cloudflare']`（手填 token）首次部署时静默丢弃 + 状态置为 disconnected。不做自动迁移（两套 token 不可转换）。在 PR 描述里提示用户重连。

## 完成标准（DoD）

- 上面手动 E2E 5 项全过
- `pnpm typecheck` + `pnpm lint` + `pnpm test` 全绿
- `cloudflare-api.ts` / `cloudflare-tools.ts` 已删，无死代码
- 在 registry 加一条假数据 server 验证：无需改 OAuth / MCP 客户端代码即可进入流程

## 文件清单

**新增**

- `src/lib/mcp/server-registry.ts`
- `src/lib/mcp/oauth-client.ts`
- `src/lib/mcp/mcp-client.ts`
- `src/lib/mcp/token-store.ts`
- `src/app/auth/mcp/callback/page.tsx`
- `src/app/api/mcp/proxy/route.ts`（仅当 CORS 不通时）
- `src/lib/mcp/__tests__/oauth-client.test.ts`
- `src/lib/mcp/__tests__/mcp-client.test.ts`

**修改**

- `src/store/useConnectorStore.ts`
- `src/lib/tools/executor.ts`
- `src/components/connectors/ConnectorDetailModal.tsx`
- `src/store/useChatStore.ts`（tools 数组组装）

**删除**

- `src/lib/connectors/cloudflare-api.ts`
- `src/lib/tools/cloudflare-tools.ts`
