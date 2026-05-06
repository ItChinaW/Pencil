# Pencil M3 — UX Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 walking-skeleton 打磨为可日常使用：i18n（zh/en）、移动端抽屉、会话自动标题。

**Architecture:** 手写极简 i18n（无依赖，类型级 key 守卫）；`useMediaQuery` + Drawer 组件抽出 AppShell；自动标题复用现有 `ProviderAdapter` 抽象，仅多一个 `generateTitle` helper。

**Tech Stack adds:** 无（不引入 next-intl / react-i18next；不引入 PWA 工具）。

**Reference:** spec `docs/superpowers/specs/2026-05-06-pencil-m3-design.md`，前置 M2 已合并。

---

## File Structure

```
src/i18n/zh.ts                                  NEW
src/i18n/en.ts                                  NEW
src/i18n/index.ts                               NEW (Locale, useT, t)
src/i18n/index.test.ts                          NEW

src/store/useSettingsStore.ts                   MODIFY (locale field + setLocale + hydrate)

src/components/i18n/LocaleSwitcher.tsx          NEW

src/hooks/useMediaQuery.ts                      NEW
src/hooks/useMediaQuery.test.ts                 NEW

src/components/layout/Drawer.tsx                NEW
src/components/layout/Drawer.test.tsx           NEW
src/components/layout/MobileHeader.tsx          NEW
src/components/layout/AppShell.tsx              NEW

src/app/home/page.tsx                           MODIFY (wrap in AppShell)
src/components/chat/Composer.tsx                MODIFY (responsive padding + safe-area + i18n)
src/components/chat/Welcome.tsx                 MODIFY (responsive heading + i18n)
src/components/chat/MessageBubble.tsx           MODIFY (i18n)
src/components/sidebar/SidebarItem.tsx          MODIFY (✨ 按钮 + i18n)
src/components/sidebar/Sidebar.tsx              MODIFY (i18n)
src/app/settings/page.tsx                       MODIFY (responsive container + i18n)
src/components/settings/ProviderCard.tsx        MODIFY (i18n)
src/components/settings/CustomProviderCard.tsx  MODIFY (i18n)
src/components/settings/DangerZone.tsx          MODIFY (i18n)

src/lib/title/generate.ts                       NEW
src/lib/title/generate.test.ts                  NEW
```

---

## Task 1: i18n core — dictionary + useT (TDD)

**Files:**

- Create: `src/i18n/zh.ts`, `src/i18n/en.ts`, `src/i18n/index.ts`, `src/i18n/index.test.ts`
- Modify: `src/store/useSettingsStore.ts`

- [ ] **Step 1: Seed dictionaries with a tiny set first** (covers test cases; full migration in Task 5).

`src/i18n/zh.ts`:

