'use client';
import { useEffect, useState } from 'react';

export default function VercelCallbackPage() {
  const [status, setStatus] = useState<'processing' | 'done' | 'error'>('processing');
  const [message, setMessage] = useState('正在处理 Vercel 授权…');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    const error = params.get('error');

    if (error) {
      setStatus('error');
      setMessage(`授权失败：${error}`);
      window.opener?.postMessage({ type: 'vercel-oauth-callback', error }, window.location.origin);
      setTimeout(() => window.close(), 2000);
      return;
    }

    if (!code) {
      setStatus('error');
      setMessage('未收到授权码');
      window.opener?.postMessage(
        { type: 'vercel-oauth-callback', error: '未收到授权码' },
        window.location.origin,
      );
      setTimeout(() => window.close(), 2000);
      return;
    }

    if (window.opener) {
      window.opener.postMessage(
        { type: 'vercel-oauth-callback', code, state },
        window.location.origin,
      );
      setStatus('done');
      setMessage('Vercel 授权成功，正在关闭…');
      setTimeout(() => window.close(), 1000);
    } else {
      setStatus('error');
      setMessage('无法找到父窗口，请关闭此页面重试。');
    }
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4 text-center">
        {status === 'processing' && (
          <div className="size-8 animate-spin rounded-full border-2 border-border border-t-foreground" />
        )}
        {status === 'done' && (
          <div className="flex size-10 items-center justify-center rounded-full bg-green-100 text-xl text-green-600">
            ✓
          </div>
        )}
        {status === 'error' && (
          <div className="flex size-10 items-center justify-center rounded-full bg-red-100 text-xl text-red-600">
            ✗
          </div>
        )}
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}
