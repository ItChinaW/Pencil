# Pencil

> 开源、纯前端、本地优先的多模型 AI 聊天应用。

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

## 状态

正在迭代 **M1 — Walking Skeleton**。详细设计与实施计划：

- 设计：[`docs/superpowers/specs/2026-05-06-pencil-design.md`](docs/superpowers/specs/2026-05-06-pencil-design.md)
- M1 计划：[`docs/superpowers/plans/2026-05-06-pencil-m1-walking-skeleton.md`](docs/superpowers/plans/2026-05-06-pencil-m1-walking-skeleton.md)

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
