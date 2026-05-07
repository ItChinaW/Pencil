'use client';
import { useEffect, useState } from 'react';
import { X, Copy, ExternalLink, Loader2, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { useConnectorStore } from '@/store/useConnectorStore';
import { GitHubIcon } from './GitHubIcon';
import type { DeviceFlowPhase } from '@/lib/connectors/github-device-flow';

// ─── 图标 ─────────────────────────────────────────────────────────────────────

function LargeIcon({ id }: { id: string }) {
  if (id === 'github') {
    return (
      <div className="flex size-16 items-center justify-center rounded-2xl bg-foreground text-background shadow-sm">
        <GitHubIcon size={36} />
      </div>
    );
  }
  if (id === 'gmail') {
    return (
      <div className="flex size-16 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-border">
        {/* Gmail M 图标 */}
        <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z"
            fill="#EA4335"
          />
        </svg>
      </div>
    );
  }
  return (
    <div className="flex size-16 items-center justify-center rounded-2xl bg-muted text-2xl font-bold text-foreground shadow-sm">
      {id[0].toUpperCase()}
    </div>
  );
}

// ─── Device Flow 步骤 UI ──────────────────────────────────────────────────────

function DeviceFlowStep({
  phase,
  userCode,
  verificationUri,
  errorMessage,
}: {
  phase: DeviceFlowPhase;
  userCode?: string;
  verificationUri?: string;
  errorMessage?: string;
}) {
  const copyCode = () => {
    if (userCode) void navigator.clipboard.writeText(userCode);
  };

  if (phase === 'requesting') {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 size={20} className="animate-spin" />
        <span>正在获取授权码…</span>
      </div>
    );
  }

  if (phase === 'waiting' || phase === 'polling') {
    return (
      <div className="flex flex-col gap-3">
        {/* 步骤说明 */}
        <p className="text-center text-sm text-muted-foreground">
          在浏览器中打开以下地址，输入授权码完成连接：
        </p>

        {/* 授权地址 */}
        <a
          href={verificationUri}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1.5 text-sm font-medium text-blue-500 hover:underline"
        >
          {verificationUri}
          <ExternalLink size={13} />
        </a>

        {/* user_code 展示 */}
        <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-4 py-3">
          <span className="font-mono text-xl font-bold tracking-[0.25em] text-foreground">
            {userCode}
          </span>
          <button
            type="button"
            onClick={copyCode}
            aria-label="复制授权码"
            className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
          >
            <Copy size={13} />
            复制
          </button>
        </div>

        {/* 轮询状态 */}
        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          {phase === 'polling' ? (
            <>
              <Loader2 size={12} className="animate-spin" />
              <span>等待授权确认…</span>
            </>
          ) : (
            <>
              <Clock size={12} />
              <span>等待你在浏览器中完成授权</span>
            </>
          )}
        </div>
      </div>
    );
  }

  if (phase === 'authorized') {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-sm">
        <CheckCircle2 size={24} className="text-green-500" />
        <span className="font-medium text-green-600">授权成功！</span>
      </div>
    );
  }

  if (phase === 'expired') {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-sm text-muted-foreground">
        <Clock size={20} className="text-amber-500" />
        <span>授权码已过期，请重新发起连接。</span>
      </div>
    );
  }

  if (phase === 'denied') {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-sm text-muted-foreground">
        <XCircle size={20} className="text-destructive" />
        <span>你取消了授权。</span>
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-sm">
        <XCircle size={20} className="text-destructive" />
        <span className="text-center text-muted-foreground">
          {errorMessage ?? '发生未知错误，请重试。'}
        </span>
      </div>
    );
  }

  return null;
}

// ─── MCP Flow 步骤 UI ─────────────────────────────────────────────────────────

type McpPhase =
  | 'idle'
  | 'discovering'
  | 'registering'
  | 'awaiting-approval'
  | 'exchanging'
  | 'fetching-tools'
  | 'error';

