# Pencil — 设计文档

- **日期**：2026-05-06
- **版本**：v1（MVP）
- **作者**：wangkai
- **状态**：Draft（待评审）

## 1. 项目概览

**Pencil** 是一个开源、纯前端、本地优先的多模型 AI 聊天网站。用户在浏览器内配置各家大模型的 API Key，所有会话历史与凭证保存在本地 IndexedDB，不经过任何后端服务器。

### 1.1 目标

- 提供接近 Manus / ChatGPT 的对话体验
- 支持主流大模型供应商，并允许接入任意 OpenAI 兼容端点
- 严格的本地数据所有权：API Key 与会话仅存在用户浏览器
- 符合开源前端项目工程化规范，易于社区贡献

### 1.2 非目标（v1）

- 不做后端 / 用户系统 / 云同步
- 不做连接器（Connectors，参考 Manus 设置中的 GitHub / Gmail 等）—— 留 v1.1+
- 不做图片 / 文件等多模态输入 —— 留 v1.1
- 不做项目（Project）分组
- 不做 E2E 测试

### 1.3 范围（v1 MVP）

- 多会话历史侧边栏（新建 / 重命名 / 删除）
- 设置页：内置 7 家 provider + 自定义 OpenAI 兼容端点的 Key 配置
- 模型切换（按 provider 分组）
- 流式 SSE 响应、停止生成、错误重试
- Markdown / 代码高亮 / 数学公式渲染
- 浅色 / 深色主题
- 中英双语 i18n
- 响应式布局（桌面 + 移动）

## 2. 技术栈

| 类型 | 选型 |
|---|---|
| 框架 | Next.js 15（App Router，`output: 'export'` 静态导出） |
| 语言 | TypeScript（strict） |
| 样式 | TailwindCSS（CSS 变量 token） |
| 状态 | Zustand |
| HTTP（非流） | axios |
| HTTP（流式） | 原生 `fetch` + `ReadableStream` |
| 时间 | dayjs |
| 图标 | lucide-react |
| 数据库 | Dexie.js |
| Markdown | react-markdown + remark-gfm + remark-math + rehype-katex + shiki |
| i18n | next-intl |
| 主题 | next-themes |
| 包管理器 | pnpm |
| 测试 | Vitest + @testing-library/react + user-event + MSW + happy-dom + fake-indexeddb |

## 3. 架构总览

### 3.1 分层

```
┌──────────────────────────────────────────────┐
│  UI Layer                                    │  React 组件
│  app/ + components/                          │
├──────────────────────────────────────────────┤
│  State Layer (Zustand)                       │  useChatStore / useSettingsStore / useUIStore
├──────────────────────────────────────────────┤
│  Provider Adapter Layer                      │  统一 ChatRequest → AsyncIterable<ChatChunk>
│  lib/providers/                              │
├──────────────────────────────────────────────┤
│  Streaming / Markdown                        │  lib/streaming/ + lib/markdown/
├──────────────────────────────────────────────┤
│  Persistence Layer (Dexie)                   │  conversations / messages / credentials / settings
│  lib/db/                                     │
└──────────────────────────────────────────────┘
```

### 3.2 目录结构

```
src/
  app/
    layout.tsx              # 根布局，挂载 hydration、theme、i18n provider
    page.tsx                # / → 客户端重定向 /home
    home/page.tsx           # /home 主聊天页
    settings/page.tsx       # /settings
  components/
    chat/                   # MessageList / MessageBubble / Composer / ModelPicker
    layout/                 # Sidebar / TopBar / ThemeToggle / LangSwitch
    settings/               # ProviderCard / KeyInput / ModelTable / DangerZone
    ui/                     # 通用原子组件（Button / Input / Dialog / Toast …）
  lib/
    db/                     # Dexie schema + 仓储函数 + credentials 表
    providers/              # 三个适配器 + presets.ts
    streaming/              # parseSSE / parseNDJSON
    markdown/               # MarkdownRenderer 组件 + 配置
  store/                    # useChatStore / useSettingsStore / useUIStore
  i18n/                     # next-intl 配置
  hooks/
  types/
  styles/
messages/
  zh.json
  en.json
tests/
  fixtures/                 # 各 provider 真实 SSE 录制
  integration/
  setup.ts                  # MSW server + fake-indexeddb
docs/
  superpowers/specs/
.github/
  workflows/
  ISSUE_TEMPLATE/
  PULL_REQUEST_TEMPLATE.md
```

### 3.3 路由

