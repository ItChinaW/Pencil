# Pencil M4 — Release Engineering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 自动化版本发布、PR 预览部署、对外可用的开源治理材料。

**Architecture:** 单 workflow（release-please）+ dashboard 级 Cloudflare Pages 集成（零 workflow 代码）+ 一组治理 markdown 文件 + README 重写。

**Tech Stack adds:** 无 npm 依赖；只引入 GitHub Actions + GitHub native 治理特性。

**Reference:** spec `docs/superpowers/specs/2026-05-06-pencil-m4-design.md`，前置 M3 已合并。

---

## File Structure

```
.github/workflows/release.yml                NEW
release-please-config.json                   NEW
.release-please-manifest.json                NEW
.github/ISSUE_TEMPLATE/bug_report.yml        NEW
.github/ISSUE_TEMPLATE/feature_request.yml   NEW
.github/ISSUE_TEMPLATE/config.yml            NEW
.github/PULL_REQUEST_TEMPLATE.md             NEW
CONTRIBUTING.md                              NEW
SECURITY.md                                  NEW
CODE_OF_CONDUCT.md                           NEW (fetched verbatim)
README.md                                    REWRITE
```

无源码改动。

---

## Task 1: release-please workflow + config

**Files:**

- Create: `.github/workflows/release.yml`, `release-please-config.json`, `.release-please-manifest.json`

- [ ] **Step 1: workflow**

`.github/workflows/release.yml`:

```yaml
name: release

on:
  push:
    branches: [master]

permissions:
  contents: write
  pull-requests: write

jobs:
  release-please:
    runs-on: ubuntu-latest
    steps:
      - uses: googleapis/release-please-action@v4
        with:
          config-file: release-please-config.json
          manifest-file: .release-please-manifest.json
```

- [ ] **Step 2: config**

`release-please-config.json`:

```json
{
  "release-type": "node",
  "include-component-in-tag": false,
  "bump-minor-pre-major": true,
  "packages": {
    ".": {
      "changelog-sections": [
        { "type": "feat", "section": "Features" },
        { "type": "fix", "section": "Bug Fixes" },
        { "type": "perf", "section": "Performance" },
        { "type": "refactor", "section": "Refactor" },
        { "type": "docs", "section": "Documentation" },
        { "type": "chore", "hidden": true },
        { "type": "test", "hidden": true },
        { "type": "ci", "hidden": true },
        { "type": "build", "hidden": true },
        { "type": "style", "hidden": true }
      ]
    }
  }
}
```

`.release-please-manifest.json`:

```json
{ ".": "0.1.0" }
```

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/release.yml release-please-config.json .release-please-manifest.json
git commit -m "ci: add release-please workflow"
```

---

## Task 2: Issue / PR templates

**Files:**

- Create: `.github/ISSUE_TEMPLATE/bug_report.yml`, `.github/ISSUE_TEMPLATE/feature_request.yml`, `.github/ISSUE_TEMPLATE/config.yml`, `.github/PULL_REQUEST_TEMPLATE.md`

- [ ] **Step 1: bug_report.yml**

```yaml
name: Bug report
description: Report a bug to help us improve Pencil
title: '[Bug] '
labels: ['bug']
body:
  - type: textarea
    id: repro
    attributes:
      label: Steps to reproduce
      placeholder: |
        1. Go to ...
        2. Click ...
        3. See error
    validations:
      required: true
  - type: textarea
    id: expected
    attributes:
      label: Expected behavior
    validations:
      required: true
  - type: textarea
    id: actual
    attributes:
      label: Actual behavior
    validations:
      required: true
  - type: input
    id: provider
    attributes:
      label: Provider / Model
      placeholder: e.g. OpenAI / gpt-4o-mini
  - type: input
    id: env
    attributes:
      label: Browser / OS
      placeholder: e.g. Chrome 120 / macOS 14
  - type: textarea
    id: console
    attributes:
      label: Console errors
      render: shell
