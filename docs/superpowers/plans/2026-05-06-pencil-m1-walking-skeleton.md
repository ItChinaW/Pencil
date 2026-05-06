# Pencil M1 — Walking Skeleton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the smallest end-to-end working version of Pencil — user configures one OpenAI-compatible API key, sends a message from `/home`, sees a streamed reply, history persists across reloads.

**Architecture:** Next.js 15 App Router static-exported SPA. Layered: Dexie (persistence) → provider adapters (streaming HTTP) → Zustand stores (state) → React UI. M1 includes only the `openai-compatible` adapter; Anthropic / Gemini / markdown / theme / i18n / polished settings come in M2 & M3.

**Tech Stack:** Next.js 15, React 19, TypeScript (strict), Tailwind CSS, Zustand, Dexie, axios, dayjs, lucide-react, Vitest, @testing-library/react, MSW, happy-dom, fake-indexeddb, pnpm.

**Reference spec:** `docs/superpowers/specs/2026-05-06-pencil-design.md`

**Out of scope for M1 (deferred):**
- Anthropic / Gemini adapters (M2)
- All providers except a single "OpenAI compatible" preset (M2)
- react-markdown / shiki / KaTeX rendering — M1 renders plain text with `whitespace-pre-wrap` (M2)
- Theme toggle (light only in M1; dark in M3)
- i18n (Chinese hard-coded in M1; both locales in M3)
- Mobile responsive polish (M3)
- Auto-generated conversation titles (M3)
- "Test connection" button (M2)
- DangerZone full set (M2)
- Changesets / release workflow / preview workflow (M3)

---

## File Structure (M1)

```
.editorconfig                                NEW
.gitignore                                   MODIFY
.nvmrc                                       NEW
.npmrc                                       NEW
package.json                                 NEW
pnpm-lock.yaml                               GENERATED
tsconfig.json                                NEW
next.config.mjs                              NEW
next-env.d.ts                                GENERATED
postcss.config.mjs                           NEW
tailwind.config.ts                           NEW
eslint.config.mjs                            NEW
.prettierrc.json                             NEW
.prettierignore                              NEW
commitlint.config.mjs                        NEW
.husky/pre-commit                            NEW
.husky/commit-msg                            NEW
.husky/pre-push                              NEW
vitest.config.ts                             NEW
.github/workflows/ci.yml                     NEW
README.md                                    MODIFY

src/
  app/
    layout.tsx                               NEW   root layout, hydrates settings store
    page.tsx                                 NEW   redirects / → /home (client)
    globals.css                              NEW   tailwind directives + token variables
    home/page.tsx                            NEW   chat page
    settings/page.tsx                        NEW   minimal settings page
  components/
    chat/
      MessageList.tsx                        NEW
      MessageBubble.tsx                      NEW
      Composer.tsx                           NEW
      ModelPicker.tsx                        NEW
      EmptyState.tsx                         NEW
    layout/
      Sidebar.tsx                            NEW
      TopBar.tsx                             NEW
    settings/
      ProviderCard.tsx                       NEW
    ui/
      Button.tsx                             NEW
      Input.tsx                              NEW
  lib/
    db/
      schema.ts                              NEW   Dexie class + tables
      conversations.ts                       NEW   repository functions
      messages.ts                            NEW
      credentials.ts                         NEW
      settings.ts                            NEW   KV helpers
      index.ts                               NEW   exports + db singleton
    providers/
      types.ts                               NEW   ChatRequest / ChatChunk / ProviderAdapter
      presets.ts                             NEW   only "openai-compatible" + "custom" entry in M1
      openai-compatible.ts                   NEW
      registry.ts                            NEW   getAdapterByPresetId
    streaming/
      sse.ts                                 NEW   parseSSE async generator
  store/
    useSettingsStore.ts                      NEW
    useChatStore.ts                          NEW
    useUIStore.ts                            NEW
  hooks/
    useHydration.ts                          NEW
  types/
    index.ts                                 NEW

tests/
  setup.ts                                   NEW   fake-indexeddb + MSW
  fixtures/
    openai-compatible/
      simple.txt                             NEW   recorded SSE
      auth-error.json                        NEW
      rate-limit.json                        NEW
  unit/                                      (collocated *.test.ts preferred; this dir for cross-cutting)
```

Test files are collocated next to source as `*.test.ts(x)`.

---

## Task 1: Initialize Next.js project

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.mjs`, `next-env.d.ts`, `.nvmrc`, `.npmrc`, `.gitignore` (modify)

- [ ] **Step 1: Create `.nvmrc`**

```
20
```

- [ ] **Step 2: Create `.npmrc`**

```
auto-install-peers=true
strict-peer-dependencies=false
shamefully-hoist=false
```

- [ ] **Step 3: Create `package.json`**

```json
{
  "name": "pencil",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "typecheck": "tsc --noEmit",
    "lint": "eslint .",
    "format": "prettier --write .",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:coverage": "vitest run --coverage",
    "prepare": "husky"
  },
  "dependencies": {
    "axios": "^1.7.7",
    "dayjs": "^1.11.13",
    "dexie": "^4.0.10",
    "dexie-react-hooks": "^1.1.7",
    "lucide-react": "^0.460.0",
    "next": "^15.0.3",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "uuid": "^11.0.3",
    "zustand": "^5.0.1"
  },
  "devDependencies": {
    "@commitlint/cli": "^19.6.0",
    "@commitlint/config-conventional": "^19.6.0",
    "@testing-library/jest-dom": "^6.6.3",
    "@testing-library/react": "^16.0.1",
    "@testing-library/user-event": "^14.5.2",
    "@types/node": "^22.10.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@types/uuid": "^10.0.0",
    "@typescript-eslint/eslint-plugin": "^8.16.0",
    "@typescript-eslint/parser": "^8.16.0",
    "@vitejs/plugin-react": "^4.3.4",
    "@vitest/coverage-v8": "^2.1.6",
    "autoprefixer": "^10.4.20",
    "eslint": "^9.15.0",
    "eslint-config-next": "^15.0.3",
    "eslint-config-prettier": "^9.1.0",
    "eslint-plugin-tailwindcss": "^3.17.5",
    "fake-indexeddb": "^6.0.0",
    "happy-dom": "^15.11.6",
    "husky": "^9.1.7",
    "lint-staged": "^15.2.10",
    "msw": "^2.6.6",
    "postcss": "^8.4.49",
    "prettier": "^3.4.0",
    "prettier-plugin-tailwindcss": "^0.6.9",
    "tailwindcss": "^3.4.15",
    "typescript": "^5.7.2",
    "vitest": "^2.1.6"
  },
  "lint-staged": {
    "*.{ts,tsx,js,mjs}": ["eslint --fix", "prettier --write"],
    "*.{json,md,css}": ["prettier --write"]
  },
  "engines": {
    "node": ">=20"
  },
  "packageManager": "pnpm@9.12.0"
}
```

- [ ] **Step 4: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": false,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 5: Create `next.config.mjs`**

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
  reactStrictMode: true,
  trailingSlash: true,
};
export default nextConfig;
```

- [ ] **Step 6: Modify `.gitignore`** — append:

```
# Next.js
.next/
out/
next-env.d.ts

# Node
node_modules/

# Test
coverage/

# OS
.DS_Store

# Husky
.husky/_

# IDE (already present in repo)
```

- [ ] **Step 7: Install dependencies**

Run: `pnpm install`
Expected: `pnpm-lock.yaml` created, `node_modules/` populated. No errors.

- [ ] **Step 8: Verify Next.js builds**

Run: `pnpm typecheck`
Expected: PASS (no source files yet, so no errors).

Run: `pnpm dev`
Expected: starts on http://localhost:3000 (404 because no `app/` yet; Ctrl+C to stop).

- [ ] **Step 9: Commit**

```bash
git add .
git commit -m "chore: bootstrap next.js project"
```

---

## Task 2: Tailwind & global CSS tokens

**Files:**
- Create: `tailwind.config.ts`, `postcss.config.mjs`, `src/app/globals.css`

- [ ] **Step 1: Create `postcss.config.mjs`**

```js
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
```

- [ ] **Step 2: Create `tailwind.config.ts`**

```ts
import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        border: 'hsl(var(--border))',
        accent: 'hsl(var(--accent))',
        destructive: 'hsl(var(--destructive))',
      },
      borderRadius: { lg: '0.75rem', md: '0.5rem', sm: '0.25rem' },
    },
  },
  plugins: [],
};

export default config;
```

- [ ] **Step 3: Create `src/app/globals.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --background: 0 0% 100%;
  --foreground: 222 47% 11%;
  --primary: 222 47% 11%;
  --primary-foreground: 0 0% 100%;
  --muted: 210 40% 96%;
  --muted-foreground: 215 16% 47%;
  --border: 214 32% 91%;
  --accent: 210 40% 96%;
  --destructive: 0 84% 60%;
}

html, body { height: 100%; }
body {
  background: hsl(var(--background));
  color: hsl(var(--foreground));
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}
```

- [ ] **Step 4: Commit**

```bash
git add tailwind.config.ts postcss.config.mjs src/app/globals.css
git commit -m "feat: add tailwind config and design tokens"
```