| 路径 | 功能 | 说明 |
|---|---|---|
| `/` | 重定向到 `/home` | 客户端 `useEffect` 重定向（静态导出无 server redirect） |
| `/home` | 主聊天页 | 默认入口 |
| `/settings` | 设置页 | 独立路由，含 Providers / 通用 两个 tab |

## 4. 数据模型（IndexedDB / Dexie）

### 4.1 Schema v1

```ts
// db.ts
class PencilDB extends Dexie {
  conversations!: Table<Conversation, string>;
  messages!: Table<Message, string>;
  credentials!: Table<Credential, string>;
  settings!: Table<SettingKV, string>;

  constructor() {
    super('pencil');
    this.version(1).stores({
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, createdAt, [conversationId+createdAt]',
      credentials: 'providerId',
      settings: 'key',
    });
  }
}
```

### 4.2 类型

```ts
type Conversation = {
  id: string;             // uuid
  title: string;
  modelRef: { providerId: string; modelId: string };
  createdAt: number;
  updatedAt: number;
};

type Message = {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: 'streaming' | 'complete' | 'error';
  errorMessage?: string;
  createdAt: number;
  modelRef?: { providerId: string; modelId: string };  // assistant 消息记录所用模型
};

type Credential = {
  providerId: string;     // 主键
  apiKey: string;         // 明文（v1 不加密）
  baseURL?: string;       // 自定义覆盖
  customModels?: { id: string; name: string }[];
  enabled: boolean;
};

type SettingKV =
  | { key: 'selectedModel'; value: { providerId: string; modelId: string } }
  | { key: 'theme'; value: 'light' | 'dark' | 'system' }
  | { key: 'locale'; value: 'zh' | 'en' };
```

### 4.3 关于明文 API Key

v1 在 IndexedDB 中**明文存储** API Key，原因：
1. 浏览器无安全的密钥管理 API；用户密码派生密钥需要每次输入，体验差
2. 用户日后导出整个数据 zip 跨设备使用（v1.1 功能），明文便于直接迁移
3. IndexedDB 同源隔离已是浏览器标准，攻击面是浏览器扩展、XSS 与本地物理访问，加密对这些威胁帮助有限

**风险缓解**：
- README / 设置页明确告知存储方式
- v1.1 导出功能必须给出明确警告，并提供「导出时不包含 Key」开关
- 提供「清空所有数据」一键操作

## 5. Provider 适配器层

### 5.1 统一接口

```ts
type ChatMessage = {
  role: 'user' | 'assistant' | 'system';
  content: string;
};

type ChatRequest = {
  apiKey: string;
  baseURL: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  signal?: AbortSignal;
};

type ChatChunk =
  | { type: 'text'; delta: string }
  | { type: 'done'; usage?: { promptTokens: number; completionTokens: number } }
  | { type: 'error'; message: string; code?: 'auth' | 'rate_limit' | 'network' | 'unknown' };

interface ProviderAdapter {
  id: 'openai-compatible' | 'anthropic' | 'gemini';
  chat(req: ChatRequest): AsyncIterable<ChatChunk>;
}
```

### 5.2 三个适配器

1. **`openaiCompatibleAdapter`** —— `POST {baseURL}/chat/completions`，SSE 解析 `data: {choices: [{delta: {content}}]}`，`data: [DONE]` 终止。覆盖 OpenAI / DeepSeek / 小米 / MiniMax / 智谱 / 自定义。
2. **`anthropicAdapter`** —— `POST {baseURL}/v1/messages`，SSE 事件类型分支：`message_start` / `content_block_start` / `content_block_delta`（取 `delta.text`）/ `message_delta` / `message_stop`。要求浏览器允许 `x-api-key` 头部 + CORS（README 标注限制）。
3. **`geminiAdapter`** —— `POST {baseURL}/v1beta/models/{model}:streamGenerateContent?alt=sse`，按 SSE 解析每个事件 `candidates[0].content.parts[0].text`。

### 5.3 内置预设（`lib/providers/presets.ts`）

