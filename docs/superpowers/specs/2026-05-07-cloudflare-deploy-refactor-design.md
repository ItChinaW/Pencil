# Cloudflare Pages 部署重构

**Date**: 2026-05-07
**Status**: Draft → 待用户确认 → 进入 writing-plans

## 背景

当前 Pencil 的"AI 帮我部署到 Cloudflare Pages"流程不可靠：

- LLM 被丢一堆 MCP Cloudflare API 工具，自己拼"列账户 → 找项目 → 连仓库 → 触发部署 → 轮询 → 取 URL"链路。
- DeepSeek v4-pro 在多轮工具链中容易"嘴炮"——只输出"我接下来要调用 X"的文字，不发 `tool_call`。
- `useChatStore.ts` 里的事后守卫只能在轮次结束后判断"模型没调 cloudflare-api MCP"或"buffer 里没 pages.dev URL"，把消息标错，但没法解决根因。
- 结果是用户截图里看到的"对话戛然而止"或"部署没有完成"红字。

## 目标

把"部署到 Cloudflare Pages"做成一个**确定性管线**：

1. LLM 只负责从对话提取参数，调用一次高阶工具。
2. 应用代码（不是 LLM）负责所有 Cloudflare/GitHub API 编排。
3. 进度通过结构化事件流回 UI；失败抛结构化错误，UI 渲染对应行动按钮。
4. MCP 路径保留给 ad-hoc Cloudflare 探索（Workers/DNS/KV 等），不再主导部署。

覆盖的场景（一次重构落地，分 3 个 PR）：

- 把已有 GitHub 仓库部署到 Pages
- AI 写代码 + 推到 GitHub（新仓库或现有仓库分支） + 部署
- 查看现有 Pages 项目状态

## 非目标

- 不重写 MCP 子系统。
- 不替换 Vercel 部署路径。
- 不在本期支持复杂的多环境 / 自定义域名 / Workers Functions 配置（仅暴露默认 production 部署）。

## 架构

```
src/lib/deploy/                           ← 新模块，纯 TS，可单测
  ├─ cloudflare-pages-pipeline.ts          ← 部署编排（核心）
  ├─ github-publish.ts                     ← 写文件到 GitHub（新仓库 / 现有仓库分支）
  ├─ errors.ts                             ← 结构化错误类型
  ├─ events.ts                             ← 进度事件类型
  └─ index.ts                              ← 对外只导出 runDeployment / publishAndDeploy

src/lib/tools/deploy-tools.ts             ← 新增 3 个 LLM 工具定义
src/lib/tools/executor.ts                 ← 新增对这 3 个工具的路由
src/store/useChatStore.ts                 ← 接 pipeline 事件流；删除旧的 isDeploymentRequest 守卫
src/components/chat/MessageBubble.tsx     ← 渲染进度事件、失败行动按钮
src/types/index.ts                        ← Message 增加 deployEvents 字段
```

### 关键设计原则

1. **LLM 不编排** — 它只调用一次 `deploy_repo_to_pages` / `create_site_and_deploy` / `inspect_pages_project`。
2. **Pipeline 纯函数化** — `runDeployment(input, deps): AsyncIterable<DeployEvent>`，所有外部依赖通过 `deps` 注入（`fetch`、`getCloudflareToken`、`getGithubToken`、`now`、`sleep`），便于单测。
3. **事件流而非字符串拼接** — 替换当前 buffer 拼 `> 🔧 正在调用工具…` 的脆弱方案。
4. **MCP 与 typed 路径并存** — `mcp__cloudflare-api__pages_*` 工具在 chat 注入时被屏蔽，避免与新工具撞车；其他 Cloudflare MCP 工具保留。

## 工具与数据契约

### 1. `deploy_repo_to_pages`

```ts
input: {
  owner: string;
  repo: string;
  branch?: string;        // 默认取 repo.default_branch
  projectName?: string;   // 默认 sanitize(repo)
}
output: {
  url: string;
  projectName: string;
  deploymentId: string;
  environment: 'production' | 'preview';
}
```

### 2. `create_site_and_deploy`

```ts
input: {
  projectName: string;
  files: Array<{ path: string; content: string }>;
  target:
    | { kind: 'new_repo'; owner: string; name: string; private?: boolean }
    | { kind: 'existing_repo'; owner: string; repo: string; branch: string; commitMessage?: string };
  framework?: 'static' | 'astro' | 'next' | 'react';
}
output: {
  url: string;
  projectName: string;
  repoUrl: string;
  deploymentId: string;
}
```