```ts
export const zh = {
  'common.cancel': '取消',
  'common.confirm': '确认',
  'common.delete': '删除',
  'common.copy': '复制',
  'common.copied': '已复制',
  'common.retry': '重试',
  'common.save': '保存',
  'common.loading': '载入中…',
  'common.back': '返回',
  'composer.placeholder': '发送消息给 Pencil',
  'composer.stop': '停止',
  'composer.send': '发送',
  'welcome.heading': '我能为你做什么？',
  'welcome.suggest.summarize': '总结一段文字',
  'welcome.suggest.explain': '解释一段代码',
  'welcome.suggest.translate': '翻译成英文',
  'welcome.suggest.email': '写一封邮件',
  'sidebar.new': '新建会话',
  'sidebar.empty': '暂无会话',
  'sidebar.rename': '重命名',
  'sidebar.autoTitle': '自动生成标题',
  'sidebar.autoTitle.success': '已更新标题',
  'sidebar.autoTitle.failed': '生成失败：{message}',
  'settings.title': '设置',
  'settings.description':
    '所有 API Key 与会话仅保存在你的浏览器（IndexedDB），不会上传任何服务器。',
  'settings.providers': 'Providers',
  'settings.add': '添加',
  'settings.empty': '暂无自定义 provider。点击上方「添加」可接入任意 OpenAI 兼容端点。',
  'settings.testConnection': '测试连接',
  'settings.testing': '测试中…',
  'settings.testOk': '✓ 连接正常',
  'settings.fetchModels': '拉取模型列表',
  'settings.fetchOk': '拉取成功，共 {count} 个模型',
  'settings.needKey': '请先填入 API Key',
  'settings.needBaseURL': '请先填入 Base URL',
  'settings.needModel': '请先添加至少一个模型',
  'danger.title': '危险操作',
  'danger.clearConvs': '清空所有会话',
  'danger.clearKeys': '清空所有 API Key',
  'danger.wipe': '清空全部本地数据',
  'danger.confirmConvs': '清空所有会话与消息？此操作不可撤销。',
  'danger.confirmKeys': '清空所有 API Key？此操作不可撤销。',
  'danger.confirmWipe': '清空全部本地数据（会话、Key、设置）？此操作不可撤销。',
  'danger.clearedConvs': '已清空会话',
  'danger.clearedKeys': '已清空 Key',
  'error.auth': '认证失败',
  'error.rate_limit': '速率限制',
  'error.network': '网络错误',
  'error.unknown': '请求失败',
} as const;

export type TKey = keyof typeof zh;
```

`src/i18n/en.ts`:

```ts
import type { TKey } from './zh';

export const en: Record<TKey, string> = {
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.delete': 'Delete',
  'common.copy': 'Copy',
  'common.copied': 'Copied',
  'common.retry': 'Retry',
  'common.save': 'Save',
  'common.loading': 'Loading…',
  'common.back': 'Back',
  'composer.placeholder': 'Send a message to Pencil',
  'composer.stop': 'Stop',
  'composer.send': 'Send',
  'welcome.heading': 'How can I help you today?',
  'welcome.suggest.summarize': 'Summarize a passage',
  'welcome.suggest.explain': 'Explain some code',
  'welcome.suggest.translate': 'Translate to English',
  'welcome.suggest.email': 'Write an email',
  'sidebar.new': 'New chat',
  'sidebar.empty': 'No conversations yet',
  'sidebar.rename': 'Rename',
  'sidebar.autoTitle': 'Auto-generate title',
  'sidebar.autoTitle.success': 'Title updated',
  'sidebar.autoTitle.failed': 'Failed: {message}',
  'settings.title': 'Settings',
  'settings.description':
    'All API keys and conversations are stored only in your browser (IndexedDB).',
  'settings.providers': 'Providers',
  'settings.add': 'Add',
  'settings.empty':
    'No custom providers. Click "Add" above to connect any OpenAI-compatible endpoint.',
  'settings.testConnection': 'Test connection',
  'settings.testing': 'Testing…',
  'settings.testOk': '✓ Connection OK',
  'settings.fetchModels': 'Fetch model list',
  'settings.fetchOk': 'Fetched {count} models',
  'settings.needKey': 'Please enter an API key first',
  'settings.needBaseURL': 'Please enter a Base URL first',
  'settings.needModel': 'Please add at least one model',
  'danger.title': 'Danger zone',
  'danger.clearConvs': 'Clear all conversations',
  'danger.clearKeys': 'Clear all API keys',
  'danger.wipe': 'Wipe all local data',
  'danger.confirmConvs': 'Clear all conversations and messages? This cannot be undone.',
  'danger.confirmKeys': 'Clear all API keys? This cannot be undone.',
  'danger.confirmWipe':
    'Wipe all local data (conversations, keys, settings)? This cannot be undone.',
  'danger.clearedConvs': 'Conversations cleared',
  'danger.clearedKeys': 'Keys cleared',
  'error.auth': 'Authentication failed',
  'error.rate_limit': 'Rate limited',
  'error.network': 'Network error',
  'error.unknown': 'Request failed',
};
```

