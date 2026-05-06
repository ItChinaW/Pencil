import './globals.css';
import type { Metadata } from 'next';
import { Toaster } from '@/components/ui/Toast';

export const metadata: Metadata = {
  title: 'Pencil',
  description: '本地优先的多模型 AI 聊天',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