---

## Task 3: ESLint + Prettier

**Files:**
- Create: `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`

- [ ] **Step 1: Create `.editorconfig`**

```
root = true

[*]
indent_style = space
indent_size = 2
end_of_line = lf
charset = utf-8
trim_trailing_whitespace = true
insert_final_newline = true

[*.md]
trim_trailing_whitespace = false
```

- [ ] **Step 2: Create `.prettierrc.json`**

```json
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100,
  "plugins": ["prettier-plugin-tailwindcss"]
}
```

- [ ] **Step 3: Create `.prettierignore`**

```
node_modules
.next
out
coverage
pnpm-lock.yaml
```

- [ ] **Step 4: Create `eslint.config.mjs`**

```js
import { FlatCompat } from '@eslint/eslintrc';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const compat = new FlatCompat({ baseDirectory: __dirname });

export default [
  {
    ignores: ['.next/**', 'out/**', 'coverage/**', 'node_modules/**'],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript', 'prettier'),
  ...compat.config({
    plugins: ['tailwindcss'],
    extends: ['plugin:tailwindcss/recommended'],
    rules: {
      'tailwindcss/no-custom-classname': 'off',
    },
  }),
];
```

> Requires `@eslint/eslintrc`. Add it: `pnpm add -D @eslint/eslintrc`.

- [ ] **Step 5: Run lint to verify config**

Run: `pnpm lint`
Expected: PASS (or tolerable warnings only — no errors).

- [ ] **Step 6: Commit**

```bash
git add .editorconfig .prettierrc.json .prettierignore eslint.config.mjs package.json pnpm-lock.yaml
git commit -m "chore: add eslint and prettier"
```

---

## Task 4: Husky + lint-staged + commitlint

**Files:**
- Create: `commitlint.config.mjs`, `.husky/pre-commit`, `.husky/commit-msg`, `.husky/pre-push`

- [ ] **Step 1: Initialize husky**

Run: `pnpm exec husky init`
Expected: `.husky/` created with default `pre-commit`.

- [ ] **Step 2: Replace `.husky/pre-commit`**

```sh
pnpm exec lint-staged
```

- [ ] **Step 3: Create `.husky/commit-msg`**

```sh
pnpm exec commitlint --edit "$1"
```

- [ ] **Step 4: Create `.husky/pre-push`**

```sh
pnpm typecheck && pnpm test
```

- [ ] **Step 5: Make hooks executable**

Run: `chmod +x .husky/pre-commit .husky/commit-msg .husky/pre-push`

- [ ] **Step 6: Create `commitlint.config.mjs`**

```js
export default { extends: ['@commitlint/config-conventional'] };
```

- [ ] **Step 7: Verify commit hook**

Run: `git commit --allow-empty -m "broken message"`
Expected: FAIL — commitlint rejects.

Run: `git commit --allow-empty -m "chore: test commitlint"`
Expected: PASS — commit created.

- [ ] **Step 8: Commit hook configs**

```bash
git add commitlint.config.mjs .husky/
git commit -m "chore: add husky lint-staged commitlint hooks"
```

---

## Task 5: Vitest + RTL + MSW + fake-indexeddb setup

**Files:**
- Create: `vitest.config.ts`, `tests/setup.ts`

- [ ] **Step 1: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  test: {
    environment: 'happy-dom',
    setupFiles: ['./tests/setup.ts'],
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      exclude: [
        'node_modules/**',
        '.next/**',
        'tests/**',
        '**/*.config.*',
        '**/*.d.ts',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 70,
        statements: 80,
      },
    },
  },
});
```

> M1 lowers branch threshold to 70 (UI branches not yet exhaustively tested). M3 raises to 80.

- [ ] **Step 2: Create `tests/setup.ts`**

```ts
import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});
```

- [ ] **Step 3: Smoke test**

Create `tests/smoke.test.ts`:

```ts
import { describe, it, expect } from 'vitest';

describe('smoke', () => {
  it('runs', () => {
    expect(1 + 1).toBe(2);
  });
});
```

Run: `pnpm test`
Expected: 1 passed.

- [ ] **Step 4: Delete smoke test, commit**

```bash
rm tests/smoke.test.ts
git add vitest.config.ts tests/setup.ts
git commit -m "test: configure vitest with rtl and fake-indexeddb"
```

---

## Task 6: GitHub Actions CI

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 1: Create the workflow**

```yaml
name: CI

on:
  push: { branches: [master] }
  pull_request:

jobs:
  check:
    name: ${{ matrix.task }}
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        task: [typecheck, lint, test, build]
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 9.12.0 }
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'pnpm'
      - run: pnpm install --frozen-lockfile
      - if: matrix.task == 'typecheck'
        run: pnpm typecheck
      - if: matrix.task == 'lint'
        run: pnpm lint
      - if: matrix.task == 'test'
        run: pnpm test:coverage
      - if: matrix.task == 'build'
        run: pnpm build
```

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add typecheck lint test build pipeline"
```

---

## Task 7: Type definitions

**Files:**
- Create: `src/types/index.ts`

- [ ] **Step 1: Create `src/types/index.ts`**

```ts
export type Role = 'user' | 'assistant' | 'system';
export type MessageStatus = 'streaming' | 'complete' | 'error';
export type Locale = 'zh' | 'en';
export type Theme = 'light' | 'dark' | 'system';

export interface ModelRef {
  providerId: string;
  modelId: string;
}

export interface Conversation {
  id: string;
  title: string;
  modelRef: ModelRef;
  createdAt: number;
  updatedAt: number;
}

export interface Message {
  id: string;
  conversationId: string;
  role: Role;
  content: string;
  status: MessageStatus;
  errorMessage?: string;
  createdAt: number;
  modelRef?: ModelRef;
}

export interface Credential {
  providerId: string;
  apiKey: string;
  baseURL?: string;
  customModels?: { id: string; name: string }[];
  enabled: boolean;
}

export type ErrorCode = 'auth' | 'rate_limit' | 'network' | 'unknown';
```

- [ ] **Step 2: Commit**

```bash
git add src/types/index.ts
git commit -m "feat: define core domain types"
```

---

## Task 8: SSE parser (TDD)

**Files:**
- Create: `src/lib/streaming/sse.ts`, `src/lib/streaming/sse.test.ts`

- [ ] **Step 1: Write failing tests**

`src/lib/streaming/sse.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { parseSSE } from './sse';

function streamFrom(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
}

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe('parseSSE', () => {
  it('parses single data event', async () => {
    const stream = streamFrom(['data: hello\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: 'hello' }]);
  });

  it('parses event: + data:', async () => {
    const stream = streamFrom(['event: message\ndata: {"a":1}\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ event: 'message', data: '{"a":1}' }]);
  });

  it('parses multiple events split across chunks', async () => {
    const stream = streamFrom(['data: a\n\nda', 'ta: b\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: 'a' }, { data: 'b' }]);
  });

  it('skips comment lines (starting with :)', async () => {
    const stream = streamFrom([': keep-alive\n\ndata: x\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: 'x' }]);
  });

  it('handles UTF-8 multi-byte split across chunks', async () => {
    const encoder = new TextEncoder();
    const full = encoder.encode('data: 你好\n\n');
    const split = [full.slice(0, 8), full.slice(8)];
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        split.forEach((p) => c.enqueue(p));
        c.close();
      },
    });
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: '你好' }]);
  });

  it('joins multi-line data with newline', async () => {
    const stream = streamFrom(['data: line1\ndata: line2\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: 'line1\nline2' }]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test src/lib/streaming/sse.test.ts`
Expected: FAIL — `parseSSE` not defined.

- [ ] **Step 3: Implement `parseSSE`**

`src/lib/streaming/sse.ts`:

```ts
export interface SSEEvent {
  event?: string;
  data: string;
}

export async function* parseSSE(
  stream: ReadableStream<Uint8Array>,
): AsyncIterable<SSEEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        if (buffer.length > 0) {
          const evt = parseEvent(buffer);
          if (evt) yield evt;
        }
        return;
      }
      buffer += decoder.decode(value, { stream: true });

      let sepIndex: number;
      while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
        const raw = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + 2);
        const evt = parseEvent(raw);
        if (evt) yield evt;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function parseEvent(raw: string): SSEEvent | null {
  let event: string | undefined;
  const dataLines: string[] = [];
  for (const line of raw.split('\n')) {
    if (line.length === 0 || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const value =
      colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') dataLines.push(value);
  }
  if (dataLines.length === 0) return null;
  return event !== undefined
    ? { event, data: dataLines.join('\n') }
    : { data: dataLines.join('\n') };
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm test src/lib/streaming/sse.test.ts`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/streaming/
git commit -m "feat(streaming): add SSE parser with utf-8 and chunk-split handling"
```

---

## Task 9: Provider adapter types

**Files:**
- Create: `src/lib/providers/types.ts`

- [ ] **Step 1: Create types**

```ts
import type { ErrorCode, Role } from '@/types';

export interface ChatMessage {
  role: Role;
  content: string;
}

export interface ChatRequest {
  apiKey: string;
  baseURL: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  signal?: AbortSignal;
}

