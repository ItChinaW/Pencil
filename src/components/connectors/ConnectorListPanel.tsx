'use client';
import { useEffect, useRef } from 'react';
import { useConnectorStore } from '@/store/useConnectorStore';
import { GitHubIcon } from './GitHubIcon';

interface Props {
  open: boolean;
  onClose: () => void;
  /** 触发按钮的 ref，用于定位面板 */
  anchorRef: React.RefObject<HTMLButtonElement | null>;
}

/** 根据连接器 id 返回对应图标 */
function ConnectorIcon({ id, size = 20 }: { id: string; size?: number }) {
  if (id === 'github') return <GitHubIcon size={size} />;
  return (
    <span
      className="flex items-center justify-center rounded-md bg-muted text-xs font-bold text-muted-foreground"
      style={{ width: size, height: size }}
    >
      {id[0].toUpperCase()}
    </span>
  );
}

export function ConnectorListPanel({ open, onClose, anchorRef }: Props) {
  const connectors = useConnectorStore((s) => s.connectors);
  const openDetail = useConnectorStore((s) => s.openDetail);
  const panelRef = useRef<HTMLDivElement>(null);

  /* 点击面板外部关闭 */
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target as Node) &&
        anchorRef.current &&
        !anchorRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, onClose, anchorRef]);

  /* Esc 关闭 */
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="连接应用"
      className="absolute bottom-full left-0 z-50 mb-2 w-72 overflow-hidden rounded-2xl border border-border bg-background shadow-xl"
    >
      {/* 标题 */}
      <div className="px-4 py-3 text-sm font-semibold text-foreground">连接应用</div>

      {/* 连接器列表 */}
      <ul className="max-h-80 overflow-y-auto pb-2">
        {connectors.map((c) => (
          <li key={c.id}>
            <div className="flex items-center justify-between px-4 py-2.5 hover:bg-muted/60">
              <div className="flex items-center gap-3">
                <ConnectorIcon id={c.id} size={20} />
                <span className="text-sm font-medium">{c.name}</span>
              </div>

              {c.status === 'connected' ? (
                /* 已连接：蓝色 toggle（纯展示，点击可断开） */
                <button
                  type="button"
                  onClick={() => openDetail(c.id)}
                  aria-label={`管理 ${c.name}`}
                  className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-blue-500 transition-colors"
                >
                  <span className="inline-block size-4 translate-x-4 rounded-full bg-white shadow transition-transform" />
                </button>
              ) : (
                /* 未连接：显示"连接"文字按钮 */
                <button
                  type="button"
                  onClick={() => openDetail(c.id)}
                  className="text-xs text-blue-500 hover:underline"
                >
                  连接
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {/* 底部操作 */}
      <div className="border-t border-border px-4 py-2.5">
        <button
          type="button"
          disabled
          title="即将推出"
          className="flex w-full items-center gap-2 text-sm text-muted-foreground opacity-50"
        >
          <span className="text-base leading-none">+</span>
          <span>添加连接器</span>
        </button>
      </div>
    </div>
  );
}
