'use client';
import Link from 'next/link';
import { Loader2, Plus, Settings as SettingsIcon, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useChatStore } from '@/store/useChatStore';
import { Button } from '@/components/ui/Button';
import { LocaleSwitcher } from '@/components/i18n/LocaleSwitcher';
import { showError, showSuccess } from '@/components/ui/Toast';
import { generateTitle } from '@/lib/title/generate';
import { useT } from '@/i18n';

export function Sidebar() {
  const t = useT();
  const {
    conversations,
    activeConversationId,
    newConversation,
    selectConversation,
    deleteConversation,
    renameConversation,
  } = useChatStore();
  const [titlingId, setTitlingId] = useState<string | null>(null);

  const onAutoTitle = async (id: string) => {
    setTitlingId(id);
    try {
      const title = await generateTitle(id);
      await renameConversation(id, title);
      showSuccess(t('sidebar.autoTitle.success'));
    } catch (e) {
      showError(t('sidebar.autoTitle.failed', { message: (e as Error).message }));
    } finally {
      setTitlingId(null);
    }
  };

  return (
    <aside className="flex h-full w-60 flex-col border-r border-border bg-muted/30">
      <div className="flex items-center justify-between p-3">
        <span className="text-base font-semibold">Pencil</span>
        <LocaleSwitcher />
      </div>
      <div className="px-3 pb-2">
        <Button onClick={() => void newConversation()} className="w-full">
          <Plus size={16} /> {t('sidebar.new')}
        </Button>
      </div>
      <nav className="flex-1 overflow-y-auto px-2">
        {conversations.length === 0 ? (
          <p className="px-2 py-4 text-xs text-muted-foreground">{t('sidebar.empty')}</p>
        ) : (
          conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-md p-2 text-sm ${
                activeConversationId === c.id ? 'bg-accent' : 'hover:bg-accent/50'
              }`}
            >
              <button
                onClick={() => void selectConversation(c.id)}
                className="flex-1 truncate text-left"
                title={c.title}
              >
                {c.title}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  void onAutoTitle(c.id);
                }}
                disabled={titlingId === c.id}
                aria-label={t('sidebar.autoTitle')}
                title={t('sidebar.autoTitle')}
                className="ml-1 hidden text-muted-foreground hover:text-foreground disabled:opacity-50 group-hover:block"
              >
                {titlingId === c.id ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Sparkles size={14} />
                )}
              </button>
              <button
                onClick={() => void deleteConversation(c.id)}
                aria-label={t('common.delete')}
                className="ml-1 hidden text-muted-foreground hover:text-destructive group-hover:block"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </nav>
      <div className="border-t border-border p-3">
        <Link
          href="/settings"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <SettingsIcon size={16} /> {t('settings.title')}
        </Link>
      </div>
    </aside>
  );
}