```ts
export const PRESETS: ProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    adapter: 'openai-compatible',
    baseURL: 'https://api.openai.com/v1',
    keyURL: 'https://platform.openai.com/api-keys',
    models: [
      { id: 'gpt-4o', name: 'GPT-4o' },
      { id: 'gpt-4o-mini', name: 'GPT-4o mini' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    adapter: 'anthropic',
    baseURL: 'https://api.anthropic.com',
    keyURL: 'https://console.anthropic.com/settings/keys',
    models: [
      { id: 'claude-opus-4-7', name: 'Claude Opus 4.7' },
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
      { id: 'claude-haiku-4-5-20251001', name: 'Claude Haiku 4.5' },
    ],
    notes: 'browser-cors-required',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    adapter: 'gemini',
    baseURL: 'https://generativelanguage.googleapis.com',
    keyURL: 'https://aistudio.google.com/apikey',
    models: [
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    adapter: 'openai-compatible',
    baseURL: 'https://api.deepseek.com/v1',
    keyURL: 'https://platform.deepseek.com/api_keys',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat' },
      { id: 'deepseek-reasoner', name: 'DeepSeek R1' },
    ],
  },
  {
    id: 'xiaomi',
    name: '小米',
    adapter: 'openai-compatible',
    baseURL: 'https://api.xiaomi.com/v1',  // 占位，发布前以官方文档为准
    keyURL: '',
    models: [],
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    adapter: 'openai-compatible',
    baseURL: 'https://api.minimax.chat/v1',
    keyURL: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
    models: [{ id: 'abab6.5s-chat', name: 'abab6.5s' }],
  },
  {
    id: 'zhipu',
    name: '智谱 AI',
    adapter: 'openai-compatible',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    keyURL: 'https://open.bigmodel.cn/usercenter/apikeys',
    models: [
      { id: 'glm-4-plus', name: 'GLM-4 Plus' },
      { id: 'glm-4-flash', name: 'GLM-4 Flash' },
    ],
  },
  {
    id: 'custom',
    name: '自定义',
    adapter: 'openai-compatible',
    baseURL: '',
    keyURL: '',
    models: [],
  },
];
```

> 实现期需在官方文档核对每个 provider 的 baseURL 与最新模型 ID；上述为初稿，PR 中以验证后为准。

## 6. 状态管理

### 6.1 三个 Store

**useSettingsStore**
- state：`providers: Record<providerId, Credential>`、`selectedModel`、`theme`、`locale`
- actions：`setApiKey` / `setBaseURL` / `toggleProvider` / `addCustomModel` / `selectModel` / `setTheme` / `setLocale`

**useChatStore**
- state：`conversations: Conversation[]`、`activeConversationId`、`messagesByConv: Record<string, Message[]>`、`streamingMessageId`
- actions：`createConversation` / `selectConversation`（懒加载消息） / `deleteConversation` / `renameConversation` / `sendMessage` / `stopGeneration` / `retryMessage`

**useUIStore**（不持久化）
- state：`sidebarOpen` / 任意瞬态 UI 状态

### 6.2 持久化中间件

不使用 `zustand/persist` 的 localStorage 适配器。自写 hydration：
- App 启动时在 root provider 一次性从 Dexie 加载 settings → setState
- store action 内部调用 Dexie 仓储函数写回（fire-and-forget，错误用 toast）
- 高频写（流式 delta）只更新内存，`done` 时一次性持久化消息

### 6.3 消息发送数据流

```
sendMessage(text):
  1. assert activeConversation 存在（无则先 create）
  2. 插入 user message（DB + store）
  3. 插入 assistant message，status='streaming'，content=''
  4. 读 selectedModel + 对应 Credential
  5. 通过 presets 找到 adapter
  6. AbortController controller; streamingMessageId = assistantId
  7. for await chunk of adapter.chat({...messages, signal: controller.signal}):
       - text → 累积 content，rAF + 50ms throttle 同步到 store
       - done → status='complete'，flush 写 DB
       - error → status='error'，errorMessage 写入，写 DB
  8. finally: streamingMessageId = null
  9. 若是会话首轮 → 异步生成标题（同模型），失败 fallback 取 user 消息前 20 字
```

### 6.4 错误分类

适配器内将 HTTP 状态码 / fetch 异常归一化为 `ChatChunk.error.code`：
- `auth`：401 / 403
- `rate_limit`：429
- `network`：fetch 抛错或非 2xx 且非以上
- `unknown`：其他

UI 用对应 i18n key 显示 toast；assistant 气泡保留已生成内容并显示「重试」。

## 7. UI 设计

### 7.1 布局

桌面端双栏（侧栏 240px + 主区）；< 768px 侧栏折叠为抽屉，TopBar 出现汉堡按钮。

### 7.2 关键组件

