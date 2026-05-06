'use client';
import { Composer } from './Composer';
import { useT } from '@/i18n';

export function Welcome({ onSuggest }: { onSuggest: (text: string) => void }) {
  const t = useT();
  const suggestions = [
    t('welcome.suggest.summarize'),
    t('welcome.suggest.explain'),
    t('welcome.suggest.translate'),
    t('welcome.suggest.email'),
  ];
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4">
      <div className="w-full max-w-2xl">
        <h1 className="mb-8 text-center text-2xl font-semibold tracking-tight md:text-3xl">
          {t('welcome.heading')}
        </h1>
        <Composer />
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {suggestions.map((s) => (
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
