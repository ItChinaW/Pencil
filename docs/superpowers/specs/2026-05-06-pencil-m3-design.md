# Pencil M3 — UX Polish Design

**Goal:** 把 M2 后的 walking-skeleton 打磨为可日常使用的产品体验：i18n、移动端抽屉、自动标题。

**Scope (3 features):**

1. i18n（zh / en，手写极简）
2. 移动端抽屉式 sidebar
3. 会话自动标题（用户主动触发）

**Out of scope (deferred to M4):**

- 主题切换 / 暗色模式（已砍）
- PWA / 离线（已砍，避免与未来导出 zip 冲突）
- Changesets / release / preview workflow
- README Quick Start 重写

---

## 1. i18n

### 数据流

- `src/i18n/zh.ts` 与 `src/i18n/en.ts` 各导出一个扁平字典 `Record<string, string>`，key 用点分（`settings.title`、`composer.placeholder`）
- `src/i18n/index.ts` 导出：
  - `type Locale = 'zh' | 'en'`
  - `useT()`：从 `useSettingsStore` 读 `locale`，返回 `t(key: string, vars?: Record<string, string>) => string`
  - 找不到 key 时降级到英文，再找不到返回 key 本身
  - 简单 `{name}` 插值
- `useSettingsStore` 增加 `locale` 字段 + `setLocale()`，持久化到 IndexedDB `settings` 表
- 首次访问：`navigator.language?.startsWith('zh')` → `zh`，否则 `en`

### 切换器

`src/components/i18n/LocaleSwitcher.tsx` — 极简下拉，文案 `中 / EN`，挂在 home 头部右侧 + 设置页右上角。

### 文案抽取

约 60–80 条 hardcode 中文需抽 key：home/settings 页文案、所有按钮文案（取消、确认、删除、复制、重试、…）、welcome 提示词、错误标签、DangerZone 警告。

---

## 2. 移动端抽屉

### 断点

`<768px` 视为移动端。新增 `src/hooks/useMediaQuery.ts`：标准 `matchMedia` 监听 hook。

### AppShell

`src/components/layout/AppShell.tsx` 包住 `/home` 页面：

- 桌面：保持当前左侧 fixed sidebar 布局
- 移动：sidebar 默认 `hidden`，顶部增加 fixed 头部（汉堡 + 当前会话标题）；点击汉堡打开 drawer

### Drawer

`src/components/layout/Drawer.tsx`：

- `fixed inset-0 z-40`，半透明 `bg-black/50` backdrop
- 左侧 `w-[80%] max-w-[320px] bg-background` 抽屉本体
- 进出动画：tailwind transition `translate-x`
- 关闭触发：点 backdrop / 选中会话 / Esc

### 自适应

- composer 在 <768px 下 `px-3`，max-width 取消
- welcome h1 在 <768px 下 `text-2xl`（桌面 `text-3xl`）
- `/settings` `max-w-2xl` 改为 `mx-auto w-full max-w-2xl px-4`

---

## 3. 自动标题

### UI

`SidebarItem` 在 hover 时（桌面）/ 长按时（移动）显示 ✨ 按钮，位于"重命名 / 删除"按钮组里。处理中替换为旋转 `Loader2`，禁用所有该会话的按钮。

### 生成逻辑

`src/lib/title/generate.ts` 导出 `async function generateTitle(conversationId: string): Promise<string>`：

1. 读取该会话的 modelRef + 对应 credential + preset
2. 取该会话最近 6 条消息（user + assistant）
3. 通过 `getAdapter(preset.adapter).chat({...})` 发送：
   - system：`用不超过 10 个字概括下面对话的主题。只输出标题，不要引号、不要标点。`
   - messages：截断的历史
4. 累加所有 `text` chunk → trim → 去引号/句号 → 取前 20 字
5. 失败 / 空字符串 → 抛错由调用方 toast

### 调用

`SidebarItem` 的 ✨ onClick：

```ts
setLoading(true);
try {
  const title = await generateTitle(conv.id);
  await renameConversation(conv.id, title);
  showSuccess('已更新标题');
} catch (e) {
  showError(`生成失败：${(e as Error).message}`);
} finally {
  setLoading(false);
}
```

---

## 4. 文件结构

```
src/i18n/zh.ts                      NEW
src/i18n/en.ts                      NEW
src/i18n/index.ts                   NEW (useT, Locale, t fallback)
src/components/i18n/LocaleSwitcher.tsx   NEW

src/store/useSettingsStore.ts       MODIFY (locale, setLocale, hydrate)
src/lib/db/settings.ts              already supports key-value (no change)

src/hooks/useMediaQuery.ts          NEW
src/components/layout/AppShell.tsx  NEW
src/components/layout/Drawer.tsx    NEW
src/components/layout/MobileHeader.tsx   NEW
src/app/home/page.tsx               MODIFY (wrap in AppShell)
src/components/chat/Composer.tsx    MODIFY (responsive padding)
src/components/chat/Welcome.tsx     MODIFY (responsive heading)
src/app/settings/page.tsx           MODIFY (responsive container)

src/lib/title/generate.ts           NEW
src/lib/title/generate.test.ts      NEW
src/components/sidebar/SidebarItem.tsx   MODIFY (✨ button)

# i18n key migration touches:
src/components/sidebar/*            MODIFY
src/components/chat/Welcome.tsx     MODIFY
src/components/chat/Composer.tsx    MODIFY
src/components/chat/MessageBubble.tsx    MODIFY
src/app/settings/page.tsx           MODIFY
src/components/settings/*           MODIFY
```

---

## 5. 测试策略

- **i18n**：`useT` 单测（vitest）：key 找得到、找不到时降级、`{name}` 插值
- **useMediaQuery**：单测（jsdom 不支持 matchMedia，需 stub）
- **generate**：用 MSW 模拟 OpenAI-compatible 流式回复，验证 prompt 拼装 + 标题清洗（去引号、截断、空字符串报错）
- **Drawer**：RTL 渲染，验证 backdrop click 关闭、Esc 关闭、选会话后自动关闭

不写 e2e，靠手动验收。

---

## 6. 验收

- [ ] 切换中/英，所有可见文案立即变化，刷新仍保持
- [ ] 浏览器宽度 <768px：sidebar 隐藏，汉堡可打开抽屉，选会话后抽屉自动关闭
- [ ] 点 ✨ 按钮，会话标题在 5 秒内更新为 ≤10 字概括
- [ ] 点 ✨ 时若 Key 错误 / 网络失败：toast 报错，原标题不变
- [ ] 移动端 composer / 设置页不溢出、不水平滚动

## 7. 风险

- **i18n 字典分裂**：手写没有类型守卫，添加 key 时容易忘其中一个语言。缓解：导出 `type TKey = keyof typeof zh`，让 `t(key)` 接受 `TKey`，en 缺 key 时编译报错（`Pick`/`Required` 约束）。
- **自动标题 token 成本**：用户主动触发，不会失控。但若用户连点会话列表，应该限制只允许一个并发：在 generate 内用模块级 `Set<conversationId>` 做幂等，已经在跑就 reject。
- **移动端键盘弹起**：iOS Safari 输入框获焦时会顶 viewport，composer 可能被键盘挡住。在 composer 容器加 `pb-[env(safe-area-inset-bottom)]` 与 `viewport-fit=cover`。
