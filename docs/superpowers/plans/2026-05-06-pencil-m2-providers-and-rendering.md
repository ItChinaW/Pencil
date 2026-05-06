# Pencil M2 — Providers & Rendering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand Pencil from a single-provider walking skeleton into a real multi-provider chat client: Anthropic + Gemini adapters, 7 built-in providers, full Markdown / code / math rendering, error toasts, test-connection button, and a DangerZone for data wipe.

**Architecture:** Two new adapters slot into the existing `ProviderAdapter` interface (Anthropic uses its own SSE event types; Gemini uses SSE with `alt=sse`). Markdown rendering replaces the plain-text `<pre>` after a message finishes streaming. A minimal toast system replaces today's silent failures.

**Tech Stack adds:** `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `katex` (CSS), `shiki`, `clsx` (optional), `sonner` (toast lib — small, headless-friendly).

**Reference:** M1 plan `docs/superpowers/plans/2026-05-06-pencil-m1-walking-skeleton.md` (must be merged first), spec `docs/superpowers/specs/2026-05-06-pencil-design.md` §5–§9.

**Out of scope for M2 (deferred to M3):** theme toggle, i18n, mobile responsive polish, auto-generated titles, Changesets / release / preview workflows, full README rewrite (Quick Start sections).

---

## File Structure (added/modified in M2)

```
package.json                                                MODIFY (add deps)
src/app/globals.css                                         MODIFY (import katex.css)

src/lib/providers/anthropic.ts                              NEW
src/lib/providers/anthropic.test.ts                         NEW
src/lib/providers/gemini.ts                                 NEW
src/lib/providers/gemini.test.ts                            NEW
src/lib/providers/registry.ts                               MODIFY (register both)
src/lib/providers/registry.test.ts                          MODIFY (drop the "throws" case for anthropic/gemini)
src/lib/providers/presets.ts                                MODIFY (add 6 more presets)
src/lib/providers/test-connection.ts                        NEW
src/lib/providers/streaming/ndjson.ts                       (Gemini may use NDJSON fallback — only if needed)
tests/fixtures/anthropic/simple.txt                         NEW
tests/fixtures/gemini/simple.txt                            NEW

src/lib/markdown/MarkdownRenderer.tsx                       NEW
src/lib/markdown/CodeBlock.tsx                              NEW
src/lib/markdown/shiki.ts                                   NEW (lazy highlighter singleton)

src/components/chat/MessageBubble.tsx                       MODIFY (use MarkdownRenderer when complete)

src/components/ui/Toast.tsx                                 NEW (sonner re-export + helpers)
src/app/layout.tsx                                          MODIFY (mount <Toaster/>)
src/store/useChatStore.ts                                   MODIFY (toast on error)

src/components/settings/ProviderCard.tsx                    MODIFY (add 测试连接 button)
src/components/settings/CustomProviderCard.tsx              MODIFY (add 测试连接 button)
src/components/settings/DangerZone.tsx                      NEW
src/app/settings/page.tsx                                   MODIFY (add DangerZone section)
```

---

## Task 1: Anthropic adapter (TDD)

Anthropic streams SSE with named events: `message_start`, `content_block_start`, `content_block_delta` (carries `delta.text`), `message_delta` (final usage), `message_stop`. Auth via `x-api-key` + `anthropic-version` header. Endpoint: `POST {baseURL}/v1/messages`.

**Files:**

- Create: `tests/fixtures/anthropic/simple.txt`, `src/lib/providers/anthropic.test.ts`, `src/lib/providers/anthropic.ts`

- [ ] **Step 1: Create fixture**

`tests/fixtures/anthropic/simple.txt`:

```
event: message_start
data: {"type":"message_start","message":{"id":"msg_1","role":"assistant","content":[],"model":"claude-haiku-4-5-20251001","usage":{"input_tokens":5,"output_tokens":0}}}

event: content_block_start
data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":" world"}}

event: content_block_stop
data: {"type":"content_block_stop","index":0}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}