function McpFlowStep({ phase, errorMessage }: { phase: McpPhase; errorMessage?: string }) {
  const labels: Record<McpPhase, string> = {
    idle: '',
    discovering: '正在查询授权服务器…',
    registering: '正在注册客户端…',
    'awaiting-approval': '请在弹出的窗口中完成授权',
    exchanging: '正在换取访问令牌…',
    'fetching-tools': '正在拉取工具列表…',
    error: errorMessage ?? '出错了，请重试',
  };
  if (phase === 'idle') return null;
  if (phase === 'error') {
    return (
      <div className="flex flex-col items-center gap-2 py-2 text-sm">
        <XCircle size={20} className="text-destructive" />
        <span className="text-center text-muted-foreground">{labels.error}</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2 py-2 text-sm text-muted-foreground">
      <Loader2 size={20} className="animate-spin" />
      <span>{labels[phase]}</span>
    </div>
  );
}

// ─── 元信息行 ─────────────────────────────────────────────────────────────────

function MetaRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-4 py-2.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

// ─── 主 Modal ────────────────────────────────────────────────────────────────

export function ConnectorDetailModal() {
  const connectors = useConnectorStore((s) => s.connectors);
  const tokens = useConnectorStore((s) => s.tokens);
  const detailId = useConnectorStore((s) => s.detailId);
  const closeDetail = useConnectorStore((s) => s.closeDetail);
  const deviceFlowState = useConnectorStore((s) => s.deviceFlowState);
  const vercelFlowPhase = useConnectorStore((s) => s.vercelFlowPhase);
  const vercelFlowError = useConnectorStore((s) => s.vercelFlowError);
  const mcpFlowPhase = useConnectorStore((s) => s.mcpFlowPhase);
  const mcpFlowError = useConnectorStore((s) => s.mcpFlowError);
  const mcpServerTokens = useConnectorStore((s) => s.mcpServerTokens);
  const startGitHubDeviceFlow = useConnectorStore((s) => s.startGitHubDeviceFlow);
  const startVercelFlow = useConnectorStore((s) => s.startVercelOAuth);
  const startMcpOAuth = useConnectorStore((s) => s.startMcpOAuth);
  const refreshMcpTools = useConnectorStore((s) => s.refreshMcpTools);
  const connectWithToken = useConnectorStore((s) => s.connectWithToken);
  const cancelDeviceFlow = useConnectorStore((s) => s.cancelDeviceFlow);
  const disconnect = useConnectorStore((s) => s.disconnect);

  const [apiTokenInput, setApiTokenInput] = useState('');

  const connector = connectors.find((c) => c.id === detailId);
  const isConnected = connector?.status === 'connected';
  const token = connector ? tokens[connector.id] : undefined;

  // 根据连接器类型选择 flow 状态
  const isVercel = connector?.id === 'vercel';
  const isMcp =
    connector?.authMode === 'oauth' && connector.id !== 'github' && connector.id !== 'vercel';
  const phase = isMcp ? mcpFlowPhase : isVercel ? vercelFlowPhase : deviceFlowState.phase;
  const userCode = !isMcp && !isVercel ? deviceFlowState.userCode : undefined;
  const verificationUri = !isMcp && !isVercel ? deviceFlowState.verificationUri : undefined;
  const errorMessage = isMcp
    ? mcpFlowError
    : isVercel
      ? vercelFlowError
      : deviceFlowState.errorMessage;

  /* Esc 关闭 */
  useEffect(() => {
    if (!connector) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDetail();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [connector, closeDetail]);

  if (!connector) return null;

  const mcpFlowing =
    isMcp &&
    ['discovering', 'registering', 'awaiting-approval', 'exchanging', 'fetching-tools'].includes(
      phase,
    );
  const isFlowing = ['requesting', 'waiting', 'polling'].includes(phase) || mcpFlowing;
  const isTokenMode = connector.authMode === 'token';

  const handlePrimaryAction = () => {
    if (isConnected) {
      void disconnect(connector.id);
      return;
    }
    if (isFlowing) {
      cancelDeviceFlow();
      return;
    }
    if (connector.id === 'github') startGitHubDeviceFlow();
    else if (connector.id === 'vercel') startVercelFlow();
    else if (isMcp) void startMcpOAuth(connector.id);
  };

  const handleTokenConnect = () => {
    if (!apiTokenInput.trim()) return;
    void connectWithToken(connector.id, apiTokenInput.trim()).then(() => {
      setApiTokenInput('');
      closeDetail();
    });
  };

  const primaryLabel = () => {
    if (isConnected) return '断开连接';
    if (phase === 'requesting') return '获取中…';
    if (mcpFlowing) return '取消';
    if (isVercel && phase === 'waiting') return '取消';
    if (isFlowing) return '取消';
    if (phase === 'expired' || phase === 'denied' || phase === 'error') return '重新连接';
    return '+ 连接';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDetail();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${connector.name} 连接器详情`}
    >
      <div className="relative w-full max-w-sm rounded-3xl bg-background p-6 shadow-2xl">
        {/* 关闭按钮 */}
        <button
          type="button"
          onClick={closeDetail}
          aria-label="关闭"
          className="absolute right-4 top-4 flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <X size={16} />
        </button>

        {/* 图标 + 名称 + 描述 */}
        <div className="flex flex-col items-center gap-3 text-center">
          <LargeIcon id={connector.id} />
          <h2 className="text-xl font-semibold">{connector.name}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{connector.description}</p>
        </div>

        {/* Device Flow 步骤区域（未连接时展示） */}
        {!isConnected && phase !== 'idle' && (
          <div className="mt-4 rounded-xl border border-border p-4">
            {isMcp ? (
              <McpFlowStep phase={mcpFlowPhase} errorMessage={mcpFlowError} />
            ) : (
              <DeviceFlowStep
                phase={phase as DeviceFlowPhase}
                userCode={userCode}
                verificationUri={verificationUri}
                errorMessage={errorMessage}
              />
            )}
          </div>
        )}

        {/* MCP 已连接信息 */}
        {isConnected &&
          isMcp &&
          (() => {
            const serverId = `cloudflare-api`;
            const t = mcpServerTokens[serverId];
            if (!t) return null;
            return (
              <div className="mt-4 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-green-500" />
                  <span>已连接 · 工具数 {t.cachedTools?.length ?? 0}</span>
                </div>
                <div className="mt-1 pl-5">连接于 {new Date(t.connectedAt).toLocaleString()}</div>
                <button
                  type="button"
                  onClick={() => void refreshMcpTools(serverId)}
                  className="ml-5 mt-2 text-blue-500 hover:underline"
                >
                  刷新工具列表
                </button>
              </div>
            );
          })()}

        {/* 已连接时展示 token 信息 */}
        {isConnected && token && !isMcp && (
          <div className="mt-4 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 size={13} className="text-green-500" />
              <span>
                已连接
                {token.scope ? ` · 权限：${token.scope}` : ''}
              </span>
            </div>
            <div className="mt-1 pl-5">连接于 {new Date(token.connectedAt).toLocaleString()}</div>
          </div>
        )}

        {/* 主操作按钮 */}
        {isTokenMode && !isConnected ? (
          <div className="mt-5 space-y-3">
            <input
              type="password"
              value={apiTokenInput}
              onChange={(e) => setApiTokenInput(e.target.value)}
              placeholder="粘贴 Cloudflare API Token"
              className="focus:ring-ring w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2"
            />
            <button
              type="button"
              onClick={handleTokenConnect}
              disabled={!apiTokenInput.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground py-3 text-sm font-semibold text-background transition hover:opacity-90 disabled:opacity-60"
            >
              连接
            </button>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Cloudflare Pages API 需要一个具备 Pages Write 权限的 API Token。
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={handlePrimaryAction}
            disabled={phase === 'requesting'}
            className={`mt-5 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold transition disabled:opacity-60 ${
              isConnected
                ? 'bg-muted text-foreground hover:bg-muted/80'
                : 'bg-foreground text-background hover:opacity-90'
            }`}
          >
            {phase === 'requesting' && <Loader2 size={14} className="animate-spin" />}
            {primaryLabel()}
          </button>
        )}

        {/* 元信息表格 */}
        <div className="mt-5 divide-y divide-border rounded-xl border border-border text-sm">
          <MetaRow label="连接器类型" value={connector.type} />
          <MetaRow label="作者" value={connector.author} />
          <MetaRow
            label="UUID"
            value={
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(connector.id)}
                aria-label="复制 UUID"
                className="text-blue-500 hover:opacity-80"
              >
                <Copy size={14} />
              </button>
            }
          />
          {connector.website && (
            <MetaRow
              label="网站"
              value={
                <a
                  href={connector.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="打开网站"
                  className="text-blue-500 hover:opacity-80"
                >
                  <ExternalLink size={14} />
                </a>
              }
            />
          )}
          {connector.privacyURL && (
            <MetaRow
              label="隐私政策"
              value={
                <a
                  href={connector.privacyURL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="查看隐私政策"
                  className="text-blue-500 hover:opacity-80"
                >
                  <ExternalLink size={14} />
                </a>
              }
            />
          )}
        </div>

        <button
          type="button"
          disabled
          className="mt-4 w-full text-center text-xs text-muted-foreground opacity-60"
        >
          提供反馈
        </button>
      </div>
    </div>
  );
}