export type ChatChunk =
  | { type: 'text'; delta: string }
  | { type: 'done'; usage?: { promptTokens: number; completionTokens: number } }
  | { type: 'error'; message: string; code: ErrorCode };

export type AdapterId = 'openai-compatible' | 'anthropic' | 'gemini';

export interface ProviderAdapter {
  id: AdapterId;
  chat(req: ChatRequest): AsyncIterable<ChatChunk>;
}

export interface ProviderPreset {
  id: string;
  name: string;
  adapter: AdapterId;
  baseURL: string;
  keyURL: string;
  models: { id: string; name: string }[];
  notes?: 'browser-cors-required';
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/providers/types.ts
git commit -m "feat(providers): define adapter and preset types"
```

---

## Task 10: openai-compatible adapter (TDD)

**Files:**
- Create: `tests/fixtures/openai-compatible/simple.txt`, `src/lib/providers/openai-compatible.ts`, `src/lib/providers/openai-compatible.test.ts`

- [ ] **Step 1: Create fixture**

`tests/fixtures/openai-compatible/simple.txt` — exact bytes (note `\n\n` between events):

```
data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"role":"assistant","content":""}}]}

data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"Hello"}}]}

data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":" world"}}]}

data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":2}}

data: [DONE]

```

- [ ] **Step 2: Write failing tests**

`src/lib/providers/openai-compatible.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import fs from 'node:fs';
import path from 'node:path';
import { openaiCompatibleAdapter } from './openai-compatible';
import type { ChatChunk } from './types';

const fixturePath = (name: string) =>
  path.join(__dirname, '../../../tests/fixtures/openai-compatible', name);

const server = setupServer();
beforeEach(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  server.close();
});

async function collect(it: AsyncIterable<ChatChunk>): Promise<ChatChunk[]> {
  const out: ChatChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

function sseResponse(body: string) {
  return new HttpResponse(body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('openaiCompatibleAdapter', () => {
  it('streams text deltas and a final done chunk', async () => {
    const body = fs.readFileSync(fixturePath('simple.txt'), 'utf-8');
    server.use(
      http.post('https://api.example.com/v1/chat/completions', () => sseResponse(body)),
    );

    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'sk-test',
        baseURL: 'https://api.example.com/v1',
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );

    expect(chunks.filter((c) => c.type === 'text').map((c) => (c as any).delta)).toEqual([
      '',
      'Hello',
      ' world',
    ]);
    const last = chunks[chunks.length - 1];
    expect(last.type).toBe('done');
    if (last.type === 'done') {
      expect(last.usage).toEqual({ promptTokens: 4, completionTokens: 2 });
    }
  });

  it('emits auth error on 401', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', () =>
        HttpResponse.json({ error: { message: 'invalid key' } }, { status: 401 }),
      ),
    );
    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'bad',
        baseURL: 'https://api.example.com/v1',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'auth' });
  });

  it('emits rate_limit on 429', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', () =>
        HttpResponse.json({ error: { message: 'too many' } }, { status: 429 }),
      ),
    );
    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'k',
        baseURL: 'https://api.example.com/v1',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'rate_limit' });
  });

  it('emits network error when fetch throws', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', () => HttpResponse.error()),
    );
    const chunks = await collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'k',
        baseURL: 'https://api.example.com/v1',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'network' });
  });

  it('respects AbortSignal', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', async () => {
        await new Promise((r) => setTimeout(r, 1000));
        return sseResponse('data: [DONE]\n\n');
      }),
    );
    const ac = new AbortController();
    const promise = collect(
      openaiCompatibleAdapter.chat({
        apiKey: 'k',
        baseURL: 'https://api.example.com/v1',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
        signal: ac.signal,
      }),
    );
    ac.abort();
    const chunks = await promise;
    expect(chunks.length).toBeGreaterThan(0);
    const last = chunks[chunks.length - 1];
    expect(last.type === 'error' || last.type === 'done').toBe(true);
  });
});
```

- [ ] **Step 3: Verify tests fail**

Run: `pnpm test src/lib/providers/openai-compatible.test.ts`
Expected: module not found.

- [ ] **Step 4: Implement adapter**

`src/lib/providers/openai-compatible.ts`:

```ts
import { parseSSE } from '@/lib/streaming/sse';
import type { ChatRequest, ChatChunk, ProviderAdapter } from './types';
import type { ErrorCode } from '@/types';

function statusToCode(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  return 'unknown';
}