实现内部分两步：先 `github-publish.ts` commit 文件，再 `cloudflare-pages-pipeline.ts` 部署。任一步失败抛结构化错误，已成功的步骤在错误对象上保留（如仓库已建但部署失败时返回 `repoUrl`，下次直接调 `deploy_repo_to_pages` 继续）。

### 3. `inspect_pages_project` / `list_pages_projects`

只读，复用现有 `cloudflare-pages-api.ts` 的 `getPagesProject` / `listPagesProjects`。

### 进度事件流

```ts
type DeployEvent =
  | {
      kind: 'phase';
      phase:
        | 'resolve_account'
        | 'find_or_create_project'
        | 'link_repo'
        | 'trigger_build'
        | 'wait_build'
        | 'finalize';
      message: string;
    }
  | {
      kind: 'build_stage';
      stage: 'queued' | 'initialize' | 'clone_repo' | 'build' | 'deploy';
      status: 'idle' | 'active' | 'success' | 'failure';
      deploymentId: string;
    }
  | { kind: 'log'; level: 'info' | 'warn'; message: string };
```

ChatStore 订阅，每个事件作为一行 inline 状态写入 `Message.deployEvents`，MessageBubble 渲染折叠卡片。

### 错误类型

```ts
class MissingTokenError extends Error           // connector: 'github' | 'cloudflare'
class RepoNotFoundError extends Error           // owner, repo
class NoCloudflareAccountError extends Error
class GitHubAppNotInstalledError extends Error  // installUrl, accountId
class ProjectNameConflictError extends Error    // existingSource: { owner, repo }
class BuildFailedError extends Error            // deploymentId, failedStage, logsExcerpt
class BuildTimeoutError extends Error           // deploymentId
```

每个错误带 `toJSON()`，在 tool result 里以 `{error: 'kebab_code', ...}` 形式返回给 LLM。UI 拦截已知 code 渲染对应组件（按钮 / 链接）。

## 数据流

### 部署已有仓库时序

1. 用户："把 wangkai/post 部署到 Cloudflare"
2. LLM emit `tool_call: deploy_repo_to_pages({owner:"wangkai", repo:"post"})`
3. `executor.ts` 路由到 `runDeployment()`，订阅其 AsyncIterable
4. Pipeline 顺序执行并 emit 事件：
   - `phase: resolve_account` → "已选 account: my-cf"
   - `phase: find_or_create_project` → "已存在项目 post" 或 "已创建并绑定 wangkai/post#main"
   - `phase: trigger_build` → "已触发 deployment d2f1a3"
   - `build_stage: clone_repo · active`
   - `build_stage: build · active`
   - `build_stage: deploy · success`
   - `phase: finalize`
5. Pipeline resolve → tool result 写入 messages
6. LLM 生成最后总结："已部署。预览：https://post.pages.dev"

### UI 行为

- `Message` 类型新增 `deployEvents?: DeployEvent[]` 字段
- MessageBubble 在文本下方渲染折叠的"部署进度"卡片，最新一行高亮，最终 URL 用可点击 chip 突出
- `GitHubAppNotInstalledError` 时渲染 `[安装 Cloudflare GitHub App]` 按钮，点击打开 `installUrl`
- 安装完用户回到 Pencil 点 "重试部署"，原参数重新触发同一个 tool_call

### 旧守卫移除

`useChatStore.ts:332-358` 三个守卫（`hitRoundLimit`、`isDeploymentRequest + 没调 cloudflare MCP`、`isDeploymentRequest + 没 pages.dev URL`）全部删除。理由：

- Pipeline 要么返回 URL（成功），要么抛结构化错误（失败）—— 状态是确定性的
- 工具调用循环上限提到 20 + 命中上限标错的逻辑保留（防止无限循环），但和部署判断解耦
- 兜底：LLM 回复文字提到"部署"但没调用过 `deploy_repo_to_pages`/`create_site_and_deploy` 时，追加一行轻量提示"模型没实际触发部署"，但不再把消息标 error

### MCP 边界调整

`useChatStore.ts:188-199` MCP 工具注入逻辑加过滤：

```ts
const mcpToolDefs = ... .filter(t => !t.function.name.startsWith('mcp__cloudflare-api__pages_'))
```

只屏蔽 Pages 相关 MCP 工具，其他 Cloudflare MCP 工具（Workers / DNS / KV / R2）继续可用。

## 错误处理矩阵