```

- [ ] **Step 2: feature_request.yml**

```yaml
name: Feature request
description: Suggest a feature for Pencil
title: '[Feature] '
labels: ['enhancement']
body:
  - type: textarea
    id: motivation
    attributes:
      label: Motivation
      description: What problem does this solve?
    validations:
      required: true
  - type: textarea
    id: proposal
    attributes:
      label: Proposal
    validations:
      required: true
  - type: textarea
    id: alternatives
    attributes:
      label: Alternatives considered
```

- [ ] **Step 3: config.yml**

```yaml
blank_issues_enabled: false
contact_links:
  - name: Security vulnerability
    url: https://github.com/ItChinaW/Pencil/security/advisories/new
    about: Please report security issues privately, not via public issues.
```

- [ ] **Step 4: PR template**

`.github/PULL_REQUEST_TEMPLATE.md`:

```markdown
## Summary

<!-- One or two bullets describing what changed and why. -->

## Test plan

- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test`
- [ ] `pnpm build`
- [ ] Manual verification (describe):

## Related issues

<!-- e.g. Closes #123 -->
```

- [ ] **Step 5: Commit**

```bash
git add .github/ISSUE_TEMPLATE/ .github/PULL_REQUEST_TEMPLATE.md
git commit -m "chore: add issue and PR templates"
```

---

## Task 3: SECURITY.md

**Files:**

- Create: `SECURITY.md`

- [ ] **Step 1: Create**

```markdown
# Security Policy

## Supported versions

We support the latest released version on the `master` branch. Security fixes are released as patch versions (`0.x.Y`).

## Reporting a vulnerability

Please report vulnerabilities **privately** via GitHub Security Advisories:

→ <https://github.com/ItChinaW/Pencil/security/advisories/new>

Do **not** open a public issue for a security report.

We aim to acknowledge reports within 72 hours and provide a remediation timeline within one week. After a fix is released, we will publish an advisory crediting the reporter (unless anonymity is requested).

## Scope

In scope:

- The Pencil web application (this repository)
- Build / release pipeline (`.github/workflows/`)

Out of scope:

- Third-party AI provider APIs (report to the respective vendor)
- User-supplied API keys leaked by the user themselves
```

- [ ] **Step 2: Commit**

```bash
git add SECURITY.md
git commit -m "docs: add security policy"
```

---

## Task 4: CODE_OF_CONDUCT.md (Contributor Covenant)

**Files:**

- Create: `CODE_OF_CONDUCT.md`

The Contributor Covenant v2.1 is published under CC-BY-4.0 and explicitly designed to be adopted verbatim by projects. We fetch the official text rather than hand-typing it.

- [ ] **Step 1: Fetch official text**

Run from repo root:

```bash
curl -fsSL https://www.contributor-covenant.org/version/2/1/code_of_conduct.txt -o CODE_OF_CONDUCT.md
```

- [ ] **Step 2: Replace the placeholder enforcement contact**

Open `CODE_OF_CONDUCT.md`. The official text contains a placeholder line for enforcement contact (an email "[INSERT CONTACT METHOD]" or similar). Replace that placeholder with:

```
GitHub Security Advisories: https://github.com/ItChinaW/Pencil/security/advisories/new
```

Verify the CC-BY-4.0 attribution footer at the bottom is preserved.

- [ ] **Step 3: Commit**

```bash
git add CODE_OF_CONDUCT.md
git commit -m "docs: adopt Contributor Covenant v2.1"
```

---

## Task 5: CONTRIBUTING.md

**Files:**

- Create: `CONTRIBUTING.md`

- [ ] **Step 1: Create**

````markdown
# Contributing to Pencil

Thanks for your interest in contributing! Pencil is a frontend-only multi-model AI chat app, and we welcome bug reports, feature ideas, and pull requests.

## Prerequisites

- Node.js ≥ 20
- pnpm ≥ 9 (`corepack enable && corepack prepare pnpm@latest --activate`)

## Local setup

```bash
git clone https://github.com/ItChinaW/Pencil.git
cd Pencil
pnpm install
pnpm dev
```
````

Open <http://localhost:3000>. Then visit `/settings` to configure at least one provider.

## Branch naming

