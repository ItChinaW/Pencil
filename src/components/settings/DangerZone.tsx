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
