'use client';
import { useHydration } from '@/hooks/useHydration';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { MessageList } from '@/components/chat/MessageList';
import { Composer } from '@/components/chat/Composer';
import { Welcome } from '@/components/chat/Welcome';
import { EmptyState } from '@/components/chat/EmptyState';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useChatStore } from '@/store/useChatStore';

export default function HomePage() {
  const ready = useHydration();
  const hasAnyKey = useSettingsStore((s) =>
    Object.values(s.providers).some((p) => p.apiKey && p.enabled),
  );
  const activeId = useChatStore((s) => s.activeConversationId);
  const messageCount = useChatStore((s) =>
    activeId ? (s.messagesByConv[activeId]?.length ?? 0) : 0,
  );
  const sendMessage = useChatStore((s) => s.sendMessage);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center text-muted-foreground">载入中…</div>
    );
  }

  const showWelcome = messageCount === 0;

  return (
    <div className="flex h-screen">
      <Sidebar />
      <div className="flex flex-1 flex-col">
        <TopBar />
        {!hasAnyKey ? (
          <EmptyState />
        ) : showWelcome ? (
          <Welcome onSuggest={(t) => void sendMessage(t)} />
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