| 组件 | 行为 |
|---|---|
| `Sidebar` | 新建会话、按 `updatedAt` 倒序的会话列表、hover 显示 ⋯ 菜单（重命名 / 删除）、底部「设置」入口 + 语言切换 |
| `TopBar` | 左：`ModelPicker`（按 provider 分组下拉，未配置 key 的 provider 灰显）；右：主题切换 |
| `MessageList` | 自动滚到底部，用户上滑时停止跟随，新消息显示「跳到底部」浮动按钮 |
| `MessageBubble` | user 右对齐，assistant 左对齐+头像；hover 工具栏：复制 / 重试（仅 assistant+error） / 删除；流式期间渲染纯文本 + 闪烁光标，`status==='complete'` 后切 markdown |
| `Composer` | 自适应 textarea（max 200px）；Enter 发送 / Shift+Enter 换行；中文 IME composing 期间屏蔽 Enter；左下显示当前模型 chip；右下发送/停止按钮切换 |
| `EmptyState` | 未配置任何 key 时的引导卡片 → /settings |
| `ProviderCard` | 折叠/展开、Key 输入（password+👁）、baseURL（可选）、模型 chip 列表（可勾选）、`测试连接`、`获取 key` 外链 |
| `DangerZone` | 设置「通用」tab 下，「清空所有会话」「清空所有 Key」「清空全部数据」三个独立确认按钮 |

### 7.3 主题与样式

- 用 Tailwind CSS 变量 token：`--background / --foreground / --primary / --primary-foreground / --muted / --muted-foreground / --border / --accent / --destructive`
- 浅色/深色各一份变量值，`<html data-theme="dark">` 切换
- 通过 next-themes 管理偏好 + 系统跟随
- 组件内永远只用 token，不写具体颜色

### 7.4 图标

lucide-react，固定一组使用：`Send / Square / Plus / Trash / Settings / Sun / Moon / Languages / Copy / Check / RefreshCw / Eye / EyeOff / ChevronDown / Menu / X`。

## 8. 流式管线

### 8.1 SSE 解析

```ts
// lib/streaming/sse.ts
async function* parseSSE(stream: ReadableStream<Uint8Array>): AsyncIterable<{event?: string; data: string}>
```

- TextDecoder 增量解码
- 按 `\n\n` 切事件（buffer 跨 chunk 拼接不完整）
- 每行解析 `field: value`
- 支持 `event:` 行（Anthropic 用）
- 跳过 `:` 注释行

### 8.2 NDJSON 解析（备用）

`parseNDJSON` 按 `\n` 切，逐行 `JSON.parse`，buffer 跨 chunk。

### 8.3 节流与中断

- 流式期间用 `requestAnimationFrame` + 50ms throttle 批量提交 setState
- AbortController 信号传给 fetch；用户点击停止 → `abort()` → stream 自然 return → finally 块 flush 已有内容
- 中断后状态视为 `complete`（不是 error），保留已生成文本

## 9. Markdown 渲染

```
react-markdown
  ├─ remark-gfm        表格、删除线、任务列表
  ├─ remark-math       $...$ / $$...$$
  └─ rehype-katex      渲染数学
```

代码高亮：**shiki**（VSCode 主题，浅深色一致）。

自定义组件：
- `code`：行内 vs 块；块包一层带 `语言标签 + Copy 按钮` 的容器
- `a`：`target="_blank" rel="noopener noreferrer"`
- `img`：限制 max-width

XSS：不启用 `rehype-raw`，所有原始 HTML 转义。

## 10. 国际化

- next-intl
- `messages/zh.json`、`messages/en.json`
- 文案 key 命名空间：`common.*` / `chat.*` / `settings.*` / `errors.*`
- 切换语言通过 `useSettingsStore.locale`，`<html lang>` 动态更新
- CI 中加一个 `pnpm i18n:check` 脚本，确保两个 JSON 的 key 完全对齐

## 11. 测试策略

### 11.1 工具

Vitest + RTL + user-event + MSW + happy-dom + fake-indexeddb。

### 11.2 分层与目标覆盖率

| 层 | 重点 | 行覆盖率 |
|---|---|---|
| `lib/providers/*` | fixture 驱动，覆盖 401 / 429 / 网络错误 / 不完整 SSE / 非法 JSON | ≥ 90% |
| `lib/streaming/*` | 跨 chunk 拼接、UTF-8 多字节、空事件、`[DONE]` | ≥ 90% |
| `lib/db/*` | CRUD、复合索引查询、版本迁移 | ≥ 85% |
| `store/*` | sendMessage 全流程（mock adapter）/ stop / retry / 错误归类 | ≥ 85% |
| 关键组件 | Composer（IME / Enter）、MessageBubble（流式↔完成态）、ModelPicker、ProviderCard | 关键路径 |

全局门槛：≥ 80%，CI 强制。

### 11.3 Fixtures

`tests/fixtures/<provider>/<scenario>.txt`，记录真实录制的 SSE 字节流；适配器测试直接喂这些字节，避免「mock 解析自己的 mock」。

### 11.4 i18n 检查

独立 node 脚本对比 `zh.json` 与 `en.json` key 集合差集，CI 一步。

## 12. 工程化与开源基础设施