| 错误来源          | 抛出类型                          | 用户看到                             | LLM tool result                                   |
| ----------------- | --------------------------------- | ------------------------------------ | ------------------------------------------------- |
| 没连 Cloudflare   | `MissingTokenError('cloudflare')` | "请先连接 Cloudflare" + 跳转         | `{error:'missing_token', connector:'cloudflare'}` |
| 没连 GitHub       | `MissingTokenError('github')`     | 同上                                 | 同上                                              |
| 仓库不存在/无权限 | `RepoNotFoundError`               | "仓库 X/Y 不存在或没有权限"          | `{error:'repo_not_found', owner, repo}`           |
| GitHub App 未装   | `GitHubAppNotInstalledError`      | 安装按钮                             | `{error:'github_app_not_installed', installUrl}`  |
| 项目名冲突        | `ProjectNameConflictError`        | 提示已有同名项目，绑的是别的仓库     | `{error:'project_name_conflict', existingSource}` |
| 构建失败          | `BuildFailedError`                | 失败阶段 + 截断日志 + "查看日志"链接 | `{error:'build_failed', stage, logsExcerpt}`      |
| 轮询超时 (>5 min) | `BuildTimeoutError`               | "构建仍在进行" + 项目链接            | `{error:'build_timeout', deploymentId}`           |
| 未知              | `Error` 原样                      | 红字 toast                           | `{error:'unknown', message}`                      |

System prompt 增加少量补充指令，告诉 LLM 拿到 `github_app_not_installed` 时的引导话术、`build_failed` 时的下一步建议。

## 测试策略

### 单元（Vitest）

- `cloudflare-pages-pipeline.test.ts` — mock fetch，覆盖 7 条路径：
  - 项目已存在且 source 匹配 → 直接触发部署
  - 项目已存在但 source 是别的仓库 → 抛 `ProjectNameConflictError`
  - 项目不存在 → 创建 + 触发
  - GitHub App 未装 → 抛 `GitHubAppNotInstalledError`
  - 构建成功（轮询 3 次后 deploy.success）
  - 构建失败（返回 failure）
  - 构建超时（30 次轮询全 active）
- `github-publish.test.ts` — mock GitHub API：新建仓库、现有仓库 commit、路径冲突
- `errors.test.ts` — 错误 `toJSON()` 序列化形态稳定

### 集成（手动）

- 真 token 跑一次"部署 wangkai/post"
- 真 token 跑一次"AI 写 5 个文件 + 新建仓库 + 部署"
- 故意不装 Cloudflare GitHub App 跑一次，验证安装按钮路径

### 不在本期

E2E 自动化、Vercel 路径回归、性能基准。

## 实现分期

**Phase 1 · 部署已有仓库（修复当前主要痛点）**

- `src/lib/deploy/cloudflare-pages-pipeline.ts`、`errors.ts`、`events.ts`
- 工具 `deploy_repo_to_pages` + executor 路由
- ChatStore 接事件流；删除旧 isDeploymentRequest 守卫；MCP Pages 工具过滤
- MessageBubble 进度卡片
- Pipeline 单测全覆盖

**Phase 2 · 查询 + 完善失败 UI**

- 工具 `inspect_pages_project` / `list_pages_projects`
- `GitHubAppNotInstalledError` 安装按钮
- "重试部署" 入口（基于上一次 tool_call 参数）

**Phase 3 · AI 写代码 + push + 部署**

- `src/lib/deploy/github-publish.ts`：新仓库 + 现有仓库 commit
- 工具 `create_site_and_deploy` 接入
- 框架检测（存在 `package.json` → 设构建命令；否则 static）
- `github-publish.test.ts`

每个 phase 独立可发布。Phase 1 完成即修复用户截图里看到的"对话戛然而止"问题。

## 风险与未决项

- **Cloudflare GitHub App 安装回调**：装完没有自动通知机制，依赖用户手动回到 Pencil 点"重试"。可接受。
- **Pages 构建日志**：`BuildFailedError.logsExcerpt` 取 API 返回日志的尾部 20 行；超出时前置 `[…N lines truncated]`。
- **`createPagesDeployment` 在 Git-connected 模式下**：Cloudflare 会在 Git 推送时自动触发，API 显式触发的语义需要确认。Phase 1 实现时若发现 API 不能强制触发，则改成"创建项目即等待自动部署"。

## 关联

- 上次 spec：`2026-05-07-cloudflare-mcp-oauth-design.md`（不冲突，本设计在其之上加 typed 路径）
- 关键现存代码：`src/lib/connectors/cloudflare-pages-api.ts`（typed client，pipeline 直接复用）、`src/lib/tools/deployment-tools.ts`（意图分析器，保留作内部辅助）