export const openaiCompatibleAdapter: ProviderAdapter = {
  id: 'openai-compatible',
  async *chat(req: ChatRequest): AsyncIterable<ChatChunk> {
    const url = `${req.baseURL.replace(/\/$/, '')}/chat/completions`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${req.apiKey}`,
        },
        body: JSON.stringify({
          model: req.model,
          messages: req.messages,
          stream: true,
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
          stream_options: { include_usage: true },
        }),
        signal: req.signal,
      });
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') {
        yield { type: 'done' };
        return;
      }
      yield { type: 'error', code: 'network', message: err.message };
      return;
    }

    if (!response.ok || !response.body) {
      const code = statusToCode(response.status);
      let message = `HTTP ${response.status}`;
      try {
        const j = await response.json();
        if (j?.error?.message) message = j.error.message;
      } catch {
        /* ignore */
      }
      yield { type: 'error', code, message };
      return;
    }

    let usage: { promptTokens: number; completionTokens: number } | undefined;
    try {
      for await (const evt of parseSSE(response.body)) {
        if (evt.data === '[DONE]') break;
        let parsed: any;
        try {
          parsed = JSON.parse(evt.data);
        } catch {
          continue;
        }
        const delta = parsed.choices?.[0]?.delta?.content;
        if (typeof delta === 'string') {
          yield { type: 'text', delta };
        }
        if (parsed.usage) {
          usage = {
            promptTokens: parsed.usage.prompt_tokens ?? 0,
            completionTokens: parsed.usage.completion_tokens ?? 0,
          };
        }
      }
      yield { type: 'done', usage };
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') {
        yield { type: 'done', usage };
        return;
      }
      yield { type: 'error', code: 'network', message: err.message };
    }
  },
};
```

- [ ] **Step 5: Run tests**

Run: `pnpm test src/lib/providers/openai-compatible.test.ts`
Expected: all 5 passed.

- [ ] **Step 6: Commit**

```bash
git add src/lib/providers/ tests/fixtures/
git commit -m "feat(providers): add openai-compatible streaming adapter"
```

---

## Task 11: Presets & registry

**Files:**
- Create: `src/lib/providers/presets.ts`, `src/lib/providers/registry.ts`, `src/lib/providers/registry.test.ts`

- [ ] **Step 1: Create `presets.ts`** (M1 only includes "openai" + "custom"; rest in M2)

```ts
import type { ProviderPreset } from './types';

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
    id: 'custom',
    name: '自定义 (OpenAI 兼容)',
    adapter: 'openai-compatible',
    baseURL: '',
    keyURL: '',
    models: [],
  },
];

export function getPreset(id: string): ProviderPreset | undefined {
  return PRESETS.find((p) => p.id === id);
}
```

- [ ] **Step 2: Create `registry.ts`**

```ts
import type { AdapterId, ProviderAdapter } from './types';
import { openaiCompatibleAdapter } from './openai-compatible';

const ADAPTERS: Record<AdapterId, ProviderAdapter | null> = {
  'openai-compatible': openaiCompatibleAdapter,
  anthropic: null,
  gemini: null,
};

export function getAdapter(id: AdapterId): ProviderAdapter {
  const a = ADAPTERS[id];
  if (!a) throw new Error(`Adapter not implemented in M1: ${id}`);
  return a;
}
```

- [ ] **Step 3: Test registry**

`src/lib/providers/registry.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { getAdapter } from './registry';

describe('getAdapter', () => {
  it('returns openai-compatible adapter', () => {
    const a = getAdapter('openai-compatible');
    expect(a.id).toBe('openai-compatible');
  });

  it('throws for unimplemented adapter', () => {
    expect(() => getAdapter('anthropic')).toThrow();
  });
});
```

- [ ] **Step 4: Run tests**

Run: `pnpm test src/lib/providers/`
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/providers/presets.ts src/lib/providers/registry.ts src/lib/providers/registry.test.ts
git commit -m "feat(providers): add presets and adapter registry"
```

---

## Task 12: Dexie schema & db singleton

**Files:**
- Create: `src/lib/db/schema.ts`, `src/lib/db/index.ts`, `src/lib/db/schema.test.ts`

- [ ] **Step 1: Create schema**

`src/lib/db/schema.ts`:

```ts
import Dexie, { type Table } from 'dexie';
import type { Conversation, Message, Credential } from '@/types';

export interface SettingRow {
  key: string;
  value: unknown;
}

export class PencilDB extends Dexie {
  conversations!: Table<Conversation, string>;
  messages!: Table<Message, string>;
  credentials!: Table<Credential, string>;
  settings!: Table<SettingRow, string>;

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

- [ ] **Step 2: Create singleton**

`src/lib/db/index.ts`:

```ts
import { PencilDB } from './schema';

let _db: PencilDB | null = null;

export function getDB(): PencilDB {
  if (!_db) _db = new PencilDB();
  return _db;
}

export async function resetDB(): Promise<void> {
  if (_db) {
    await _db.delete();
    _db = null;
  }
}

export type { PencilDB } from './schema';
```

- [ ] **Step 3: Smoke test**

`src/lib/db/schema.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest';
import { getDB, resetDB } from './index';

afterEach(async () => {
  await resetDB();
});

describe('PencilDB', () => {
  it('opens and reports table names', async () => {
    const db = getDB();
    await db.open();
    const names = db.tables.map((t) => t.name).sort();
    expect(names).toEqual(['conversations', 'credentials', 'messages', 'settings']);
  });

  it('puts and gets a setting row', async () => {
    const db = getDB();
    await db.settings.put({ key: 'theme', value: 'light' });
    const row = await db.settings.get('theme');
    expect(row?.value).toBe('light');
  });
});
```

- [ ] **Step 4: Run tests**

Run: `pnpm test src/lib/db/schema.test.ts`
Expected: 2 passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/db/
git commit -m "feat(db): add dexie schema and singleton"
```

---

## Task 13: Conversations repository (TDD)

**Files:**
- Create: `src/lib/db/conversations.ts`, `src/lib/db/conversations.test.ts`

- [ ] **Step 1: Write failing tests**

`src/lib/db/conversations.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from './index';
import {
  createConversation,
  listConversations,
  renameConversation,
  deleteConversation,
} from './conversations';

afterEach(async () => {
  await resetDB();
});

describe('conversations repo', () => {
  it('creates and lists conversation ordered by updatedAt desc', async () => {
    const a = await createConversation({ title: 'A', modelRef: { providerId: 'openai', modelId: 'gpt-4o' } });
    await new Promise((r) => setTimeout(r, 5));
    const b = await createConversation({ title: 'B', modelRef: { providerId: 'openai', modelId: 'gpt-4o' } });
    const list = await listConversations();
    expect(list.map((c) => c.id)).toEqual([b.id, a.id]);
  });

  it('renames a conversation and bumps updatedAt', async () => {
    const c = await createConversation({ title: 'old', modelRef: { providerId: 'openai', modelId: 'gpt-4o' } });
    const original = c.updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    await renameConversation(c.id, 'new');
    const list = await listConversations();
    expect(list[0].title).toBe('new');
    expect(list[0].updatedAt).toBeGreaterThan(original);
  });

  it('deletes a conversation', async () => {
    const c = await createConversation({ title: 'x', modelRef: { providerId: 'openai', modelId: 'gpt-4o' } });
    await deleteConversation(c.id);
    const list = await listConversations();
    expect(list).toEqual([]);
  });
});
```

- [ ] **Step 2: Verify fail**

Run: `pnpm test src/lib/db/conversations.test.ts`
Expected: module not found.

- [ ] **Step 3: Implement repo**

`src/lib/db/conversations.ts`:

```ts
import { v4 as uuid } from 'uuid';
import type { Conversation, ModelRef } from '@/types';
import { getDB } from './index';

export async function createConversation(input: {
  title: string;
  modelRef: ModelRef;
}): Promise<Conversation> {
  const now = Date.now();
  const c: Conversation = {
    id: uuid(),
    title: input.title,
    modelRef: input.modelRef,
    createdAt: now,
    updatedAt: now,
  };
  await getDB().conversations.add(c);
  return c;
}

export async function listConversations(): Promise<Conversation[]> {
  return getDB()
    .conversations.orderBy('updatedAt')
    .reverse()
    .toArray();
}

export async function renameConversation(id: string, title: string): Promise<void> {
  await getDB().conversations.update(id, { title, updatedAt: Date.now() });
}

export async function deleteConversation(id: string): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.conversations, db.messages, async () => {
    await db.conversations.delete(id);
    await db.messages.where('conversationId').equals(id).delete();
  });
}

export async function touchConversation(id: string): Promise<void> {
  await getDB().conversations.update(id, { updatedAt: Date.now() });
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm test src/lib/db/conversations.test.ts`
Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/db/conversations.ts src/lib/db/conversations.test.ts
git commit -m "feat(db): add conversations repository"
```

---

## Task 14: Messages repository (TDD)

**Files:**
- Create: `src/lib/db/messages.ts`, `src/lib/db/messages.test.ts`

- [ ] **Step 1: Write tests**

`src/lib/db/messages.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from './index';
import { appendMessage, listMessages, updateMessage, deleteMessage } from './messages';

afterEach(async () => {
  await resetDB();
});

describe('messages repo', () => {
  const conv = 'conv-1';

  it('appends and lists messages by createdAt asc', async () => {
    const a = await appendMessage({
      conversationId: conv,
      role: 'user',
      content: 'hi',
      status: 'complete',
    });
    await new Promise((r) => setTimeout(r, 5));
    const b = await appendMessage({
      conversationId: conv,
      role: 'assistant',
      content: 'hello',
      status: 'complete',
    });
    const list = await listMessages(conv);
    expect(list.map((m) => m.id)).toEqual([a.id, b.id]);
  });

  it('updates a message', async () => {
    const m = await appendMessage({
      conversationId: conv,
      role: 'assistant',
      content: '',
      status: 'streaming',
    });
    await updateMessage(m.id, { content: 'final', status: 'complete' });
    const list = await listMessages(conv);
    expect(list[0].content).toBe('final');
    expect(list[0].status).toBe('complete');
  });

  it('deletes a message', async () => {
    const m = await appendMessage({
      conversationId: conv,
      role: 'user',
      content: 'x',
      status: 'complete',
    });
    await deleteMessage(m.id);
    const list = await listMessages(conv);
    expect(list).toEqual([]);
  });

  it('isolates messages by conversation', async () => {
    await appendMessage({ conversationId: 'c1', role: 'user', content: 'a', status: 'complete' });
    await appendMessage({ conversationId: 'c2', role: 'user', content: 'b', status: 'complete' });
    const c1 = await listMessages('c1');
    expect(c1).toHaveLength(1);
    expect(c1[0].content).toBe('a');
  });
});
```

- [ ] **Step 2: Implement**

`src/lib/db/messages.ts`:

```ts
import { v4 as uuid } from 'uuid';
import type { Message, MessageStatus, ModelRef, Role } from '@/types';
import { getDB } from './index';

export async function appendMessage(input: {
  conversationId: string;
  role: Role;
  content: string;
  status: MessageStatus;
  modelRef?: ModelRef;
  errorMessage?: string;
}): Promise<Message> {
  const m: Message = {
    id: uuid(),
    conversationId: input.conversationId,
    role: input.role,
    content: input.content,
    status: input.status,
    modelRef: input.modelRef,
    errorMessage: input.errorMessage,
    createdAt: Date.now(),
  };
  await getDB().messages.add(m);
  return m;
}

export async function listMessages(conversationId: string): Promise<Message[]> {
  return getDB()
    .messages.where('[conversationId+createdAt]')
    .between([conversationId, 0], [conversationId, Number.MAX_SAFE_INTEGER])
    .toArray();
}

export async function updateMessage(
  id: string,
  patch: Partial<Pick<Message, 'content' | 'status' | 'errorMessage'>>,
): Promise<void> {
  await getDB().messages.update(id, patch);
}

export async function deleteMessage(id: string): Promise<void> {
  await getDB().messages.delete(id);
}
```

- [ ] **Step 3: Run tests**

Run: `pnpm test src/lib/db/messages.test.ts`
Expected: 4 passed.

- [ ] **Step 4: Commit**

```bash
git add src/lib/db/messages.ts src/lib/db/messages.test.ts
git commit -m "feat(db): add messages repository"
```

---

## Task 15: Credentials & settings repos (TDD)

**Files:**
- Create: `src/lib/db/credentials.ts`, `src/lib/db/credentials.test.ts`, `src/lib/db/settings.ts`, `src/lib/db/settings.test.ts`

- [ ] **Step 1: Credentials test**

`src/lib/db/credentials.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from './index';
import { upsertCredential, getCredential, listCredentials, deleteCredential } from './credentials';

afterEach(async () => {
  await resetDB();
});

describe('credentials repo', () => {
  it('upserts and reads back', async () => {
    await upsertCredential({ providerId: 'openai', apiKey: 'k1', enabled: true });
    const c = await getCredential('openai');
    expect(c?.apiKey).toBe('k1');
    await upsertCredential({ providerId: 'openai', apiKey: 'k2', enabled: true });
    expect((await getCredential('openai'))?.apiKey).toBe('k2');
  });

  it('lists and deletes', async () => {
    await upsertCredential({ providerId: 'a', apiKey: 'x', enabled: true });
    await upsertCredential({ providerId: 'b', apiKey: 'y', enabled: false });
    const all = await listCredentials();
    expect(all.map((c) => c.providerId).sort()).toEqual(['a', 'b']);
    await deleteCredential('a');
    expect(await getCredential('a')).toBeUndefined();
  });
});
```

- [ ] **Step 2: Credentials impl**

`src/lib/db/credentials.ts`:

```ts
import type { Credential } from '@/types';
import { getDB } from './index';

export async function upsertCredential(c: Credential): Promise<void> {
  await getDB().credentials.put(c);
}

export async function getCredential(providerId: string): Promise<Credential | undefined> {
  return getDB().credentials.get(providerId);
}

export async function listCredentials(): Promise<Credential[]> {
  return getDB().credentials.toArray();
}

export async function deleteCredential(providerId: string): Promise<void> {
  await getDB().credentials.delete(providerId);
}
```

- [ ] **Step 3: Settings test**

`src/lib/db/settings.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from './index';
import { getSetting, setSetting } from './settings';

afterEach(async () => {
  await resetDB();
});

describe('settings KV', () => {
  it('returns undefined for missing key', async () => {
    expect(await getSetting('theme')).toBeUndefined();
  });

  it('round-trips a value', async () => {
    await setSetting('selectedModel', { providerId: 'openai', modelId: 'gpt-4o' });
    expect(await getSetting('selectedModel')).toEqual({ providerId: 'openai', modelId: 'gpt-4o' });
  });
});
```

- [ ] **Step 4: Settings impl**

`src/lib/db/settings.ts`:

```ts
import { getDB } from './index';

export async function getSetting<T = unknown>(key: string): Promise<T | undefined> {
  const row = await getDB().settings.get(key);
  return row?.value as T | undefined;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await getDB().settings.put({ key, value });
}

export async function clearAllData(): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
}
```

- [ ] **Step 5: Run all db tests**

Run: `pnpm test src/lib/db/`
Expected: all passed.

- [ ] **Step 6: Commit**

```bash
git add src/lib/db/credentials.ts src/lib/db/credentials.test.ts src/lib/db/settings.ts src/lib/db/settings.test.ts
git commit -m "feat(db): add credentials and settings repositories"
```

---

## Task 16: useSettingsStore (TDD)

**Files:**
- Create: `src/store/useSettingsStore.ts`, `src/store/useSettingsStore.test.ts`

- [ ] **Step 1: Test**

`src/store/useSettingsStore.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest';
import { resetDB } from '@/lib/db';
import { useSettingsStore } from './useSettingsStore';

afterEach(async () => {
  await resetDB();
  useSettingsStore.setState({ providers: {}, selectedModel: null, hydrated: false });
});

describe('useSettingsStore', () => {
  it('hydrates from empty db', async () => {
    await useSettingsStore.getState().hydrate();
    const s = useSettingsStore.getState();
    expect(s.hydrated).toBe(true);
    expect(s.providers).toEqual({});
    expect(s.selectedModel).toBeNull();
  });

  it('setApiKey persists and updates state', async () => {
    await useSettingsStore.getState().hydrate();
    await useSettingsStore.getState().setApiKey('openai', 'sk-x');
    expect(useSettingsStore.getState().providers.openai).toMatchObject({
      providerId: 'openai',
      apiKey: 'sk-x',
      enabled: true,
    });
    // re-hydrate from DB to confirm persistence
    useSettingsStore.setState({ providers: {}, hydrated: false });
    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().providers.openai?.apiKey).toBe('sk-x');
  });

  it('selectModel persists', async () => {
    await useSettingsStore.getState().hydrate();
    await useSettingsStore.getState().selectModel({ providerId: 'openai', modelId: 'gpt-4o' });
    useSettingsStore.setState({ selectedModel: null, hydrated: false });
    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().selectedModel).toEqual({
      providerId: 'openai',
      modelId: 'gpt-4o',
    });
  });
});
```

- [ ] **Step 2: Implement**

`src/store/useSettingsStore.ts`:

```ts
import { create } from 'zustand';
import type { Credential, ModelRef } from '@/types';
import {
  upsertCredential,
  getCredential,
  listCredentials,
  deleteCredential,
} from '@/lib/db/credentials';
import { getSetting, setSetting } from '@/lib/db/settings';

interface SettingsState {
  hydrated: boolean;
  providers: Record<string, Credential>;
  selectedModel: ModelRef | null;
  hydrate: () => Promise<void>;
  setApiKey: (providerId: string, apiKey: string) => Promise<void>;
  setBaseURL: (providerId: string, baseURL: string) => Promise<void>;
  toggleProvider: (providerId: string, enabled: boolean) => Promise<void>;
  removeProvider: (providerId: string) => Promise<void>;
  selectModel: (ref: ModelRef) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  hydrated: false,
  providers: {},
  selectedModel: null,

  hydrate: async () => {
    if (get().hydrated) return;
    const [creds, selected] = await Promise.all([
      listCredentials(),
      getSetting<ModelRef>('selectedModel'),
    ]);
    const providers: Record<string, Credential> = {};
    for (const c of creds) providers[c.providerId] = c;
    set({ providers, selectedModel: selected ?? null, hydrated: true });
  },

  setApiKey: async (providerId, apiKey) => {
    const existing = (await getCredential(providerId)) ?? {
      providerId,
      apiKey: '',
      enabled: true,
    };
    const next: Credential = { ...existing, apiKey, enabled: true };
    await upsertCredential(next);
    set((s) => ({ providers: { ...s.providers, [providerId]: next } }));
  },

  setBaseURL: async (providerId, baseURL) => {
    const existing = (await getCredential(providerId)) ?? {
      providerId,
      apiKey: '',
      enabled: true,
    };
    const next: Credential = { ...existing, baseURL };
    await upsertCredential(next);
    set((s) => ({ providers: { ...s.providers, [providerId]: next } }));
  },

  toggleProvider: async (providerId, enabled) => {
    const existing = await getCredential(providerId);
    if (!existing) return;
    const next: Credential = { ...existing, enabled };
    await upsertCredential(next);
    set((s) => ({ providers: { ...s.providers, [providerId]: next } }));
  },

  removeProvider: async (providerId) => {
    await deleteCredential(providerId);
    set((s) => {
      const { [providerId]: _, ...rest } = s.providers;
      return { providers: rest };
    });
  },

  selectModel: async (ref) => {
    await setSetting('selectedModel', ref);
    set({ selectedModel: ref });
  },
}));
```

- [ ] **Step 3: Run tests**

Run: `pnpm test src/store/useSettingsStore.test.ts`
Expected: 3 passed.

- [ ] **Step 4: Commit**

```bash
git add src/store/useSettingsStore.ts src/store/useSettingsStore.test.ts
git commit -m "feat(store): add useSettingsStore with hydration"
```

---

## Task 17: useUIStore

**Files:**
- Create: `src/store/useUIStore.ts`

- [ ] **Step 1: Implement (no persistence, no test required)**

```ts
import { create } from 'zustand';

interface UIState {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  setSidebarOpen: (v: boolean) => void;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarOpen: true,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarOpen: (v) => set({ sidebarOpen: v }),
}));
```

- [ ] **Step 2: Commit**

```bash
git add src/store/useUIStore.ts
git commit -m "feat(store): add useUIStore"
```

---

## Task 18: useChatStore (TDD)

**Files:**
- Create: `src/store/useChatStore.ts`, `src/store/useChatStore.test.ts`

- [ ] **Step 1: Tests** (focus: sendMessage success / stop / error / retry)

`src/store/useChatStore.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resetDB } from '@/lib/db';
import { useChatStore } from './useChatStore';
import { useSettingsStore } from './useSettingsStore';
import * as registry from '@/lib/providers/registry';
import type { ChatChunk, ProviderAdapter } from '@/lib/providers/types';

function makeAdapter(chunks: ChatChunk[], opts: { delay?: number } = {}): ProviderAdapter {
  return {
    id: 'openai-compatible',
    async *chat({ signal }) {
      for (const c of chunks) {
        if (opts.delay) await new Promise((r) => setTimeout(r, opts.delay));
        if (signal?.aborted) {
          yield { type: 'done' };
          return;
        }
        yield c;
      }
    },
  };
}

beforeEach(async () => {
  await useSettingsStore.getState().hydrate();
  await useSettingsStore.getState().setApiKey('openai', 'sk-test');
  await useSettingsStore.getState().selectModel({ providerId: 'openai', modelId: 'gpt-4o' });
});

afterEach(async () => {
  await resetDB();
  useSettingsStore.setState({ providers: {}, selectedModel: null, hydrated: false });
  useChatStore.setState({
    conversations: [],
    activeConversationId: null,
    messagesByConv: {},
    streamingMessageId: null,
  });
});

describe('useChatStore.sendMessage', () => {
  it('streams text and finishes complete', async () => {
    vi.spyOn(registry, 'getAdapter').mockReturnValue(
      makeAdapter([
        { type: 'text', delta: 'Hel' },
        { type: 'text', delta: 'lo' },
        { type: 'done' },
      ]),
    );
    await useChatStore.getState().sendMessage('hi');
    const convId = useChatStore.getState().activeConversationId!;
    const msgs = useChatStore.getState().messagesByConv[convId];
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({ role: 'user', content: 'hi', status: 'complete' });
    expect(msgs[1]).toMatchObject({ role: 'assistant', content: 'Hello', status: 'complete' });
  });

  it('marks assistant message as error on error chunk', async () => {
    vi.spyOn(registry, 'getAdapter').mockReturnValue(
      makeAdapter([{ type: 'error', code: 'auth', message: 'bad key' }]),
    );
    await useChatStore.getState().sendMessage('hi');
    const convId = useChatStore.getState().activeConversationId!;
    const msgs = useChatStore.getState().messagesByConv[convId];
    expect(msgs[1]).toMatchObject({ role: 'assistant', status: 'error', errorMessage: 'bad key' });
  });

  it('stopGeneration aborts and preserves partial content', async () => {
    vi.spyOn(registry, 'getAdapter').mockReturnValue(
      makeAdapter(
        [
          { type: 'text', delta: 'A' },
          { type: 'text', delta: 'B' },
          { type: 'text', delta: 'C' },
          { type: 'done' },
        ],
        { delay: 20 },
      ),
    );
    const promise = useChatStore.getState().sendMessage('hi');
    await new Promise((r) => setTimeout(r, 25));
    useChatStore.getState().stopGeneration();
    await promise;
    const convId = useChatStore.getState().activeConversationId!;
    const msgs = useChatStore.getState().messagesByConv[convId];
    expect(msgs[1].status).toBe('complete');
    expect(msgs[1].content.length).toBeGreaterThan(0);
    expect(msgs[1].content.length).toBeLessThan(3);
  });

  it('retryMessage re-runs and replaces error', async () => {
    const spy = vi.spyOn(registry, 'getAdapter');
    spy.mockReturnValueOnce(makeAdapter([{ type: 'error', code: 'network', message: 'down' }]));
    await useChatStore.getState().sendMessage('hi');
    const convId = useChatStore.getState().activeConversationId!;
    const errMsgId = useChatStore.getState().messagesByConv[convId][1].id;

    spy.mockReturnValueOnce(
      makeAdapter([
        { type: 'text', delta: 'ok' },
        { type: 'done' },
      ]),
    );
    await useChatStore.getState().retryMessage(errMsgId);
    const after = useChatStore.getState().messagesByConv[convId];
    expect(after[1]).toMatchObject({ status: 'complete', content: 'ok' });
  });
});
```

- [ ] **Step 2: Implement**

`src/store/useChatStore.ts`:

```ts
import { create } from 'zustand';
import type { Conversation, Message, ModelRef } from '@/types';
import {
  createConversation,
  listConversations,
  touchConversation,
  deleteConversation as dbDeleteConv,
  renameConversation as dbRenameConv,
} from '@/lib/db/conversations';
import {
  appendMessage,
  listMessages,
  updateMessage,
} from '@/lib/db/messages';
import { useSettingsStore } from './useSettingsStore';
import { getPreset } from '@/lib/providers/presets';
import { getAdapter } from '@/lib/providers/registry';
import type { ChatMessage } from '@/lib/providers/types';

interface ChatState {
  conversations: Conversation[];
  activeConversationId: string | null;
  messagesByConv: Record<string, Message[]>;
  streamingMessageId: string | null;
  abortController: AbortController | null;

  hydrate: () => Promise<void>;
  selectConversation: (id: string) => Promise<void>;
  newConversation: () => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;

  sendMessage: (text: string) => Promise<void>;
  stopGeneration: () => void;
  retryMessage: (messageId: string) => Promise<void>;
}

function fallbackTitle(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length <= 20 ? t : t.slice(0, 20) + '…';
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeConversationId: null,
  messagesByConv: {},
  streamingMessageId: null,
  abortController: null,

  hydrate: async () => {
    const list = await listConversations();
    set({ conversations: list });
    if (list.length > 0) {
      await get().selectConversation(list[0].id);
    }
  },

  selectConversation: async (id) => {
    const msgs = await listMessages(id);
    set((s) => ({
      activeConversationId: id,
      messagesByConv: { ...s.messagesByConv, [id]: msgs },
    }));
  },

  newConversation: async () => {
    const settings = useSettingsStore.getState();
    const ref =
      settings.selectedModel ?? { providerId: 'openai', modelId: 'gpt-4o' };
    const c = await createConversation({ title: '新会话', modelRef: ref });
    set((s) => ({
      conversations: [c, ...s.conversations],
      activeConversationId: c.id,
      messagesByConv: { ...s.messagesByConv, [c.id]: [] },
    }));
  },

  renameConversation: async (id, title) => {
    await dbRenameConv(id, title);
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, title, updatedAt: Date.now() } : c,
      ),
    }));
  },

  deleteConversation: async (id) => {
    await dbDeleteConv(id);
    set((s) => {
      const { [id]: _, ...rest } = s.messagesByConv;
      return {
        conversations: s.conversations.filter((c) => c.id !== id),
        messagesByConv: rest,
        activeConversationId:
          s.activeConversationId === id ? null : s.activeConversationId,
      };
    });
  },

  sendMessage: async (text) => {
    const settings = useSettingsStore.getState();
    if (!settings.selectedModel) throw new Error('未选择模型');
    const cred = settings.providers[settings.selectedModel.providerId];
    if (!cred?.apiKey) throw new Error('未配置 API Key');
    const preset = getPreset(settings.selectedModel.providerId);
    if (!preset) throw new Error('未知 provider');

    let convId = get().activeConversationId;
    if (!convId) {
      await get().newConversation();
      convId = get().activeConversationId!;
      await get().renameConversation(convId, fallbackTitle(text));
    }

    const userMsg = await appendMessage({
      conversationId: convId,
      role: 'user',
      content: text,
      status: 'complete',
    });
    const assistantMsg = await appendMessage({
      conversationId: convId,
      role: 'assistant',
      content: '',
      status: 'streaming',
      modelRef: settings.selectedModel,
    });

    set((s) => ({
      messagesByConv: {
        ...s.messagesByConv,
        [convId!]: [...(s.messagesByConv[convId!] ?? []), userMsg, assistantMsg],
      },
      streamingMessageId: assistantMsg.id,
    }));

    const baseURL = cred.baseURL || preset.baseURL;
    const adapter = getAdapter(preset.adapter);
    const ac = new AbortController();
    set({ abortController: ac });

    const history: ChatMessage[] = (get().messagesByConv[convId] ?? [])
      .filter((m) => m.id !== assistantMsg.id && m.status !== 'error')
      .map((m) => ({ role: m.role, content: m.content }));

    let buffer = '';
    let lastFlush = 0;
    const flush = () => {
      lastFlush = Date.now();
      set((s) => ({
        messagesByConv: {
          ...s.messagesByConv,
          [convId!]: (s.messagesByConv[convId!] ?? []).map((m) =>
            m.id === assistantMsg.id ? { ...m, content: buffer } : m,
          ),
        },
      }));
    };

    let finalStatus: 'complete' | 'error' = 'complete';
    let errorMessage: string | undefined;

    try {
      for await (const chunk of adapter.chat({
        apiKey: cred.apiKey,
        baseURL,
        model: settings.selectedModel.modelId,
        messages: history,
        signal: ac.signal,
      })) {
        if (chunk.type === 'text') {
          buffer += chunk.delta;
          if (Date.now() - lastFlush >= 50) flush();
        } else if (chunk.type === 'done') {
          flush();
          break;
        } else if (chunk.type === 'error') {
          finalStatus = 'error';
          errorMessage = chunk.message;
          flush();
          break;
        }
      }
    } finally {
      set({ streamingMessageId: null, abortController: null });
    }

    await updateMessage(assistantMsg.id, {
      content: buffer,
      status: finalStatus,
      errorMessage,
    });
    await touchConversation(convId);

    set((s) => ({
      messagesByConv: {
        ...s.messagesByConv,
        [convId!]: (s.messagesByConv[convId!] ?? []).map((m) =>
          m.id === assistantMsg.id
            ? { ...m, content: buffer, status: finalStatus, errorMessage }
            : m,
        ),
      },
      conversations: [
        ...s.conversations.filter((c) => c.id === convId).map((c) => ({ ...c, updatedAt: Date.now() })),
        ...s.conversations.filter((c) => c.id !== convId),
      ],
    }));
  },

  stopGeneration: () => {
    get().abortController?.abort();
  },

  retryMessage: async (messageId) => {
    const convId = get().activeConversationId;
    if (!convId) return;
    const msgs = get().messagesByConv[convId] ?? [];
    const idx = msgs.findIndex((m) => m.id === messageId);
    if (idx < 1) return;
    const userMsg = msgs[idx - 1];
    if (userMsg.role !== 'user') return;

    // remove the errored assistant message and re-send
    const cleaned = msgs.slice(0, idx);
    set((s) => ({ messagesByConv: { ...s.messagesByConv, [convId]: cleaned } }));
    await updateMessage(messageId, { content: '', status: 'streaming', errorMessage: undefined });
    // simplest approach: re-call sendMessage with same text
    await get().sendMessage(userMsg.content);
  },
}));
```

- [ ] **Step 3: Run tests**

Run: `pnpm test src/store/useChatStore.test.ts`
Expected: 4 passed. (Note: stop test asserts partial content; the ms timing must allow ≥1 chunk before abort. If flaky, increase the pre-abort sleep slightly.)

- [ ] **Step 4: Commit**

```bash
git add src/store/useChatStore.ts src/store/useChatStore.test.ts
git commit -m "feat(store): add useChatStore with stream/stop/retry"
```

---

## Task 19: useHydration hook + root layout

**Files:**
- Create: `src/hooks/useHydration.ts`, `src/app/layout.tsx`

- [ ] **Step 1: Hydration hook**

`src/hooks/useHydration.ts`:

```ts
'use client';
import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useChatStore } from '@/store/useChatStore';

export function useHydration(): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    (async () => {
      await useSettingsStore.getState().hydrate();
      await useChatStore.getState().hydrate();
      setDone(true);
    })();
  }, []);
  return done;
}
```

- [ ] **Step 2: Root layout**

`src/app/layout.tsx`:

```tsx
import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Pencil',
  description: '本地优先的多模型 AI 聊天',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useHydration.ts src/app/layout.tsx
git commit -m "feat(app): add root layout and hydration hook"
```

---

## Task 20: `/` redirect & `/home` shell

**Files:**
- Create: `src/app/page.tsx`, `src/app/home/page.tsx`

- [ ] **Step 1: Redirect page**

`src/app/page.tsx`:

```tsx
'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function Index() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/home');
  }, [router]);
  return null;
}
```

- [ ] **Step 2: Home shell**

`src/app/home/page.tsx`:

```tsx
'use client';
import { useHydration } from '@/hooks/useHydration';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { MessageList } from '@/components/chat/MessageList';
import { Composer } from '@/components/chat/Composer';
import { EmptyState } from '@/components/chat/EmptyState';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useChatStore } from '@/store/useChatStore';

export default function HomePage() {
  const ready = useHydration();
  const hasAnyKey = useSettingsStore((s) =>
    Object.values(s.providers).some((p) => p.apiKey && p.enabled),
  );
  const activeId = useChatStore((s) => s.activeConversationId);

  if (!ready) {
    return <div className="flex h-screen items-center justify-center text-muted-foreground">载入中…</div>;
  }

  return (
    <div className="flex h-screen">
      <Sidebar />
      <div className="flex flex-1 flex-col">
        <TopBar />
        {!hasAnyKey ? (
          <EmptyState />
        ) : (
          <>
            <MessageList key={activeId ?? 'empty'} />
            <Composer />
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/page.tsx src/app/home/page.tsx
git commit -m "feat(app): add / redirect and /home shell"
```

---

## Task 21: UI primitives (Button, Input)

**Files:**
- Create: `src/components/ui/Button.tsx`, `src/components/ui/Input.tsx`

- [ ] **Step 1: Button**

```tsx
import { forwardRef, type ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'ghost' | 'destructive';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

const variants: Record<Variant, string> = {
  primary:
    'bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50',
  ghost: 'bg-transparent hover:bg-muted text-foreground',
  destructive:
    'bg-destructive text-white hover:opacity-90 disabled:opacity-50',
};

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'primary', className = '', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition ${variants[variant]} ${className}`}
      {...rest}
    />
  );
});
```

- [ ] **Step 2: Input**

```tsx
import { forwardRef, type InputHTMLAttributes } from 'react';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = '', ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={`w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary ${className}`}
        {...rest}
      />
    );
  },
);
```

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/
git commit -m "feat(ui): add button and input primitives"
```

