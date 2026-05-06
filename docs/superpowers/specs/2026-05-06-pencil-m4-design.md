# Pencil M4 — Release Engineering Design

**Goal:** 把 M3 后的 walking-skeleton 升级为可对外宣布的开源项目：自动化版本发布、PR 预览部署、完整的 README / 贡献文档 / 治理模板。

**Scope:**

1. release-please workflow（自动 changelog + tag + GitHub Release）
2. Cloudflare Pages 预览（dashboard Git Integration，零 workflow 代码）
3. README 重写（Quick Start + Roadmap）
4. CONTRIBUTING / SECURITY / Code of Conduct
5. Issue / PR 模板

**Out of scope (deferred to M5):**

- 导出 / 导入 zip 功能
- 暗色主题
- PWA / 离线
- 文档站（Docusaurus / Nextra）

---

## 1. 自动 release（release-please）

### Workflow

`.github/workflows/release.yml`：

- 触发：`push` 到 `master`
- Job：`googleapis/release-please-action@v4`
- 权限：`contents: write`、`pull-requests: write`
- 行为：
  - 解析自上次 release 以来的 conventional commits
  - 维护一个常开的 "chore: release vX.Y.Z" PR：自动更新 `CHANGELOG.md` 与 `package.json#version`
  - merge 该 PR → 自动打 git tag + 创建 GitHub Release（body = 该版本的 changelog）

### 配置

`release-please-config.json`：

- `release-type: node`
- `include-component-in-tag: false`
- `bump-minor-pre-major: true`（0.x.y 期间 feat: 触发 minor，breaking 仍触发 minor）
- `changelog-sections`：feat、fix、perf、refactor、docs（可见）；chore、test、ci、build、style（隐藏）

`.release-please-manifest.json`：`{ ".": "0.1.0" }`（首版基线）

### 第一次发布预期

合并所有现存 commit 后，release-please 会建议 → `0.2.0`（M2/M3 都包含 `feat:`）。

---

## 2. Cloudflare Pages 预览

**用户在 Cloudflare dashboard 一次性配置：**

- Connect Git → `ItChinaW/Pencil`
- Production branch: `master`
- Build command: `pnpm install --frozen-lockfile && pnpm build`
- Build output: `out`
- Node version: `20` 或 `22`
- 环境变量：空

**自动行为：**

- 每个 PR 自动生成 `<hash>.pencil-xxx.pages.dev` 预览 URL，CF 会在 PR 评论
- push 到 `master` 自动部署 production

**仓库内代码改动：** 仅在 README badge + CONTRIBUTING 提一句。**不写 workflow**。

---

## 3. README 重写

新结构（替换现有 README.md）：

```
# Pencil
> 一句话定位 + 截图占位
[License] [CI] [Cloudflare Pages]

## ✨ Features
（沿用 M3 列表）

## 🚀 Quick Start
1. git clone
2. pnpm install
3. pnpm dev → 打开 localhost:3000 → /settings 配置 Provider

## 🤖 支持的 Provider
（沿用 M2 表格）

## 🛠️ Tech Stack
Next 15 (static export) / TypeScript strict / Tailwind / Zustand / Dexie / Vitest

## 💻 Development
- pnpm dev / build / test / typecheck / lint
- 测试覆盖率：目前 53 用例 / 17 文件

## 🏗️ Architecture
一段总览 + 链接到 docs/superpowers/specs/

## 🗺️ Roadmap
- ✅ M1 Walking Skeleton
- ✅ M2 Providers & Rendering
- ✅ M3 UX Polish
- 🚧 M4 Release Engineering（当前）
- ⏳ M5 Export / Import zip

## 🤝 Contributing
→ CONTRIBUTING.md

## 🔒 Security
→ SECURITY.md

## 📄 License
Apache-2.0
```

不引入 emoji 风格依赖；标题里少量 emoji 允许。

---

## 4. 治理材料

### CONTRIBUTING.md

- 环境要求：Node ≥ 20，pnpm ≥ 9
- Setup：clone → install → dev
- 分支命名：`feat/...`、`fix/...`、`docs/...`、`chore/...`
- 提交规范：Conventional Commits（已被 commitlint 强制）；常用 type 简表
- PR 流程：fork → 分支 → 写代码 + 测试 → push → 开 PR；PR 自动获得 Cloudflare 预览
- 提交前自检：`pnpm typecheck && pnpm lint && pnpm test`
- 测试约定：单测放在 sibling `*.test.ts`，fixture 放 `tests/fixtures/`
- 设计文档位置：`docs/superpowers/`

### SECURITY.md

- 支持版本：`master` 与最近一个 release
- 报告：通过 GitHub Security Advisory（"Report a vulnerability"）；不要在 issue 里公开
- 响应：尽量 72 小时内首次回复

### CODE_OF_CONDUCT.md

逐字采用 Contributor Covenant v2.1（CC-BY-4.0，标准做法），enforcement contact 字段填 GitHub Security Advisory 同样的入口。

### Issue / PR 模板

`.github/ISSUE_TEMPLATE/bug_report.yml`（YAML form 形式比 markdown 体验好）：

- title prefix `[Bug]`
- 字段：复现步骤、期望、实际、Provider+模型、浏览器+OS、控制台错误

`.github/ISSUE_TEMPLATE/feature_request.yml`：

- title prefix `[Feature]`
- 字段：动机、提议、备选

`.github/ISSUE_TEMPLATE/config.yml`：

- `blank_issues_enabled: false`
- contact links：Security Advisory、Discussions（如果未来开启）

`.github/PULL_REQUEST_TEMPLATE.md`：

- ## Summary
- ## Test plan（checklist）
- ## Related issues

---

## 5. 文件结构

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
CODE_OF_CONDUCT.md                           NEW
README.md                                    REWRITE
```

无 src/ 文件改动。

---

## 6. 验收

- [ ] 一个测试性的 commit push 到 master 后，release-please 在 24 小时内开 PR（手动触发或等下次 push）
- [ ] 该 PR 包含 CHANGELOG.md（聚合 M2/M3 的 feat:），版本 bump 到 0.2.0
- [ ] merge 该 PR 后自动出现 `v0.2.0` tag 与对应 GitHub Release
- [ ] 一个新开的 PR 收到 Cloudflare Pages 评论，含可访问的预览 URL
- [ ] 在 GitHub repo 页 "About" 区域可见 Code of Conduct 徽标
- [ ] "Report a vulnerability" 入口可用（在 Security 标签页）
- [ ] 用 GitHub UI 新建 issue 时只显示两个模板（无 blank）

---

## 7. 风险

- **release-please 与 Husky/commitlint 配合**：commit 必须严格遵守 conventional commits，否则 release-please 跳过它。我们已经强制了 commitlint，所以低风险。
- **Code of Conduct 模板**：Contributor Covenant 是 CC-BY-4.0，逐字采用并保留 attribution 即合法。
- **Cloudflare Pages build 时长**：免费层每月 500 次 build，纯静态构建 ~2 min，足够。
- **首次 release-please PR 可能很大**（聚合 M1/M2/M3 全部 feat:）。这是一次性事件，正常现象。
