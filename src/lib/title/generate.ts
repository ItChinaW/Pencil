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
    throw new Error('该会话标题正在生成');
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