### 12.1 工具

- pnpm（lockfile 必交）
- `.nvmrc` 锁 Node 20；CI matrix `[20, 22]`
- ESLint 9 flat config（next/core-web-vitals + typescript-eslint type-checked + tailwindcss + import）
- Prettier 3 + prettier-plugin-tailwindcss
- EditorConfig

### 12.2 Git Hooks（Husky + lint-staged）

- `pre-commit`：lint-staged → eslint --fix + prettier --write
- `commit-msg`：commitlint（Conventional Commits）
- `pre-push`：`pnpm typecheck && pnpm test`

### 12.3 CI（GitHub Actions）

```
.github/workflows/
  ci.yml          # PR + push to main：typecheck / lint / test+coverage→Codecov / build（并行）
  preview.yml     # PR：Vercel preview，bot 评论链接
  release.yml     # main：Changesets release PR；合并后打 tag + GitHub Release
```

### 12.4 Changesets

每个含变更的 PR 跑 `pnpm changeset` 写一行说明；CI 聚合到 CHANGELOG.md，打版本号。

### 12.5 社区文件

```
README.md         # 中文主版（顶部链 README.en.md）
README.en.md
CONTRIBUTING.md   # 开发流程、commit 规范、PR checklist
CODE_OF_CONDUCT.md  # Contributor Covenant 2.1
SECURITY.md       # 漏洞披露邮箱与流程
LICENSE           # 已存在
.github/
  ISSUE_TEMPLATE/
    bug_report.yml
    feature_request.yml
    config.yml
  PULL_REQUEST_TEMPLATE.md
  FUNDING.yml
```

### 12.6 README 大纲

1. Logo + 一行简介 + 徽章（CI / Codecov / License / Stars / Live Demo / pnpm）
2. Demo GIF
3. ✨ Features
4. 🚀 Quick Start
5. 🔧 Configuration（每个 provider 的 key 申请方式）
6. 🛠 Tech Stack
7. 🗺 Roadmap（连接器、图片输入、导出 zip）
8. 🤝 Contributing
9. 📄 License

### 12.7 部署

- 默认 Vercel（含 PR preview）
- README 提供 Cloudflare Pages / Netlify / GitHub Pages 一键按钮（静态导出，三家通用）

### 12.8 安全披露

- README 与设置页明示 API Key 仅存浏览器、不上传服务器
- 浏览器直连 provider 会暴露 key 到 provider 服务器（这是不可避免的，需明示）
- 部分 provider（如 Anthropic）默认禁止浏览器跨域，README 注明限制与解决方案

## 13. 风险与未决项

| 风险 | 缓解 |
|---|---|
| Anthropic / 部分 provider CORS 阻断浏览器直连 | UI 上对相关 provider 标识「需要 CORS 支持」；文档给出代理建议；不阻塞其余 provider |
| IndexedDB 在隐私模式 / 部分浏览器存储被限制 | 启动检测 + 降级 toast 提醒「数据不会被持久化」 |
| 明文 Key 风险 | README 明示；v1.1 加「导出时不含 Key」开关 |
| 各 provider 模型列表与定价快速变化 | presets 仅给当下默认，允许用户自行添加 / 编辑模型 ID |
| 静态导出与 Next.js 某些 feature 不兼容（如 image optimization） | 用 `images.unoptimized: true`；不使用 server actions / RSC fetch |

## 14. 路线图（v1 之后）

- v1.1：图片输入（多模态格式适配 OpenAI / Anthropic / Gemini）
- v1.1：导出 / 导入 zip（含/不含 Key 开关）
- v1.2：Project（项目分组）
- v1.3：连接器（GitHub / Gmail / Calendar 等，需要重新评估纯前端可行性）
- v1.x：Prompt 模板库、对话搜索、消息编辑

## 15. 验收标准（v1）

- [ ] `/` 重定向到 `/home`
- [ ] 新用户首次访问 → 引导到 `/settings` 配置首个 provider
- [ ] 配置任一 provider 后，可在 `/home` 选择模型并完成一轮流式对话
- [ ] 「停止生成」可中断并保留已生成内容
- [ ] 失败消息可一键重试
- [ ] 会话历史持久化跨刷新
- [ ] 浅色 / 深色主题切换生效，刷新保持
- [ ] 中英语言切换生效，刷新保持
- [ ] 移动端（≤ 768px）侧栏抽屉正常
- [ ] 单元测试全局覆盖率 ≥ 80%，CI 全绿
- [ ] README、CONTRIBUTING、CODE_OF_CONDUCT、SECURITY、Issue/PR 模板齐全
- [ ] PR 触发 Vercel preview
