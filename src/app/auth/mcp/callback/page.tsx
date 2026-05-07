'use client';
import { useEffect } from 'react';

export default function McpOAuthCallback() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code') ?? undefined;
    const state = params.get('state') ?? undefined;
    const error = params.get('error') ?? undefined;
    const errorDesc = params.get('error_description') ?? undefined;

    const target = window.opener as Window | null;
    if (target) {
      target.postMessage(
        {
          type: 'mcp-oauth-callback',
          code,
          state,
          error: error ? (errorDesc ?? error) : undefined,
        },
        window.location.origin,
      );
    }
    setTimeout(() => window.close(), 200);
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
      授权完成，正在关闭窗口…
    </main>
  );
}
