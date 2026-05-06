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
