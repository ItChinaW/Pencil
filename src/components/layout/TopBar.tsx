'use client';
import { ModelPicker } from '@/components/chat/ModelPicker';

export function TopBar() {
  return (
    <header className="flex items-center justify-between border-b border-border bg-background px-4 py-2">
      <ModelPicker />
    </header>
  );
}
