'use client';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getHighlighter } from './shiki';

interface Props {
  code: string;
  lang?: string;
}

export function CodeBlock({ code, lang = 'text' }: Props) {
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const hl = await getHighlighter();
        if (cancelled) return;
        const supported = hl.getLoadedLanguages().includes(lang as never);
        const out = hl.codeToHtml(code, {
          lang: supported ? lang : 'text',
          theme: 'github-light',
        });
        if (!cancelled) setHtml(out);
      } catch {
        if (!cancelled) setHtml(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, lang]);

  const onCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className="my-2 overflow-hidden rounded-md border border-border bg-muted/40">
      <div className="flex items-center justify-between border-b border-border px-3 py-1 text-xs">
        <span className="text-muted-foreground">{lang}</span>
        <button
          onClick={() => void onCopy()}
          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? '已复制' : '复制'}
        </button>
      </div>
      {html ? (
        <div className="overflow-x-auto p-3 text-sm" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre className="overflow-x-auto p-3 text-sm">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
