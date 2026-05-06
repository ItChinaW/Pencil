'use client';
import { Send, Square } from 'lucide-react';
import { useRef, useState } from 'react';
import { useChatStore } from '@/store/useChatStore';
import { Button } from '@/components/ui/Button';

export function Composer() {
  const [text, setText] = useState('');
  const composing = useRef(false);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const stop = useChatStore((s) => s.stopGeneration);
  const streaming = useChatStore((s) => s.streamingMessageId !== null);

  const onSend = async () => {
    const t = text.trim();
    if (!t || streaming) return;
    setText('');
    await sendMessage(t);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !composing.current) {
      e.preventDefault();
      void onSend();
    }
  };

  return (
    <div className="border-t border-border bg-background p-3">
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => (composing.current = false)}
          placeholder="输入消息…"
          rows={2}
          className="max-h-[200px] flex-1 resize-none rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        {streaming ? (
          <Button onClick={stop} variant="destructive" aria-label="停止">
            <Square size={16} />
          </Button>
        ) : (
          <Button onClick={() => void onSend()} disabled={!text.trim()} aria-label="发送">
            <Send size={16} />
          </Button>
        )}
      </div>
    </div>
  );
}
