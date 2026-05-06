'use client';
import { Composer } from './Composer';

const SUGGESTIONS = ['总结一段文字', '解释一段代码', '翻译成英文', '写一封邮件'];

export function Welcome({ onSuggest }: { onSuggest: (text: string) => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4">
      <div className="w-full max-w-2xl">
        <h1 className="mb-8 text-center text-3xl font-semibold tracking-tight">我能为你做什么？</h1>
        <Composer />
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => onSuggest(s)}
              className="rounded-full border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
