'use client';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { showSuccess } from '@/components/ui/Toast';
import { clearAllConversations, clearAllCredentials, wipeEverything } from '@/lib/db/settings';
import { useChatStore } from '@/store/useChatStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useT } from '@/i18n';

export function DangerZone() {
  const t = useT();

  const onClearConvs = async () => {
    if (!confirm(t('danger.confirmConvs'))) return;
    await clearAllConversations();
    useChatStore.setState({
      conversations: [],
      activeConversationId: null,
      messagesByConv: {},
    });
    showSuccess(t('danger.clearedConvs'));
  };

  const onClearKeys = async () => {
    if (!confirm(t('danger.confirmKeys'))) return;
    await clearAllCredentials();
    useSettingsStore.setState({ providers: {} });
    showSuccess(t('danger.clearedKeys'));
  };

  const onWipe = async () => {
    if (!confirm(t('danger.confirmWipe'))) return;
    await wipeEverything();
    location.reload();
  };

  return (
    <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
      <h3 className="mb-3 text-base font-semibold text-destructive">{t('danger.title')}</h3>
      <div className="flex flex-col gap-2">
        <Button variant="destructive" onClick={() => void onClearConvs()}>
          <Trash2 size={14} /> {t('danger.clearConvs')}
        </Button>
        <Button variant="destructive" onClick={() => void onClearKeys()}>
          <Trash2 size={14} /> {t('danger.clearKeys')}
        </Button>
        <Button variant="destructive" onClick={() => void onWipe()}>
          <Trash2 size={14} /> {t('danger.wipe')}
        </Button>
      </div>
    </section>
  );
}
