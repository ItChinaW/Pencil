import { describe, it, expect } from 'vitest';
import { parseSSE } from './sse';

function streamFrom(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
}

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe('parseSSE', () => {
  it('parses single data event', async () => {
    const stream = streamFrom(['data: hello\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: 'hello' }]);
  });

  it('parses event: + data:', async () => {
    const stream = streamFrom(['event: message\ndata: {"a":1}\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ event: 'message', data: '{"a":1}' }]);
  });

  it('parses multiple events split across chunks', async () => {
    const stream = streamFrom(['data: a\n\nda', 'ta: b\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: 'a' }, { data: 'b' }]);
  });

  it('skips comment lines (starting with :)', async () => {
    const stream = streamFrom([': keep-alive\n\ndata: x\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: 'x' }]);
  });

  it('handles UTF-8 multi-byte split across chunks', async () => {
    const encoder = new TextEncoder();
    const full = encoder.encode('data: 你好\n\n');
    const split = [full.slice(0, 8), full.slice(8)];
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        split.forEach((p) => c.enqueue(p));
        c.close();
      },
    });
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: '你好' }]);
  });

  it('joins multi-line data with newline', async () => {
    const stream = streamFrom(['data: line1\ndata: line2\n\n']);
    const events = await collect(parseSSE(stream));
    expect(events).toEqual([{ data: 'line1\nline2' }]);
  });
});