`src/i18n/index.ts`:

```ts
import { useSettingsStore } from '@/store/useSettingsStore';
import { en } from './en';
import { zh, type TKey } from './zh';

export type Locale = 'zh' | 'en';

const DICTS: Record<Locale, Record<TKey, string>> = { zh, en };

export function detectLocale(): Locale {
  if (typeof navigator === 'undefined') return 'zh';
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function translate(locale: Locale, key: TKey, vars?: Record<string, string>): string {
  const raw = DICTS[locale][key] ?? DICTS.en[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
}

export function useT(): (key: TKey, vars?: Record<string, string>) => string {
  const locale = useSettingsStore((s) => s.locale);
  return (key, vars) => translate(locale, key, vars);
}
```

- [ ] **Step 2: Failing test**

`src/i18n/index.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { translate } from './index';

describe('translate', () => {
  it('returns zh value', () => {
    expect(translate('zh', 'common.cancel')).toBe('取消');
  });

  it('returns en value', () => {
    expect(translate('en', 'common.cancel')).toBe('Cancel');
  });

  it('interpolates {name}', () => {
    expect(translate('zh', 'sidebar.autoTitle.failed', { message: 'oops' })).toBe('生成失败：oops');
  });

  it('falls back to key when var missing', () => {
    // @ts-expect-error testing missing var
    expect(translate('zh', 'sidebar.autoTitle.failed', {})).toContain('{message}');
  });
});
```

- [ ] **Step 3: Add `locale` to settings store**

In `src/store/useSettingsStore.ts`:

- Add to interface:
  ```ts
  locale: Locale;
  setLocale: (l: Locale) => Promise<void>;
  ```
- Import: `import { detectLocale, type Locale } from '@/i18n';`
- Initial state: `locale: 'zh',`
- Update `hydrate`:

  ```ts
  const [creds, selected, custom, savedLocale] = await Promise.all([
    listCredentials(),
    getSetting<ModelRef>('selectedModel'),
    getSetting<ProviderPreset[]>('customProviders'),
    getSetting<Locale>('locale'),
  ]);
  ```

  Then `set({ ..., locale: savedLocale ?? detectLocale() })`.

- Add action:

  ```ts
  setLocale: async (l) => {
    await setSetting('locale', l);
    set({ locale: l });
  },
  ```

- [ ] **Step 4: Run tests**

Run: `pnpm test src/i18n/`
Expected: 4 passed.

- [ ] **Step 5: Typecheck (catches en.ts missing keys)**

Run: `pnpm typecheck`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/i18n/ src/store/useSettingsStore.ts
git commit -m "feat(i18n): zh/en dictionaries with useT hook"
```

---

## Task 2: LocaleSwitcher

**Files:**

- Create: `src/components/i18n/LocaleSwitcher.tsx`

- [ ] **Step 1: Implement**

```tsx
'use client';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Locale } from '@/i18n';

export function LocaleSwitcher() {
  const locale = useSettingsStore((s) => s.locale);
  const setLocale = useSettingsStore((s) => s.setLocale);
  return (
    <select
      value={locale}
      onChange={(e) => void setLocale(e.target.value as Locale)}
      className="rounded-md border border-border bg-background px-2 py-1 text-xs"
      aria-label="Language"
    >
      <option value="zh">中</option>
      <option value="en">EN</option>
    </select>
  );
}
```

- [ ] **Step 2: Verify**

Run: `pnpm typecheck`
Expected: green.

- [ ] **Step 3: Commit**

```bash
git add src/components/i18n/
git commit -m "feat(i18n): locale switcher component"
```

---

## Task 3: useMediaQuery hook (TDD)

**Files:**

- Create: `src/hooks/useMediaQuery.ts`, `src/hooks/useMediaQuery.test.ts`

- [ ] **Step 1: Failing test**

```ts
// src/hooks/useMediaQuery.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMediaQuery } from './useMediaQuery';

