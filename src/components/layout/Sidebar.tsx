'use client';
import Link from 'next/link';
import { Plus, Settings as SettingsIcon, Trash2 } from 'lucide-react';
import { useChatStore } from '@/store/useChatStore';
import { Button } from '@/components/ui/Button';
import { LocaleSwitcher } from '@/components/i18n/LocaleSwitcher';
import { useT } from '@/i18n';

export function Sidebar() {
  const t = useT();
  const {
    conversations,
    activeConversationId,
    newConversation,
    selectConversation,
    deleteConversation,
  } = useChatStore();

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
                onClick={() => void deleteConversation(c.id)}
                aria-label={t('common.delete')}
                className="ml-2 hidden text-muted-foreground hover:text-destructive group-hover:block"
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