- `feat/<short-name>` — new feature
- `fix/<short-name>` — bug fix
- `docs/<short-name>` — docs only
- `chore/<short-name>` — tooling, deps, refactor without behavior change

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/) (enforced by commitlint). Common types:

- `feat:` — new user-facing feature → triggers minor version bump
- `fix:` — bug fix → triggers patch version bump
- `docs:`, `chore:`, `test:`, `ci:`, `refactor:`, `perf:`, `style:`, `build:`

Breaking changes: append `!` (e.g. `feat!: rename API`) or include a `BREAKING CHANGE:` footer.

## Pre-PR checklist

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

All four must pass. Husky runs typecheck + tests on `pre-push`.

## Tests

- Unit tests live next to source: `foo.ts` → `foo.test.ts`
- Fixtures (SSE bodies, etc.) live in `tests/fixtures/`
- We use Vitest + Testing Library + MSW (Node mode for streaming tests via `// @vitest-environment node`)

## Pull requests

- Open from a fork or a feature branch
- One logical change per PR
- Fill in the PR template (Summary / Test plan / Related issues)
- **You'll automatically get a Cloudflare Pages preview URL** in a PR comment — try your change there before requesting review

## Architecture & design docs

Specs and plans live in `docs/superpowers/`. If you're proposing a non-trivial feature, write a brief spec there first and link it in your issue.

## Code of Conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). By participating, you agree to abide by it.

````

- [ ] **Step 2: Commit**

```bash
git add CONTRIBUTING.md
git commit -m "docs: add contributing guide"
````

---

## Task 6: README rewrite

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Replace entire content**

````markdown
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
````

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

````

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: rewrite README with quick start and roadmap"
````

---

## Task 7: Cloudflare Pages dashboard setup (manual, by user)

**This is not a code task.** It is a one-time manual setup.

- [ ] **Step 1: User instructions**

Tell the user to:

1. Visit <https://dash.cloudflare.com/> → Workers & Pages → Create → Pages → Connect to Git
2. Select the `ItChinaW/Pencil` repository
3. Configure:
   - Production branch: `master`
   - Build command: `pnpm install --frozen-lockfile && pnpm build`
   - Build output directory: `out`
   - Environment variables (Build): `NODE_VERSION=20`
4. Save and Deploy
5. Confirm: open a draft PR after this is set up; Cloudflare should comment with a preview URL within ~3 minutes.

- [ ] **Step 2: Update README badge after URL is known**

Once the production URL is known (e.g. `https://pencil-xxx.pages.dev` or a custom domain), add a badge to the README near the License/CI badges:

```markdown
[![Cloudflare Pages](https://img.shields.io/badge/preview-Cloudflare_Pages-orange)](https://pencil-xxx.pages.dev)
```

- [ ] **Step 3: Commit (after badge added)**

```bash
git add README.md
git commit -m "docs: add Cloudflare Pages badge"
```

---

## Task 8: Manual acceptance

Run after all the above are merged into master.

- [ ] After the next push to master, check that the `release` workflow succeeded
- [ ] Confirm release-please opened a PR titled `chore: release X.Y.Z`
- [ ] Confirm the PR's `CHANGELOG.md` lists feat / fix entries from M2 / M3 / M4
- [ ] Merge the release PR; confirm a `vX.Y.Z` tag and matching GitHub Release appear
- [ ] Open a throwaway PR (e.g. doc typo); confirm Cloudflare Pages comments a preview URL
- [ ] On the GitHub repo "About" panel, confirm "Code of conduct" badge shows
- [ ] In Security tab, confirm "Report a vulnerability" is available
- [ ] On "New issue" page, confirm only Bug / Feature templates are offered (no blank)
- [ ] Open a sample issue using each template; confirm fields render correctly

---

## Done — M4 Definition of Complete

- ✅ 7 code tasks committed
- ✅ release-please workflow live and producing release PRs
- ✅ Cloudflare Pages connected and commenting on PRs
- ✅ README, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT live
- ✅ Issue / PR templates active
- ✅ All manual acceptance items pass

When done, hand off to **M5 plan writing**（导出 / 导入 zip）.