---

## Task 22: Sidebar

**Files:**
- Create: `src/components/layout/Sidebar.tsx`

- [ ] **Step 1: Component**

```tsx
'use client';
import Link from 'next/link';
import { Plus, Trash2, Settings as SettingsIcon } from 'lucide-react';
import { useChatStore } from '@/store/useChatStore';
import { Button } from '@/components/ui/Button';

export function Sidebar() {
  const { conversations, activeConversationId, newConversation, selectConversation, deleteConversation } =
    useChatStore();

  return (
    <aside className="flex h-full w-60 flex-col border-r border-border bg-muted/30">
      <div className="flex items-center justify-between p-3">
        <span className="text-base font-semibold">Pencil</span>
      </div>
      <div className="px-3 pb-2">
        <Button onClick={newConversation} className="w-full">
          <Plus size={16} /> 新建会话
        </Button>
      </div>
      <nav className="flex-1 overflow-y-auto px-2">
        {conversations.length === 0 ? (
          <p className="px-2 py-4 text-xs text-muted-foreground">暂无会话</p>
        ) : (
          conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-md px-2 py-2 text-sm ${
                activeConversationId === c.id ? 'bg-accent' : 'hover:bg-accent/50'
              }`}
            >
              <button
                onClick={() => selectConversation(c.id)}
                className="flex-1 truncate text-left"
                title={c.title}
              >
                {c.title}
              </button>
              <button
                onClick={() => deleteConversation(c.id)}
                aria-label="删除会话"
                className="ml-2 hidden text-muted-foreground hover:text-destructive group-hover:block"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </nav>
      <div className="border-t border-border p-3">
        <Link href="/settings" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <SettingsIcon size={16} /> 设置
        </Link>
      </div>
    </aside>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/layout/Sidebar.tsx