event: message_stop
data: {"type":"message_stop"}

```

- [ ] **Step 2: Write failing tests**

`src/lib/providers/anthropic.test.ts`:

```ts
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import fs from 'node:fs';
import path from 'node:path';
import { anthropicAdapter } from './anthropic';
import type { ChatChunk } from './types';

const fixturePath = (n: string) => path.join(__dirname, '../../../tests/fixtures/anthropic', n);

const server = setupServer();
beforeEach(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  server.close();
});

const sse = (body: string) =>
  new HttpResponse(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

async function collect(it: AsyncIterable<ChatChunk>) {
  const out: ChatChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

describe('anthropicAdapter', () => {
  it('streams text deltas and emits done with usage', async () => {
    const body = fs.readFileSync(fixturePath('simple.txt'), 'utf-8');
    server.use(http.post('https://api.anthropic.com/v1/messages', () => sse(body)));
    const chunks = await collect(
      anthropicAdapter.chat({
        apiKey: 'sk-ant',
        baseURL: 'https://api.anthropic.com',
        model: 'claude-haiku-4-5-20251001',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    const deltas = chunks
      .filter((c): c is Extract<ChatChunk, { type: 'text' }> => c.type === 'text')
      .map((c) => c.delta);
    expect(deltas).toEqual(['Hello', ' world']);
    expect(chunks[chunks.length - 1].type).toBe('done');
  });

  it('returns auth error on 401', async () => {
    server.use(
      http.post('https://api.anthropic.com/v1/messages', () =>
        HttpResponse.json({ error: { message: 'invalid' } }, { status: 401 }),
      ),
    );
    const chunks = await collect(
      anthropicAdapter.chat({
        apiKey: 'bad',
        baseURL: 'https://api.anthropic.com',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'auth' });
  });

  it('separates system message into top-level system field', async () => {
    let captured: { system?: string; messages?: Array<{ role: string }> } = {};
    server.use(
      http.post('https://api.anthropic.com/v1/messages', async ({ request }) => {
        captured = (await request.json()) as typeof captured;
        return sse(fs.readFileSync(fixturePath('simple.txt'), 'utf-8'));
      }),
    );
    await collect(
      anthropicAdapter.chat({
        apiKey: 'k',
        baseURL: 'https://api.anthropic.com',
        model: 'm',
        messages: [
          { role: 'system', content: 'you are helpful' },
          { role: 'user', content: 'hi' },
        ],
      }),
    );
    expect(captured.system).toBe('you are helpful');
    expect(captured.messages?.map((m) => m.role)).toEqual(['user']);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm test src/lib/providers/anthropic.test.ts`
Expected: module not found.

- [ ] **Step 4: Implement adapter**

`src/lib/providers/anthropic.ts`:

```ts
import { parseSSE } from '@/lib/streaming/sse';
import type { ErrorCode } from '@/types';
import type { ChatChunk, ChatMessage, ChatRequest, ProviderAdapter } from './types';

function statusToCode(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  return 'unknown';
}

interface AnthropicEventData {
  type?: string;
  delta?: { type?: string; text?: string };
  usage?: { input_tokens?: number; output_tokens?: number };
}

export const anthropicAdapter: ProviderAdapter = {
  id: 'anthropic',
  async *chat(req: ChatRequest): AsyncIterable<ChatChunk> {
    const url = `${req.baseURL.replace(/\/$/, '')}/v1/messages`;
    const systemMsg = req.messages.find((m) => m.role === 'system');
    const nonSystem: ChatMessage[] = req.messages.filter((m) => m.role !== 'system');

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': req.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: req.model,
          max_tokens: 4096,
          stream: true,
          ...(systemMsg ? { system: systemMsg.content } : {}),
          messages: nonSystem.map((m) => ({ role: m.role, content: m.content })),
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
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
        const j = (await response.json()) as { error?: { message?: string } };
        if (j?.error?.message) message = j.error.message;
      } catch {
        /* ignore */
      }
      yield { type: 'error', code, message };
      return;
    }

    let inputTokens = 0;
    let outputTokens = 0;
    try {
      for await (const evt of parseSSE(response.body)) {
        let parsed: AnthropicEventData;
        try {
          parsed = JSON.parse(evt.data) as AnthropicEventData;
        } catch {
          continue;
        }
        if (parsed.type === 'content_block_delta' && parsed.delta?.type === 'text_delta') {
          yield { type: 'text', delta: parsed.delta.text ?? '' };
        }
        if (parsed.type === 'message_start' && parsed.usage?.input_tokens !== undefined) {
          inputTokens = parsed.usage.input_tokens;
        }
        if (parsed.type === 'message_delta' && parsed.usage?.output_tokens !== undefined) {
          outputTokens = parsed.usage.output_tokens;
        }
        if (parsed.type === 'message_stop') break;
      }
      yield {
        type: 'done',
        usage: { promptTokens: inputTokens, completionTokens: outputTokens },
      };
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') {
        yield { type: 'done' };
        return;
      }
      yield { type: 'error', code: 'network', message: err.message };
    }
  },
};
```

- [ ] **Step 5: Run tests**

Run: `pnpm test src/lib/providers/anthropic.test.ts`
Expected: 3 passed.

- [ ] **Step 6: Commit**

```bash
git add src/lib/providers/anthropic.ts src/lib/providers/anthropic.test.ts tests/fixtures/anthropic/
git commit -m "feat(providers): add anthropic streaming adapter"
```

---

## Task 2: Gemini adapter (TDD)

Gemini streams via `POST {baseURL}/v1beta/models/{model}:streamGenerateContent?alt=sse&key={apiKey}`. Each SSE `data:` is `{candidates: [{content: {parts: [{text}]}}], usageMetadata: {...}}`.

**Files:**

- Create: `tests/fixtures/gemini/simple.txt`, `src/lib/providers/gemini.test.ts`, `src/lib/providers/gemini.ts`

- [ ] **Step 1: Create fixture**

`tests/fixtures/gemini/simple.txt`:

```
data: {"candidates":[{"content":{"parts":[{"text":"Hello"}],"role":"model"}}]}

data: {"candidates":[{"content":{"parts":[{"text":" world"}],"role":"model"}}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":2,"totalTokenCount":7}}

```

- [ ] **Step 2: Write failing tests**

`src/lib/providers/gemini.test.ts`:

```ts
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import fs from 'node:fs';
import path from 'node:path';
import { geminiAdapter } from './gemini';
import type { ChatChunk } from './types';

const fixturePath = (n: string) => path.join(__dirname, '../../../tests/fixtures/gemini', n);

const server = setupServer();
beforeEach(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  server.close();
});

const sse = (body: string) =>
  new HttpResponse(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

async function collect(it: AsyncIterable<ChatChunk>) {
  const out: ChatChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

const BASE = 'https://generativelanguage.googleapis.com';

describe('geminiAdapter', () => {
  it('streams text deltas and emits done with usage', async () => {
    const body = fs.readFileSync(fixturePath('simple.txt'), 'utf-8');
    server.use(
      http.post(`${BASE}/v1beta/models/gemini-2.5-flash:streamGenerateContent`, () => sse(body)),
    );
    const chunks = await collect(
      geminiAdapter.chat({
        apiKey: 'k',
        baseURL: BASE,
        model: 'gemini-2.5-flash',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    const deltas = chunks
      .filter((c): c is Extract<ChatChunk, { type: 'text' }> => c.type === 'text')
      .map((c) => c.delta);
    expect(deltas).toEqual(['Hello', ' world']);
    const last = chunks[chunks.length - 1];
    expect(last.type).toBe('done');
    if (last.type === 'done') {
      expect(last.usage).toEqual({ promptTokens: 5, completionTokens: 2 });
    }
  });

  it('passes apiKey via querystring and maps assistant→model role', async () => {
    let capturedURL = '';
    let capturedBody: { contents?: Array<{ role: string }> } = {};
    server.use(
      http.post(
        `${BASE}/v1beta/models/gemini-2.5-flash:streamGenerateContent`,
        async ({ request }) => {
          capturedURL = request.url;
          capturedBody = (await request.json()) as typeof capturedBody;
          return sse(fs.readFileSync(fixturePath('simple.txt'), 'utf-8'));
        },
      ),
    );
    await collect(
      geminiAdapter.chat({
        apiKey: 'sk-test',
        baseURL: BASE,
        model: 'gemini-2.5-flash',
        messages: [
          { role: 'user', content: 'q1' },
          { role: 'assistant', content: 'a1' },
          { role: 'user', content: 'q2' },
        ],
      }),
    );
    expect(capturedURL).toContain('key=sk-test');
    expect(capturedURL).toContain('alt=sse');
    expect(capturedBody.contents?.map((c) => c.role)).toEqual(['user', 'model', 'user']);
  });

  it('returns auth error on 403', async () => {
    server.use(
      http.post(`${BASE}/v1beta/models/gemini-2.5-flash:streamGenerateContent`, () =>
        HttpResponse.json({ error: { message: 'denied' } }, { status: 403 }),
      ),
    );
    const chunks = await collect(
      geminiAdapter.chat({
        apiKey: 'k',
        baseURL: BASE,
        model: 'gemini-2.5-flash',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    );
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'auth' });
  });
});
```

- [ ] **Step 3: Implement adapter**

`src/lib/providers/gemini.ts`:

```ts
import { parseSSE } from '@/lib/streaming/sse';
import type { ErrorCode } from '@/types';
import type { ChatChunk, ChatMessage, ChatRequest, ProviderAdapter } from './types';

function statusToCode(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  return 'unknown';
}

interface GeminiEventData {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

function toGeminiContents(messages: ChatMessage[]) {
  return messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
}

export const geminiAdapter: ProviderAdapter = {
  id: 'gemini',
  async *chat(req: ChatRequest): AsyncIterable<ChatChunk> {
    const systemMsg = req.messages.find((m) => m.role === 'system');
    const url =
      `${req.baseURL.replace(/\/$/, '')}/v1beta/models/${req.model}:streamGenerateContent` +
      `?alt=sse&key=${encodeURIComponent(req.apiKey)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: toGeminiContents(req.messages),
          ...(systemMsg ? { systemInstruction: { parts: [{ text: systemMsg.content }] } } : {}),
          ...(req.temperature !== undefined
            ? { generationConfig: { temperature: req.temperature } }
            : {}),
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
        const j = (await response.json()) as { error?: { message?: string } };
        if (j?.error?.message) message = j.error.message;
      } catch {
        /* ignore */
      }
      yield { type: 'error', code, message };
      return;
    }

    let promptTokens = 0;
    let completionTokens = 0;
    try {
      for await (const evt of parseSSE(response.body)) {
        let parsed: GeminiEventData;
        try {
          parsed = JSON.parse(evt.data) as GeminiEventData;
        } catch {
          continue;
        }
        const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text === 'string') yield { type: 'text', delta: text };
        if (parsed.usageMetadata) {
          promptTokens = parsed.usageMetadata.promptTokenCount ?? promptTokens;
          completionTokens = parsed.usageMetadata.candidatesTokenCount ?? completionTokens;
        }
      }
      yield { type: 'done', usage: { promptTokens, completionTokens } };
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') {
        yield { type: 'done' };
        return;
      }
      yield { type: 'error', code: 'network', message: err.message };
    }
  },
};
```

- [ ] **Step 4: Run tests**

Run: `pnpm test src/lib/providers/gemini.test.ts`
Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/providers/gemini.ts src/lib/providers/gemini.test.ts tests/fixtures/gemini/
git commit -m "feat(providers): add gemini streaming adapter"
```

---

## Task 3: Register both adapters

**Files:**

- Modify: `src/lib/providers/registry.ts`, `src/lib/providers/registry.test.ts`

- [ ] **Step 1: Update registry**

`src/lib/providers/registry.ts`:

```ts
import { anthropicAdapter } from './anthropic';
import { geminiAdapter } from './gemini';
import { openaiCompatibleAdapter } from './openai-compatible';
import type { AdapterId, ProviderAdapter } from './types';

const ADAPTERS: Record<AdapterId, ProviderAdapter> = {
  'openai-compatible': openaiCompatibleAdapter,
  anthropic: anthropicAdapter,
  gemini: geminiAdapter,
};

export function getAdapter(id: AdapterId): ProviderAdapter {
  return ADAPTERS[id];
}
```

- [ ] **Step 2: Update test (drop "throws" case for unimplemented)**

Replace `src/lib/providers/registry.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { getAdapter } from './registry';

describe('getAdapter', () => {
  it.each(['openai-compatible', 'anthropic', 'gemini'] as const)('returns %s adapter', (id) => {
    expect(getAdapter(id).id).toBe(id);
  });
});
```

- [ ] **Step 3: Run all provider tests**

Run: `pnpm test src/lib/providers/`
Expected: all passed.

- [ ] **Step 4: Commit**

```bash
git add src/lib/providers/registry.ts src/lib/providers/registry.test.ts
git commit -m "feat(providers): register anthropic and gemini in adapter registry"
```

---

## Task 4: Add 6 more built-in presets

**Files:**

- Modify: `src/lib/providers/presets.ts`

- [ ] **Step 1: Replace `presets.ts`**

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
    baseURL: '',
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
];

export function getBuiltinPreset(id: string): ProviderPreset | undefined {
  return PRESETS.find((p) => p.id === id);
}
```

> Note: Xiaomi baseURL is left blank — user fills in after consulting Xiaomi's docs at deploy time. This avoids shipping an unverified URL.

- [ ] **Step 2: Verify no test breakage**

Run: `pnpm test`
Expected: all passed.

- [ ] **Step 3: Commit**

```bash
git add src/lib/providers/presets.ts
git commit -m "feat(providers): add 6 more built-in providers"
```

---

## Task 5: Test connection helper + UI buttons

A "测试连接" button calls `chat()` with one tiny message and inspects whether the first chunk is `text` (success) or `error` (with code).

**Files:**

- Create: `src/lib/providers/test-connection.ts`
- Modify: `src/components/settings/ProviderCard.tsx`, `src/components/settings/CustomProviderCard.tsx`

- [ ] **Step 1: Create helper**

```ts
// src/lib/providers/test-connection.ts
import { getAdapter } from './registry';
import type { ProviderPreset } from './types';

export type TestResult = { ok: true } | { ok: false; message: string };

export async function testConnection(
  preset: ProviderPreset,
  apiKey: string,
  baseURL: string,
  modelId: string,
): Promise<TestResult> {
  const adapter = getAdapter(preset.adapter);
  try {
    const ac = new AbortController();
    const it = adapter.chat({
      apiKey,
      baseURL,
      model: modelId,
      messages: [{ role: 'user', content: 'ping' }],
      signal: ac.signal,
    });
    for await (const c of it) {
      if (c.type === 'text') {
        ac.abort();
        return { ok: true };
      }
      if (c.type === 'error') return { ok: false, message: c.message };
      if (c.type === 'done') return { ok: true };
    }
    return { ok: false, message: '未收到响应' };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
```

- [ ] **Step 2: Add 测试连接 button to `ProviderCard`**

Insert after the "拉取模型列表" button block:

```tsx
// near top of file
import { testConnection } from '@/lib/providers/test-connection';
// ...

const [testing, setTesting] = useState(false);
const [testMsg, setTestMsg] = useState<string | null>(null);

const onTest = async () => {
  if (!cred?.apiKey) return setTestMsg('请先填入 API Key');
  const modelId = preset.models[0]?.id ?? customModels[0]?.id;
  if (!modelId) return setTestMsg('请先添加至少一个模型');
  setTesting(true);
  setTestMsg(null);
  const res = await testConnection(preset, cred.apiKey, cred.baseURL || preset.baseURL, modelId);
  setTesting(false);
  setTestMsg(res.ok ? '✓ 连接正常' : `✗ ${res.message}`);
};
```

In the JSX, add next to the fetch button:

```tsx
<Button variant="ghost" onClick={() => void onTest()} disabled={testing}>
  {testing ? '测试中…' : '测试连接'}
</Button>
```

And render `{testMsg}` next to (or below) the existing `{fetchMsg}` paragraph.

- [ ] **Step 3: Mirror the same change in `CustomProviderCard`** (use `preset.models[0]?.id` since custom providers don't have static `models` separately).

- [ ] **Step 4: Run typecheck + tests**

Run: `pnpm typecheck && pnpm test`
Expected: green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/providers/test-connection.ts src/components/settings/
git commit -m "feat(settings): test connection button on provider cards"
```

---

## Task 6: Markdown renderer + code highlighting

**Files:**

- Modify: `package.json` (add deps)
- Create: `src/lib/markdown/MarkdownRenderer.tsx`, `src/lib/markdown/CodeBlock.tsx`, `src/lib/markdown/shiki.ts`
- Modify: `src/app/globals.css` (import katex)
- Modify: `src/components/chat/MessageBubble.tsx`

- [ ] **Step 1: Install deps**

Run: `pnpm add react-markdown remark-gfm remark-math rehype-katex katex shiki`

- [ ] **Step 2: Import KaTeX CSS**

Append to `src/app/globals.css`:

```css
@import 'katex/dist/katex.min.css';
```

- [ ] **Step 3: Lazy shiki singleton**

`src/lib/markdown/shiki.ts`:

```ts
import { createHighlighter, type Highlighter } from 'shiki';

let _hl: Promise<Highlighter> | null = null;

export function getHighlighter(): Promise<Highlighter> {
  if (!_hl) {
    _hl = createHighlighter({
      themes: ['github-light', 'github-dark'],
      langs: [
        'ts',
        'tsx',
        'js',
        'jsx',
        'json',
        'bash',
        'python',
        'go',
        'rust',
        'sql',
        'html',
        'css',
        'md',
      ],
    });
  }
  return _hl;
}
```

- [ ] **Step 4: Code block component**

`src/lib/markdown/CodeBlock.tsx`:

```tsx
'use client';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getHighlighter } from './shiki';

interface Props {
  code: string;
  lang?: string;
}

export function CodeBlock({ code, lang = 'text' }: Props) {
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const hl = await getHighlighter();
        if (cancelled) return;
        const supported = hl.getLoadedLanguages().includes(lang as never);
        const out = hl.codeToHtml(code, {
          lang: supported ? lang : 'text',
          theme: 'github-light',
        });
        if (!cancelled) setHtml(out);
      } catch {
        if (!cancelled) setHtml(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, lang]);

  const onCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className="my-2 overflow-hidden rounded-md border border-border bg-muted/40">
      <div className="flex items-center justify-between border-b border-border px-3 py-1 text-xs">
        <span className="text-muted-foreground">{lang}</span>
        <button
          onClick={() => void onCopy()}
          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? '已复制' : '复制'}
        </button>
      </div>
      {html ? (
        <div className="overflow-x-auto p-3 text-sm" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre className="overflow-x-auto p-3 text-sm">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Markdown renderer**

`src/lib/markdown/MarkdownRenderer.tsx`:

```tsx
'use client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { CodeBlock } from './CodeBlock';

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="prose-sm max-w-none break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
              {children}
            </a>
          ),
          code({ inline, className, children, ...props }) {
            const match = /language-(\w+)/.exec(className ?? '');
            const text = String(children).replace(/\n$/, '');
            if (inline) {
              return (
                <code className="rounded bg-muted px-1 py-0.5 text-[0.85em]" {...props}>
                  {children}
                </code>
              );
            }
            return <CodeBlock code={text} lang={match?.[1] ?? 'text'} />;
          },
          img: ({ src, alt }) => (
            <img src={src ?? ''} alt={alt ?? ''} className="my-2 max-w-full rounded" />
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
```

> Note: `react-markdown` v9 changed the `code` component signature — `inline` is no longer passed. If using v9, replace with: detect inline by absence of `match`. Adjust accordingly when running.

- [ ] **Step 6: Switch MessageBubble to markdown after stream completes**

In `src/components/chat/MessageBubble.tsx`, replace the `<pre>{msg.content}…</pre>` block with:

```tsx
{
  msg.status === 'streaming' || msg.role === 'user' ? (
    <pre className="whitespace-pre-wrap break-words font-sans">
      {msg.content}
      {msg.status === 'streaming' && <span className="ml-0.5 animate-pulse">▌</span>}
    </pre>
  ) : (
    <MarkdownRenderer content={msg.content} />
  );
}
```

Add `import { MarkdownRenderer } from '@/lib/markdown/MarkdownRenderer';` at top.

- [ ] **Step 7: Run all checks**

Run: `pnpm typecheck && pnpm test && pnpm build`
Expected: green.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(chat): markdown rendering with shiki and katex"
```

---

## Task 7: Toast notifications for errors

**Files:**

- Modify: `package.json` (add `sonner`)
- Create: `src/components/ui/Toast.tsx`
- Modify: `src/app/layout.tsx`, `src/store/useChatStore.ts`

- [ ] **Step 1: Install**

Run: `pnpm add sonner`

- [ ] **Step 2: Create wrapper**

`src/components/ui/Toast.tsx`:

```tsx
'use client';
import { Toaster as SonnerToaster, toast } from 'sonner';

export function Toaster() {
  return <SonnerToaster position="top-center" richColors />;
}

export const showError = (msg: string) => toast.error(msg);
export const showSuccess = (msg: string) => toast.success(msg);
```

- [ ] **Step 3: Mount in root layout**

`src/app/layout.tsx`:

```tsx
import './globals.css';
import type { Metadata } from 'next';
import { Toaster } from '@/components/ui/Toast';

export const metadata: Metadata = {
  title: 'Pencil',
  description: '本地优先的多模型 AI 聊天',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
```

- [ ] **Step 4: Wire toast in chat store**

In `src/store/useChatStore.ts`, in the error branch of the `for await` loop:

```ts
} else if (chunk.type === 'error') {
  finalStatus = 'error';
  errorMessage = chunk.message;
  // toast (lazy import to avoid circular)
  void import('@/components/ui/Toast').then(({ showError }) =>
    showError(`${codeLabel(chunk.code)}：${chunk.message}`),
  );
  flush();
  break;
}
```

Add helper at top of file:

```ts
function codeLabel(c: 'auth' | 'rate_limit' | 'network' | 'unknown'): string {
  return c === 'auth'
    ? '认证失败'
    : c === 'rate_limit'
      ? '速率限制'
      : c === 'network'
        ? '网络错误'
        : '请求失败';
}
```

- [ ] **Step 5: Verify**

Run: `pnpm typecheck && pnpm test && pnpm build`
Expected: green.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(ui): error toasts via sonner"
```

---

## Task 8: DangerZone (clear data)

**Files:**

- Modify: `src/lib/db/settings.ts` (already has `clearAllData`; add granular clears)
- Create: `src/components/settings/DangerZone.tsx`
- Modify: `src/app/settings/page.tsx`

- [ ] **Step 1: Add granular clears to db/settings.ts**

Append to `src/lib/db/settings.ts`:

```ts
import { resetDB } from './index';

export async function clearAllConversations(): Promise<void> {
  const db = (await import('./index')).getDB();
  await db.transaction('rw', db.conversations, db.messages, async () => {
    await db.conversations.clear();
    await db.messages.clear();
  });
}

export async function clearAllCredentials(): Promise<void> {
  const db = (await import('./index')).getDB();
  await db.credentials.clear();
}

export async function wipeEverything(): Promise<void> {
  await resetDB();
}
```

- [ ] **Step 2: DangerZone component**

`src/components/settings/DangerZone.tsx`:

```tsx
'use client';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { showSuccess } from '@/components/ui/Toast';
import { clearAllConversations, clearAllCredentials, wipeEverything } from '@/lib/db/settings';
import { useChatStore } from '@/store/useChatStore';
import { useSettingsStore } from '@/store/useSettingsStore';

export function DangerZone() {
  const onClearConvs = async () => {
    if (!confirm('清空所有会话与消息？此操作不可撤销。')) return;
    await clearAllConversations();
    useChatStore.setState({
      conversations: [],
      activeConversationId: null,
      messagesByConv: {},
    });
    showSuccess('已清空会话');
  };

  const onClearKeys = async () => {
    if (!confirm('清空所有 API Key？此操作不可撤销。')) return;
    await clearAllCredentials();
    useSettingsStore.setState({ providers: {} });
    showSuccess('已清空 Key');
  };

  const onWipe = async () => {
    if (!confirm('清空全部本地数据（会话、Key、设置）？此操作不可撤销。')) return;
    await wipeEverything();
    location.reload();
  };

  return (
    <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
      <h3 className="mb-3 text-base font-semibold text-destructive">危险操作</h3>
      <div className="flex flex-col gap-2">
        <Button variant="destructive" onClick={() => void onClearConvs()}>
          <Trash2 size={14} /> 清空所有会话
        </Button>
        <Button variant="destructive" onClick={() => void onClearKeys()}>
          <Trash2 size={14} /> 清空所有 API Key
        </Button>
        <Button variant="destructive" onClick={() => void onWipe()}>
          <Trash2 size={14} /> 清空全部本地数据
        </Button>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Mount in settings page**

In `src/app/settings/page.tsx`, after the custom providers section:

```tsx
import { DangerZone } from '@/components/settings/DangerZone';
// ...
<div className="mt-8">
  <DangerZone />
</div>;
```

- [ ] **Step 4: Verify**

Run: `pnpm typecheck && pnpm test && pnpm build`
Expected: green.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(settings): danger zone for clearing local data"
```

---

## Task 9: README provider list update + manual acceptance

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Append a "Supported providers" section** (above 安全 section):

```markdown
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
```

- [ ] **Step 2: Manual acceptance**

Run: `pnpm dev`

- [ ] Configure an Anthropic key → send a message → see streaming reply
- [ ] Configure a Gemini key → same
- [ ] Send a message that asks for a code block → see syntax highlighting + copy button
- [ ] Send a message that includes math (e.g., "用 KaTeX 写一个二次方程公式") → see rendered formula
- [ ] Trigger a 401 (use a wrong key) → see toast
- [ ] Click 测试连接 button → see ✓ or ✗ result
- [ ] Click DangerZone "清空所有会话" → confirm → sidebar empty
- [ ] Click "清空全部本地数据" → confirm → page reloads → empty state

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: list supported providers in m2"
```

---

## Done — M2 Definition of Complete

- ✅ All 9 tasks committed
- ✅ `pnpm typecheck && pnpm lint && pnpm test && pnpm build` all green
- ✅ All 3 adapters covered by fixture-driven tests (≥ 90% line coverage on `src/lib/providers/*`)
- ✅ Toast appears on auth/rate_limit/network/unknown errors
- ✅ Markdown / shiki / KaTeX render after stream completes; user/streaming bubbles still plain text
- ✅ DangerZone wipes work and trigger UI reset
- ✅ Manual acceptance against real Anthropic + Gemini keys passes

When the above hold, hand off to **M3 plan writing** (theme + i18n + mobile responsive + auto title + Changesets / release / preview workflows + full README).