interface FakeMQL {
  matches: boolean;
  media: string;
  listeners: Set<(e: MediaQueryListEvent) => void>;
  addEventListener(type: 'change', cb: (e: MediaQueryListEvent) => void): void;
  removeEventListener(type: 'change', cb: (e: MediaQueryListEvent) => void): void;
  dispatchEvent(e: MediaQueryListEvent): boolean;
}

function makeMQL(initial: boolean, media: string): FakeMQL {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  return {
    matches: initial,
    media,
    listeners,
    addEventListener: (_t, cb) => listeners.add(cb),
    removeEventListener: (_t, cb) => listeners.delete(cb),
    dispatchEvent: (e) => {
      listeners.forEach((cb) => cb(e));
      return true;
    },
  };
}

describe('useMediaQuery', () => {
  let mql: FakeMQL;
  beforeEach(() => {
    mql = makeMQL(false, '(max-width: 768px)');
    window.matchMedia = ((q: string) => {
      mql.media = q;
      return mql;
    }) as typeof window.matchMedia;
  });

  it('returns initial match', () => {
    mql.matches = true;
    const { result } = renderHook(() => useMediaQuery('(max-width: 768px)'));
    expect(result.current).toBe(true);
  });

  it('updates on change event', () => {
    const { result } = renderHook(() => useMediaQuery('(max-width: 768px)'));
    expect(result.current).toBe(false);
    act(() => {
      mql.matches = true;
      mql.dispatchEvent({ matches: true, media: mql.media } as MediaQueryListEvent);
    });
    expect(result.current).toBe(true);
  });
});
```

- [ ] **Step 2: Run — expected to fail (no module)**

Run: `pnpm test src/hooks/useMediaQuery.test.ts`
Expected: module not found.

- [ ] **Step 3: Implement**

```ts
// src/hooks/useMediaQuery.ts
import { useEffect, useState } from 'react';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(query);
    setMatches(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm test src/hooks/useMediaQuery.test.ts`
Expected: 2 passed.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useMediaQuery.ts src/hooks/useMediaQuery.test.ts
git commit -m "feat(hooks): useMediaQuery"
```

---

## Task 4: Drawer + MobileHeader + AppShell

**Files:**

- Create: `src/components/layout/Drawer.tsx`, `src/components/layout/Drawer.test.tsx`, `src/components/layout/MobileHeader.tsx`, `src/components/layout/AppShell.tsx`
- Modify: `src/app/home/page.tsx`

- [ ] **Step 1: Drawer component**

```tsx
// src/components/layout/Drawer.tsx
'use client';
import { useEffect } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export function Drawer({ open, onClose, children }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <div
      className={`fixed inset-0 z-40 transition-opacity ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-hidden={!open}
    >
      <button aria-label="关闭抽屉" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <aside
        className={`absolute left-0 top-0 h-full w-[80%] max-w-[320px] bg-background shadow-xl transition-transform ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        role="dialog"
        aria-modal="true"
      >
        {children}
      </aside>
    </div>
  );
}
```

- [ ] **Step 2: Drawer tests**

```tsx
// src/components/layout/Drawer.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Drawer } from './Drawer';

describe('Drawer', () => {
  it('calls onClose when backdrop is clicked', () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose}>
        <p>content</p>
      </Drawer>,
    );
    fireEvent.click(screen.getByLabelText('关闭抽屉'));
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onClose on Escape', () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose}>
        <p>content</p>
      </Drawer>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('hides backdrop when closed', () => {
    const { container } = render(
      <Drawer open={false} onClose={() => {}}>
        <p>content</p>
      </Drawer>,
    );
    const root = container.firstChild as HTMLElement;
    expect(root.className).toContain('opacity-0');
  });
});
```

Run: `pnpm test src/components/layout/Drawer.test.tsx`
Expected: 3 passed.

- [ ] **Step 3: MobileHeader**

```tsx
// src/components/layout/MobileHeader.tsx
'use client';
import { Menu } from 'lucide-react';
import { LocaleSwitcher } from '@/components/i18n/LocaleSwitcher';

export function MobileHeader({ onOpen, title }: { onOpen: () => void; title: string }) {
  return (
    <header className="flex h-12 items-center justify-between border-b border-border bg-background px-3 md:hidden">
      <button onClick={onOpen} aria-label="打开菜单" className="rounded p-1 hover:bg-muted">
        <Menu size={20} />
      </button>
      <h1 className="truncate text-sm font-medium">{title}</h1>
      <LocaleSwitcher />
    </header>
  );
}
```

- [ ] **Step 4: AppShell**

```tsx
// src/components/layout/AppShell.tsx
'use client';
import { useEffect, useState } from 'react';
import { useChatStore } from '@/store/useChatStore';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { Sidebar } from '@/components/sidebar/Sidebar';
import { Drawer } from './Drawer';
import { MobileHeader } from './MobileHeader';
import { useT } from '@/i18n';

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const isMobile = useMediaQuery('(max-width: 768px)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const activeId = useChatStore((s) => s.activeConversationId);
  const conv = useChatStore((s) => s.conversations.find((c) => c.id === activeId));

  // close drawer when conversation changes
  useEffect(() => {
    setDrawerOpen(false);
  }, [activeId]);

  if (isMobile) {
    return (
      <div className="flex h-screen flex-col">
        <MobileHeader onOpen={() => setDrawerOpen(true)} title={conv?.title ?? t('sidebar.new')} />
        <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
          <Sidebar />
        </Drawer>
        <main className="flex-1 overflow-hidden">{children}</main>
      </div>
    );
  }

  return (
    <div className="flex h-screen">
      <Sidebar />
      <main className="flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
```

- [ ] **Step 5: Wire AppShell into home page**

Modify `src/app/home/page.tsx`. Find the existing layout wrapper that includes `<Sidebar />` + main and replace with `<AppShell>{...main content...}</AppShell>`. Keep the welcome / chat switching logic untouched inside.

- [ ] **Step 6: Verify**

Run: `pnpm typecheck && pnpm test`
Expected: green.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(layout): mobile drawer with AppShell"
```

---

## Task 5: Migrate hardcoded strings to i18n keys

**Files:** sidebar, chat, settings, danger zone components.

This is mechanical replacement: import `useT`, replace literals with `t('key')`. After each file, the dictionary already has the key.

- [ ] **Step 1: Sidebar**

In `src/components/sidebar/Sidebar.tsx` and `SidebarItem.tsx`:

```tsx
import { useT } from '@/i18n';
// inside component:
const t = useT();
// replace "新建会话" → {t('sidebar.new')}, "暂无会话" → {t('sidebar.empty')}, "重命名" → t('sidebar.rename') (aria-labels too)
```

- [ ] **Step 2: Chat**

`Welcome.tsx`:

- `<h1>` text → `{t('welcome.heading')}`
- suggestion array → `[t('welcome.suggest.summarize'), t('welcome.suggest.explain'), t('welcome.suggest.translate'), t('welcome.suggest.email')]`

`Composer.tsx`:

- `placeholder="发送消息给 Pencil"` → `placeholder={t('composer.placeholder')}`
- aria-labels for send/stop → `t('composer.send')` / `t('composer.stop')`

`MessageBubble.tsx`:

- "复制" / "已复制" → `t('common.copy')` / `t('common.copied')`
- "重试" → `t('common.retry')`
- "出错：{msg.errorMessage}" — keep "出错：" as `t('error.unknown') + '：' + msg.errorMessage` OR add a new `error.prefix` key. Use `error.unknown` for now.

- [ ] **Step 3: Settings page + cards**

`src/app/settings/page.tsx`:

- "设置" → `t('settings.title')`
- description → `t('settings.description')`
- "Providers" → `t('settings.providers')`
- "添加" → `t('settings.add')`
- empty hint → `t('settings.empty')`
- "返回" → `t('common.back')`
- "载入中…" → `t('common.loading')`

`ProviderCard.tsx` / `CustomProviderCard.tsx`:

- "测试连接" / "测试中…" / "✓ 连接正常" → keys
- "拉取模型列表" / `拉取成功，共 ${list.length} 个模型` → `t('settings.fetchOk', { count: String(list.length) })`
- "请先填入 API Key" / "请先填入 Base URL" / "请先添加至少一个模型" → keys

`DangerZone.tsx`:

- All button labels + confirms + success messages → keys

- [ ] **Step 4: Wire LocaleSwitcher into settings + desktop sidebar**

In `src/app/settings/page.tsx`, near the top heading, add `<LocaleSwitcher />` to the right.
In `src/components/sidebar/Sidebar.tsx`, add `<LocaleSwitcher />` at the bottom of the sidebar (above any existing footer).

- [ ] **Step 5: Update chat store error labels**

In `src/store/useChatStore.ts`, replace the local `codeLabel` helper. Use translate directly — but stores can't use hooks. Solution: read locale from store snapshot:

```ts
import { translate } from '@/i18n';
import type { ErrorCode } from '@/types';
// ...
} else if (chunk.type === 'error') {
  finalStatus = 'error';
  errorMessage = chunk.message;
  const locale = useSettingsStore.getState().locale;
  const label = translate(locale, `error.${chunk.code}` as const);
  void import('@/components/ui/Toast').then(({ showError }) =>
    showError(`${label}：${chunk.message}`),
  );
  flush();
  break;
}
```

Remove the old `codeLabel` function.

- [ ] **Step 6: Verify all green**

Run: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
Expected: all green.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(i18n): migrate UI strings to dictionary"
```

---

## Task 6: Responsive polish

**Files:**

- Modify: `src/components/chat/Composer.tsx`, `src/components/chat/Welcome.tsx`, `src/app/settings/page.tsx`, `src/app/globals.css`

- [ ] **Step 1: Composer safe-area**

In `Composer.tsx`, change the outer container className to include responsive padding and safe area:

```tsx
// from: className="... px-4 py-3 ..."
// to:   className="... px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 md:px-4 md:py-3 ..."
```

(Adjust the actual class to match the existing one — keep all other classes intact.)

- [ ] **Step 2: Welcome heading responsive**

In `Welcome.tsx`, change the h1:

```tsx
// from: <h1 className="... text-3xl ...">
// to:   <h1 className="... text-2xl md:text-3xl ...">
```

- [ ] **Step 3: Settings container responsive**

In `src/app/settings/page.tsx`:

```tsx
// from: <div className="mx-auto max-w-2xl p-6">
// to:   <div className="mx-auto w-full max-w-2xl px-4 py-6 md:p-6">
```

- [ ] **Step 4: viewport-fit in metadata**

In `src/app/layout.tsx`, update metadata or add viewport export:

```tsx
import type { Metadata, Viewport } from 'next';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};
```

- [ ] **Step 5: Manual smoke (resize to 375px)**

Run: `pnpm dev` and resize devtools to mobile.
Confirm: sidebar hidden, hamburger works, composer not clipped, settings centered.

- [ ] **Step 6: Build**

Run: `pnpm build`
Expected: green.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(layout): responsive polish for mobile"
```

---

## Task 7: Auto-title generator (TDD)

**Files:**

- Create: `src/lib/title/generate.ts`, `src/lib/title/generate.test.ts`

- [ ] **Step 1: Failing test**

```ts
// src/lib/title/generate.test.ts
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import { generateTitle, _resetInflight } from './generate';
import { getDB, resetDB } from '@/lib/db';
import { useSettingsStore } from '@/store/useSettingsStore';
import { appendMessage } from '@/lib/db/messages';
import { createConversation } from '@/lib/db/conversations';

const fixture = fs.readFileSync(
  path.join(__dirname, '../../../tests/fixtures/openai-compatible/simple.txt'),
  'utf-8',
);

const server = setupServer();
beforeEach(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(async () => {
  server.resetHandlers();
  server.close();
  _resetInflight();
  await resetDB();
});

async function setup() {
  // seed a custom provider + key + a conversation with one message
  await useSettingsStore.getState().hydrate();
  const id = await useSettingsStore.getState().addCustomProvider({
    name: 'test',
    baseURL: 'https://api.example.com/v1',
  });
  await useSettingsStore.getState().setApiKey(id, 'sk-x');
  await useSettingsStore.getState().addCustomModel(id, { id: 'm', name: 'M' });
  const conv = await createConversation({
    title: '新会话',
    modelRef: { providerId: id, modelId: 'm' },
  });
  await appendMessage({
    conversationId: conv.id,
    role: 'user',
    content: '解释什么是闭包',
    status: 'complete',
  });
  return conv.id;
}

describe('generateTitle', () => {
  it('returns trimmed title from adapter response', async () => {
    server.use(
      http.post(
        'https://api.example.com/v1/chat/completions',
        () =>
          new HttpResponse(fixture, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          }),
      ),
    );
    const convId = await setup();
    // fixture yields "Hello world"; generateTitle should trim
    const title = await generateTitle(convId);
    expect(title).toBe('Hello world');
  });

  it('rejects when called twice for the same conversation', async () => {
    server.use(
      http.post('https://api.example.com/v1/chat/completions', async () => {
        await new Promise((r) => setTimeout(r, 30));
        return new HttpResponse(fixture, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );
    const convId = await setup();
    const p1 = generateTitle(convId);
    const p2 = generateTitle(convId);
    await expect(p2).rejects.toThrow(/正在生成|in progress/);
    await p1;
  });
});
```

- [ ] **Step 2: Implement**

```ts
// src/lib/title/generate.ts
import { getEffectivePreset, useSettingsStore } from '@/store/useSettingsStore';
import { getAdapter } from '@/lib/providers/registry';
import { listMessages } from '@/lib/db/messages';
import { listConversations } from '@/lib/db/conversations';
import type { ChatMessage } from '@/lib/providers/types';

const TITLE_SYSTEM = '用不超过 10 个字概括下面对话的主题。只输出标题，不要引号、不要标点。';

const inflight = new Set<string>();

export function _resetInflight(): void {
  inflight.clear();
}

function clean(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^["'「『]+|["'」』]+$/g, '');
  s = s.replace(/[。！？.!?]+$/g, '');
  if (s.length > 20) s = s.slice(0, 20);
  return s;
}

export async function generateTitle(conversationId: string): Promise<string> {
  if (inflight.has(conversationId)) {
    throw new Error('该会话标题正在生成 / title generation in progress');
  }
  inflight.add(conversationId);
  try {
    const settings = useSettingsStore.getState();
    const conv = (await listConversations()).find((c) => c.id === conversationId);
    if (!conv) throw new Error('会话不存在');
    const ref = conv.modelRef;
    const cred = settings.providers[ref.providerId];
    if (!cred?.apiKey) throw new Error('该会话所用 provider 未配置 Key');
    const preset = getEffectivePreset(ref.providerId, settings.customProviders);
    if (!preset) throw new Error('未知 provider');

    const msgs = await listMessages(conversationId);
    const recent = msgs
      .filter((m) => m.status === 'complete')
      .slice(-6)
      .map<ChatMessage>((m) => ({ role: m.role, content: m.content }));
    if (recent.length === 0) throw new Error('对话为空');

    const adapter = getAdapter(preset.adapter);
    let buf = '';
    for await (const c of adapter.chat({
      apiKey: cred.apiKey,
      baseURL: cred.baseURL || preset.baseURL,
      model: ref.modelId,
      messages: [{ role: 'system', content: TITLE_SYSTEM }, ...recent],
    })) {
      if (c.type === 'text') buf += c.delta;
      if (c.type === 'error') throw new Error(c.message);
      if (c.type === 'done') break;
    }
    const title = clean(buf);
    if (!title) throw new Error('生成结果为空');
    return title;
  } finally {
    inflight.delete(conversationId);
  }
}
```

- [ ] **Step 3: Run tests**

Run: `pnpm test src/lib/title/generate.test.ts`
Expected: 2 passed.

- [ ] **Step 4: Commit**

```bash
git add src/lib/title/
git commit -m "feat(title): on-demand auto-title generator"
```

---

## Task 8: ✨ button in SidebarItem

**Files:**

- Modify: `src/components/sidebar/SidebarItem.tsx`

- [ ] **Step 1: Wire button**

Add to imports:

```tsx
import { Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { generateTitle } from '@/lib/title/generate';
import { showError, showSuccess } from '@/components/ui/Toast';
import { useChatStore } from '@/store/useChatStore';
import { useT } from '@/i18n';
```

Inside the component, add state + handler:

```tsx
const t = useT();
const renameConversation = useChatStore((s) => s.renameConversation);
const [titling, setTitling] = useState(false);

const onAutoTitle = async () => {
  setTitling(true);
  try {
    const title = await generateTitle(conv.id);
    await renameConversation(conv.id, title);
    showSuccess(t('sidebar.autoTitle.success'));
  } catch (e) {
    showError(t('sidebar.autoTitle.failed', { message: (e as Error).message }));
  } finally {
    setTitling(false);
  }
};
```

In the JSX, add the button next to the existing rename / delete buttons (in the hover-revealed action group):

```tsx
<button
  onClick={(e) => {
    e.stopPropagation();
    void onAutoTitle();
  }}
  disabled={titling}
  aria-label={t('sidebar.autoTitle')}
  title={t('sidebar.autoTitle')}
  className="text-muted-foreground hover:text-foreground"
>
  {titling ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
</button>
```

- [ ] **Step 2: Verify**

Run: `pnpm typecheck && pnpm test && pnpm build`
Expected: green.

- [ ] **Step 3: Commit**

```bash
git add src/components/sidebar/SidebarItem.tsx
git commit -m "feat(sidebar): auto-title sparkle button"
```

---

## Task 9: README + manual acceptance

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Update status section**

Change "正在迭代 M2" → "已完成 M3 — UX Polish"; append link to M3 plan.

Add bullets to the feature list:

```markdown
- 中文 / English 切换
- 移动端抽屉布局
- 会话自动标题（点 ✨ 按需生成）
```

- [ ] **Step 2: Manual acceptance**

Run: `pnpm dev`

- [ ] 切换语言，所有文案立即变化；刷新仍保持
- [ ] 浏览器拉到 375px：sidebar 隐藏，汉堡可开抽屉，选会话自动关
- [ ] composer 不被键盘遮挡（在真机或手机模拟器测试）
- [ ] 创建一个 3 轮的会话 → 点 ✨ → 标题在 5 秒内更新为 ≤10 字
- [ ] 删错误 Key → 点 ✨ → toast 报错，标题不变
- [ ] 连点两次 ✨ → 第二次提示"正在生成"

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: m3 status and feature list"
```

---

## Done — M3 Definition of Complete

- ✅ 9 tasks committed
- ✅ `pnpm typecheck && pnpm lint && pnpm test && pnpm build` 全绿
- ✅ i18n 字典两端 key 类型一致（en 缺 key 编译报错）
- ✅ 移动端 <768px 抽屉打开 / 关闭 / 自动关闭
- ✅ ✨ 按钮：成功更新标题 / 失败 toast / 并发幂等
- ✅ 手动验收清单全部通过

When the above hold, hand off to **M4 plan writing**（发布工程：Changesets / release / preview workflows + README Quick Start 重写 + 暗色主题 [若需要]）.
