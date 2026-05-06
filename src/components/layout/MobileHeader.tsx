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
