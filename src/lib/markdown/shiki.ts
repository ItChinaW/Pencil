import { createHighlighter, type Highlighter } from 'shiki';

let _hl: Promise<Highlighter> | null = null;

export function getHighlighter(): Promise<Highlighter> {
  if (!_hl) {
    _hl = createHighlighter({
      themes: ['github-light', 'github-dark'],
      langs: [
        'ts',
        'tsx',
        'js',
        'jsx',
        'json',
        'bash',
        'python',
        'go',
        'rust',
        'sql',
        'html',
        'css',
        'md',
      ],
    });
  }
  return _hl;
}
