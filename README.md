# Pencil

> 开源、纯前端、本地优先的多模型 AI 聊天应用。

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

## 状态

正在迭代 **M2 — Providers & Rendering**。详细设计与实施计划：

- 设计：[`docs/superpowers/specs/2026-05-06-pencil-design.md`](docs/superpowers/specs/2026-05-06-pencil-design.md)
- M1 计划：[`docs/superpowers/plans/2026-05-06-pencil-m1-walking-skeleton.md`](docs/superpowers/plans/2026-05-06-pencil-m1-walking-skeleton.md)
- M2 计划：[`docs/superpowers/plans/2026-05-06-pencil-m2-providers-and-rendering.md`](docs/superpowers/plans/2026-05-06-pencil-m2-providers-and-rendering.md)

## 支持的 Provider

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

支持 Markdown / 代码高亮（shiki）/ 数学公式（KaTeX）/ 流式 / 中断 / 重试。

## 开发

```bash
pnpm install
pnpm dev
```

打开 <http://localhost:3000>，会自动跳转到 `/home`。首次访问需进入 `/settings` 配置任意一个 OpenAI 兼容模型的 API Key。

## 安全

API Key 与会话历史仅保存在浏览器 IndexedDB，不会上传任何服务器。请勿在公共电脑上保存 Key。

## License

Apache-2.0
