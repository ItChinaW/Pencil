'use client';
import { ArrowUp, Mic, Plus, Square } from 'lucide-react';
import { useRef, useState } from 'react';
import { useChatStore } from '@/store/useChatStore';
import { useT } from '@/i18n';
import { ConnectorListPanel } from '@/components/connectors/ConnectorListPanel';
import { ConnectorDetailModal } from '@/components/connectors/ConnectorDetailModal';

export function Composer() {
  const t = useT();
  const [text, setText] = useState('');
  const [connectorPanelOpen, setConnectorPanelOpen] = useState(false);
  const composing = useRef(false);
  const plusBtnRef = useRef<HTMLButtonElement>(null);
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
    <div className="px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 md:px-4 md:py-3">
      <div className="relative mx-auto flex w-full max-w-2xl flex-col gap-2 rounded-2xl border border-border bg-background p-3 shadow-sm">
        {/* 连接器列表面板 */}
        <ConnectorListPanel
          open={connectorPanelOpen}
          onClose={() => setConnectorPanelOpen(false)}
          anchorRef={plusBtnRef}
        />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => (composing.current = false)}
          placeholder={t('composer.placeholder')}
          rows={1}
          className="max-h-[200px] min-h-[28px] w-full resize-none bg-transparent p-1 text-sm outline-none"
        />
        <div className="flex items-center justify-between">
          <button
            type="button"
            ref={plusBtnRef}
            onClick={() => setConnectorPanelOpen((v) => !v)}
            aria-label="连接应用"
            aria-expanded={connectorPanelOpen}
            title="连接应用"
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <Plus size={18} />
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled
              aria-label="语音（即将推出）"
              title="即将推出"
              className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              <Mic size={18} />
            </button>
            {streaming ? (
              <button
                type="button"
                onClick={stop}
                aria-label={t('composer.stop')}
                className="flex size-8 items-center justify-center rounded-full bg-destructive text-white hover:opacity-90"
              >
                <Square size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onSend()}
                disabled={!text.trim()}
                aria-label={t('composer.send')}
                className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground transition disabled:bg-muted disabled:text-muted-foreground"
              >
                <ArrowUp size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
      {/* 连接器详情弹窗（挂在 Composer 外，渲染到 body 层级） */}
      <ConnectorDetailModal />
    </div>
  );
}
