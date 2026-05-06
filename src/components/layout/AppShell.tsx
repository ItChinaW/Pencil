'use client';
import { useEffect, useState } from 'react';
import { useChatStore } from '@/store/useChatStore';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useT } from '@/i18n';
import { Sidebar } from './Sidebar';
import { Drawer } from './Drawer';
import { MobileHeader } from './MobileHeader';

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const isMobile = useMediaQuery('(max-width: 768px)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const activeId = useChatStore((s) => s.activeConversationId);
  const conv = useChatStore((s) => s.conversations.find((c) => c.id === activeId));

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
        <main className="flex flex-1 flex-col overflow-hidden">{children}</main>
      </div>
    );
  }

  return (
    <div className="flex h-screen">
      <Sidebar />
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}
