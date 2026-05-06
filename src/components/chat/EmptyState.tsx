'use client';
import Link from 'next/link';
import { Settings as SettingsIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <h2 className="text-xl font-semibold">欢迎使用 Pencil</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        这是一个本地优先的 AI 聊天应用。所有 API Key
        与会话仅存储在你的浏览器内，不会上传任何服务器。
      </p>
      <Link href="/settings">
        <Button>
          <SettingsIcon size={16} /> 前往设置配置首个模型
        </Button>
      </Link>
    </div>
  );
}
