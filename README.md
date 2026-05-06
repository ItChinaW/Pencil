# Pencil

> 开源、纯前端、本地优先的多模型 AI 聊天应用。所有 API Key 与会话仅保存在浏览器 IndexedDB。

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/ItChinaW/Pencil/actions/workflows/ci.yml/badge.svg)](https://github.com/ItChinaW/Pencil/actions/workflows/ci.yml)

<!-- TODO: replace with actual screenshot once UI stabilizes -->

## ✨ Features

- 多 Provider 适配（OpenAI / Anthropic / Gemini / DeepSeek / MiniMax / 智谱 / 小米 / 自定义 OpenAI 兼容端点）
- 流式回复 / 中断 / 重试
- Markdown 渲染（shiki 代码高亮、KaTeX 数学公式）
- 中文 / English 一键切换
- 移动端抽屉式布局
- 会话自动标题（点 ✨ 按需生成）
- 错误统一 Toast 提示
- 全本地存储，零服务器

## 🚀 Quick Start

```bash
git clone https://github.com/ItChinaW/Pencil.git
cd Pencil
pnpm install
pnpm dev
```

打开 <http://localhost:3000> → 进入 `/settings` → 添加任意一个 OpenAI 兼容端点（填入 Base URL + API Key + 模型 ID）→ 回到 `/home` 开聊。

## 🤖 支持的 Provider

| Provider      | 协议                         | 备注                                                       |
| ------------- | ---------------------------- | ---------------------------------------------------------- |
| OpenAI        | OpenAI 兼容                  |                                                            |
| Anthropic     | Anthropic Messages API       | 浏览器需 CORS（已自带 dangerous-direct-browser-access 头） |
| Google Gemini | Gemini streamGenerateContent |                                                            |
| DeepSeek      | OpenAI 兼容                  |                                                            |
| MiniMax       | OpenAI 兼容                  |                                                            |
| 智谱 AI       | OpenAI 兼容                  |                                                            |
| 小米          | OpenAI 兼容                  | baseURL 需自行填写                                         |
| 自定义        | OpenAI 兼容                  | 任意端点                                                   |

## 🛠️ Tech Stack

- **Framework**：Next 15（`output: 'export'`，纯静态导出，无 SSR）
- **Language**：TypeScript（strict）
- **Styling**：Tailwind CSS
- **State**：Zustand + Dexie.js（IndexedDB）
- **Markdown**：react-markdown + remark-gfm + remark-math + rehype-katex + shiki
- **Toast**：sonner
- **Test**：Vitest + Testing Library + MSW + fake-indexeddb

## 💻 Development

```bash
pnpm dev          # 启动开发服务器
pnpm test         # 跑单元测试（Vitest）
pnpm typecheck    # tsc --noEmit
pnpm lint         # ESLint
pnpm build        # 静态导出到 out/
```

Husky 已配 `pre-commit`（lint-staged）/ `commit-msg`（commitlint）/ `pre-push`（typecheck + test）。

## 🏗️ Architecture

- **Provider adapter 模式**：所有厂商统一在 `ProviderAdapter` 接口下（`AsyncIterable<ChatChunk>`），支持 OpenAI 兼容、Anthropic、Gemini 三种 wire format
- **客户端持久化**：4 张 Dexie 表（conversations / messages / credentials / settings），无后端
- **Streaming**：原生 `fetch` + `ReadableStream` + `TextDecoder`，处理 UTF-8 跨 chunk 与 SSE 跨 chunk 事件

详细设计与实施计划见 [`docs/superpowers/`](docs/superpowers/)。

## 🗺️ Roadmap

- ✅ M1 Walking Skeleton — OpenAI 兼容、对话、流式、IndexedDB 持久化
- ✅ M2 Providers & Rendering — Anthropic / Gemini 适配，Markdown / 代码 / 公式
- ✅ M3 UX Polish — i18n、移动端抽屉、自动标题
- 🚧 M4 Release Engineering — release-please、Cloudflare Pages 预览、贡献文档（当前）
- ⏳ M5 Export / Import — 会话 + Key 一键打包导出 / 导入

## 🤝 Contributing

PR 与 Issue 都欢迎，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。每个 PR 会自动获得 Cloudflare Pages 预览 URL。

## 🔒 Security

请通过 [GitHub Security Advisory](https://github.com/ItChinaW/Pencil/security/advisories/new) 报告漏洞，详见 [SECURITY.md](SECURITY.md)。

## 📜 License

[Apache-2.0](LICENSE)
