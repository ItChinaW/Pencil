'use client';
import { Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { memo, useState } from 'react';
import type { Message } from '@/types';
import type { DeployEvent } from '@/lib/deploy';
import { useChatStore } from '@/store/useChatStore';
import { MarkdownRenderer } from '@/lib/markdown/MarkdownRenderer';
import { useT } from '@/i18n';

function eventLabel(e: DeployEvent): string {
  if (e.kind === 'phase') return e.message;
  if (e.kind === 'build_stage') return `构建 · ${e.stage} · ${e.status}`;
  return e.message;
}

function findFinalUrl(events: DeployEvent[] | undefined): string | null {
  if (!events) return null;
  const finalize = [...events].reverse().find((e) => e.kind === 'phase' && e.phase === 'finalize');
  if (!finalize || finalize.kind !== 'phase') return null;
  const m = /https?:\/\/\S+\.pages\.dev/.exec(finalize.message);
  return m?.[0] ?? null;
}

function DeployProgress({ events }: { events: DeployEvent[] }) {
  const [open, setOpen] = useState(true);
  const url = findFinalUrl(events);
  const lastIdx = events.length - 1;

  return (
    <div className="mt-2 rounded-md border bg-background/60 p-2 text-xs">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between font-medium"
      >
        <span>部署进度（{events.length} 条）</span>
        <span>{open ? '收起' : '展开'}</span>
      </button>
      {open && (
        <ul className="mt-1 space-y-0.5">
          {events.map((e, i) => (
            <li
              key={i}
              className={`truncate ${i === lastIdx ? 'text-foreground' : 'text-muted-foreground'}`}
            >
              {eventLabel(e)}
            </li>
          ))}
        </ul>
      )}
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-xs text-primary-foreground"
        >
          {url} <ExternalLink size={10} />
        </a>
      )}
    </div>
  );
}

export const MessageBubble = memo(function MessageBubble({ msg }: { msg: Message }) {
  const t = useT();
  const isUser = msg.role === 'user';
  const isEmptyAssistantStream =
    msg.role === 'assistant' && msg.status === 'streaming' && msg.content.trim().length === 0;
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
          <pre
            className={`whitespace-pre-wrap break-words font-sans ${
              isEmptyAssistantStream ? 'text-muted-foreground' : ''
            }`}
          >
            {isEmptyAssistantStream ? '正在等待模型响应…' : msg.content}
            {msg.status === 'streaming' && <span className="ml-0.5 animate-pulse">▌</span>}
          </pre>
        ) : (
          <MarkdownRenderer content={msg.content} />
        )}
        {msg.deployEvents && msg.deployEvents.length > 0 && (
          <DeployProgress events={msg.deployEvents} />
        )}
        {msg.status === 'error' && (
          <p className="mt-1 text-xs text-destructive">
            {t('error.unknown')}：{msg.errorMessage}
          </p>
        )}
        <div className="mt-1 flex gap-2 opacity-0 transition group-hover:opacity-100">
          <button onClick={() => void onCopy()} aria-label={t('common.copy')} className="text-xs">
            <Copy size={12} className="inline" /> {copied ? t('common.copied') : t('common.copy')}
          </button>
          {msg.role === 'assistant' && msg.status === 'error' && (
            <button
              onClick={() => void retry(msg.id)}
              aria-label={t('common.retry')}
              className="text-xs"
            >
              <RefreshCw size={12} className="inline" /> {t('common.retry')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
