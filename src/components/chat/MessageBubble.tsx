'use client';
import { Copy, RefreshCw } from 'lucide-react';
import { memo, useState } from 'react';
import type { Message } from '@/types';
import { useChatStore } from '@/store/useChatStore';
import { MarkdownRenderer } from '@/lib/markdown/MarkdownRenderer';

export const MessageBubble = memo(function MessageBubble({ msg }: { msg: Message }) {
  const isUser = msg.role === 'user';
  const retry = useChatStore((s) => s.retryMessage);
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    await navigator.clipboard.writeText(msg.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`group max-w-[80%] rounded-lg px-3 py-2 text-sm ${
          isUser ? 'bg-primary text-primary-foreground' : 'bg-muted'
        }`}
      >
        {msg.status === 'streaming' || msg.role === 'user' ? (
          <pre className="whitespace-pre-wrap break-words font-sans">
            {msg.content}
            {msg.status === 'streaming' && <span className="ml-0.5 animate-pulse">▌</span>}
          </pre>
        ) : (
          <MarkdownRenderer content={msg.content} />
        )}
        {msg.status === 'error' && (
          <p className="mt-1 text-xs text-destructive">出错：{msg.errorMessage}</p>
        )}
        <div className="mt-1 flex gap-2 opacity-0 transition group-hover:opacity-100">
          <button onClick={() => void onCopy()} aria-label="复制" className="text-xs">
            <Copy size={12} className="inline" /> {copied ? '已复制' : '复制'}
          </button>
          {msg.role === 'assistant' && msg.status === 'error' && (
            <button onClick={() => void retry(msg.id)} aria-label="重试" className="text-xs">
              <RefreshCw size={12} className="inline" /> 重试
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