git commit -m "feat(ui): add sidebar with conversation list"
```

---

## Task 23: ModelPicker + TopBar

**Files:**
- Create: `src/components/chat/ModelPicker.tsx`, `src/components/layout/TopBar.tsx`

- [ ] **Step 1: ModelPicker**

```tsx
'use client';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { PRESETS } from '@/lib/providers/presets';

export function ModelPicker() {
  const [open, setOpen] = useState(false);
  const selected = useSettingsStore((s) => s.selectedModel);
  const providers = useSettingsStore((s) => s.providers);
  const selectModel = useSettingsStore((s) => s.selectModel);

  const label = (() => {
    if (!selected) return '选择模型';
    const preset = PRESETS.find((p) => p.id === selected.providerId);
    if (!preset) return selected.modelId;
    const m = preset.models.find((x) => x.id === selected.modelId);
    return `${preset.name} · ${m?.name ?? selected.modelId}`;
  })();

  const enabled = (id: string) =>
    Boolean(providers[id]?.apiKey && providers[id]?.enabled);

  const allModels = PRESETS.flatMap((p) => {
    const customs = providers[p.id]?.customModels ?? [];
    const list = [...p.models, ...customs];
    return list.map((m) => ({ preset: p, model: m }));
  });

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted"
      >
        {label} <ChevronDown size={14} />
      </button>
      {open && (
        <div className="absolute z-10 mt-1 max-h-80 w-72 overflow-auto rounded-md border border-border bg-background shadow-lg">
          {allModels.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">无可用模型</p>
          ) : (
            allModels.map(({ preset, model }) => {
              const ok = enabled(preset.id);
              return (
                <button
                  key={`${preset.id}-${model.id}`}
                  disabled={!ok}
                  onClick={() => {
                    selectModel({ providerId: preset.id, modelId: model.id });
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                >
                  <span>{model.name}</span>
                  <span className="text-xs text-muted-foreground">{preset.name}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: TopBar**

```tsx
'use client';
import { ModelPicker } from '@/components/chat/ModelPicker';

export function TopBar() {
  return (
    <header className="flex items-center justify-between border-b border-border bg-background px-4 py-2">
      <ModelPicker />
    </header>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/chat/ModelPicker.tsx src/components/layout/TopBar.tsx
git commit -m "feat(ui): add model picker and top bar"
```

---

## Task 24: MessageBubble + MessageList

**Files:**
- Create: `src/components/chat/MessageBubble.tsx`, `src/components/chat/MessageList.tsx`

- [ ] **Step 1: MessageBubble** (M1: plain text only)

```tsx
'use client';
import { RefreshCw, Copy } from 'lucide-react';
import { memo, useState } from 'react';
import type { Message } from '@/types';
import { useChatStore } from '@/store/useChatStore';

export const MessageBubble = memo(function MessageBubble({ msg }: { msg: Message }) {
  const isUser = msg.role === 'user';
  const retry = useChatStore((s) => s.retryMessage);
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    await navigator.clipboard.writeText(msg.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`group max-w-[80%] rounded-lg px-3 py-2 text-sm ${
          isUser ? 'bg-primary text-primary-foreground' : 'bg-muted'
        }`}
      >
        <pre className="whitespace-pre-wrap break-words font-sans">
          {msg.content}
          {msg.status === 'streaming' && <span className="ml-0.5 animate-pulse">▌</span>}
        </pre>
        {msg.status === 'error' && (
          <p className="mt-1 text-xs text-destructive">出错：{msg.errorMessage}</p>
        )}
        <div className="mt-1 flex gap-2 opacity-0 transition group-hover:opacity-100">
          <button onClick={onCopy} aria-label="复制" className="text-xs">
            <Copy size={12} className="inline" /> {copied ? '已复制' : '复制'}
          </button>
          {msg.role === 'assistant' && msg.status === 'error' && (
            <button onClick={() => retry(msg.id)} aria-label="重试" className="text-xs">
              <RefreshCw size={12} className="inline" /> 重试
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
```

- [ ] **Step 2: MessageList**

```tsx
'use client';
import { useEffect, useRef } from 'react';
import { useChatStore } from '@/store/useChatStore';
import { MessageBubble } from './MessageBubble';

export function MessageList() {
  const activeId = useChatStore((s) => s.activeConversationId);
  const messages = useChatStore((s) => (activeId ? s.messagesByConv[activeId] ?? [] : []));
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        开始一段对话吧
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
      {messages.map((m) => (
        <MessageBubble key={m.id} msg={m} />
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/chat/MessageBubble.tsx src/components/chat/MessageList.tsx
git commit -m "feat(chat): add message bubble and list"
```

---

## Task 25: Composer (with IME-safe Enter)

**Files:**
- Create: `src/components/chat/Composer.tsx`, `src/components/chat/Composer.test.tsx`

- [ ] **Step 1: Test**

```tsx
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Composer } from './Composer';
import { useChatStore } from '@/store/useChatStore';

beforeEach(() => {
  useChatStore.setState({
    conversations: [],
    activeConversationId: null,
    messagesByConv: {},
    streamingMessageId: null,
    abortController: null,
  });
});

describe('Composer', () => {
  it('Enter sends, Shift+Enter inserts newline', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    useChatStore.setState({ sendMessage: send } as any);
    const user = userEvent.setup();
    render(<Composer />);
    const ta = screen.getByPlaceholderText('输入消息…') as HTMLTextAreaElement;
    await user.type(ta, 'hello');
    await user.keyboard('{Enter}');
    expect(send).toHaveBeenCalledWith('hello');
    await user.type(ta, 'a{Shift>}{Enter}{/Shift}b');
    expect(ta.value).toContain('\n');
  });

  it('does not send during IME composition', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    useChatStore.setState({ sendMessage: send } as any);
    const user = userEvent.setup();
    render(<Composer />);
    const ta = screen.getByPlaceholderText('输入消息…');
    await user.click(ta);
    await user.type(ta, '你');
    ta.dispatchEvent(new CompositionEvent('compositionstart'));
    await user.keyboard('{Enter}');
    expect(send).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Implement**

```tsx
'use client';
import { Send, Square } from 'lucide-react';
import { useRef, useState } from 'react';
import { useChatStore } from '@/store/useChatStore';
import { Button } from '@/components/ui/Button';

export function Composer() {
  const [text, setText] = useState('');
  const composing = useRef(false);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const stop = useChatStore((s) => s.stopGeneration);
  const streaming = useChatStore((s) => s.streamingMessageId !== null);

  const onSend = async () => {
    const t = text.trim();
    if (!t || streaming) return;
    setText('');
    await sendMessage(t);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !composing.current) {
      e.preventDefault();
      onSend();
    }
  };

  return (
    <div className="border-t border-border bg-background p-3">
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => (composing.current = false)}
          placeholder="输入消息…"
          rows={2}
          className="max-h-[200px] flex-1 resize-none rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        {streaming ? (
          <Button onClick={stop} variant="destructive" aria-label="停止">
            <Square size={16} />
          </Button>
        ) : (
          <Button onClick={onSend} disabled={!text.trim()} aria-label="发送">
            <Send size={16} />
          </Button>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Run test**

Run: `pnpm test src/components/chat/Composer.test.tsx`
Expected: 2 passed.

- [ ] **Step 4: Commit**

```bash
git add src/components/chat/Composer.tsx src/components/chat/Composer.test.tsx
git commit -m "feat(chat): add composer with ime-safe enter handling"
```

---

## Task 26: EmptyState

**Files:**
- Create: `src/components/chat/EmptyState.tsx`

- [ ] **Step 1: Component**

```tsx
'use client';
import Link from 'next/link';
import { Settings as SettingsIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <h2 className="text-xl font-semibold">欢迎使用 Pencil</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        这是一个本地优先的 AI 聊天应用。所有 API Key 与会话仅存储在你的浏览器内，不会上传任何服务器。
      </p>
      <Link href="/settings">
        <Button>
          <SettingsIcon size={16} /> 前往设置配置首个模型
        </Button>
      </Link>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/chat/EmptyState.tsx
git commit -m "feat(chat): add empty state guide"
```

---

## Task 27: Settings page (M1 minimal)

**Files:**
- Create: `src/components/settings/ProviderCard.tsx`, `src/app/settings/page.tsx`

- [ ] **Step 1: ProviderCard**

```tsx
'use client';
import { Eye, EyeOff, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { ProviderPreset } from '@/lib/providers/types';

export function ProviderCard({ preset }: { preset: ProviderPreset }) {
  const cred = useSettingsStore((s) => s.providers[preset.id]);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const setBaseURL = useSettingsStore((s) => s.setBaseURL);
  const [show, setShow] = useState(false);

  return (
    <section className="rounded-lg border border-border bg-background p-4">
      <header className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-semibold">{preset.name}</h3>
        {preset.keyURL && (
          <a
            href={preset.keyURL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            获取 Key <ExternalLink size={12} />
          </a>
        )}
      </header>

      <label className="mb-3 block">
        <span className="mb-1 block text-xs text-muted-foreground">API Key</span>
        <div className="flex gap-2">
          <Input
            type={show ? 'text' : 'password'}
            value={cred?.apiKey ?? ''}
            onChange={(e) => setApiKey(preset.id, e.target.value)}
            placeholder="sk-..."
          />
          <Button variant="ghost" onClick={() => setShow((v) => !v)} aria-label="切换显示">
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </Button>
        </div>
      </label>

      <label className="block">
        <span className="mb-1 block text-xs text-muted-foreground">
          Base URL（可选，留空使用默认 {preset.baseURL || '需自行填写'}）
        </span>
        <Input
          value={cred?.baseURL ?? ''}
          onChange={(e) => setBaseURL(preset.id, e.target.value)}
          placeholder={preset.baseURL || 'https://...'}
        />
      </label>

      {preset.models.length > 0 && (
        <div className="mt-3 text-xs text-muted-foreground">
          内置模型：{preset.models.map((m) => m.name).join('、')}
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 2: Settings page**

```tsx
'use client';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useHydration } from '@/hooks/useHydration';
import { ProviderCard } from '@/components/settings/ProviderCard';
import { PRESETS } from '@/lib/providers/presets';

export default function SettingsPage() {
  const ready = useHydration();
  if (!ready) return <div className="p-8 text-muted-foreground">载入中…</div>;

  return (
    <div className="mx-auto max-w-2xl p-6">
      <Link
        href="/home"
        className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft size={16} /> 返回
      </Link>
      <h1 className="mb-1 text-2xl font-bold">设置</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        所有 API Key 与会话仅保存在你的浏览器（IndexedDB），不会上传任何服务器。
      </p>
      <div className="space-y-4">
        {PRESETS.map((p) => (
          <ProviderCard key={p.id} preset={p} />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/settings/ProviderCard.tsx src/app/settings/page.tsx
git commit -m "feat(settings): add minimal settings page with provider cards"
```

---

## Task 28: README + manual acceptance

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Replace `README.md`**

```markdown
# Pencil

> 开源、纯前端、本地优先的多模型 AI 聊天应用。

[![CI](https://github.com/wangkai/pencil/actions/workflows/ci.yml/badge.svg)](https://github.com/wangkai/pencil/actions/workflows/ci.yml)

## 状态

正在迭代 M1 — Walking Skeleton。详见 `docs/superpowers/specs/2026-05-06-pencil-design.md` 与 `docs/superpowers/plans/2026-05-06-pencil-m1-walking-skeleton.md`。

## 开发

```bash
pnpm install
pnpm dev
```

打开 http://localhost:3000，会自动跳转到 `/home`。首次访问需进入 `/settings` 配置任意一个 OpenAI 兼容模型的 API Key。

## 安全

API Key 与会话历史仅保存在浏览器 IndexedDB，不会上传任何服务器。请勿在公共电脑上保存 Key。

## License

Apache-2.0
```

- [ ] **Step 2: Run full check**

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Expected: all green.

- [ ] **Step 3: Manual acceptance test**

Run: `pnpm dev`

- [ ] Open http://localhost:3000 → redirects to `/home`
- [ ] Empty state shows "前往设置配置首个模型"
- [ ] Click → `/settings`
- [ ] Fill OpenAI API Key (real key)
- [ ] Back to `/home` → ModelPicker shows OpenAI models, pick one
- [ ] Send "hello" → see streaming reply word-by-word
- [ ] Click stop mid-stream → text stops, message stays as `complete`
- [ ] Refresh page → conversation and message persist
- [ ] Delete conversation → confirms removed from sidebar
- [ ] New conversation → creates a fresh empty chat

If all checks pass, M1 is done.

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: update readme for m1 status"
```

---

## Done — M1 Definition of Complete

- ✅ All 28 tasks committed
- ✅ `pnpm typecheck && pnpm lint && pnpm test && pnpm build` all green
- ✅ Coverage ≥ 80% lines / functions / statements (≥ 70% branches)
- ✅ CI green on the resulting branch
- ✅ Manual acceptance checklist above passes against a real OpenAI key

When all the above hold, hand off to **M2 plan writing** (Anthropic + Gemini adapters, all 7 presets, full ProviderCard with model toggles + 测试连接, markdown rendering, error toasts).
