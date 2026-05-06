import { parseSSE } from '@/lib/streaming/sse';
import type { ErrorCode } from '@/types';
import type { ChatChunk, ChatRequest, ProviderAdapter } from './types';

function statusToCode(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  return 'unknown';
}

interface OpenAIDelta {
  choices?: Array<{ delta?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export const openaiCompatibleAdapter: ProviderAdapter = {
  id: 'openai-compatible',
  async *chat(req: ChatRequest): AsyncIterable<ChatChunk> {
    const url = `${req.baseURL.replace(/\/$/, '')}/chat/completions`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${req.apiKey}`,
        },
        body: JSON.stringify({
          model: req.model,
          messages: req.messages,
          stream: true,
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
          stream_options: { include_usage: true },
        }),
        signal: req.signal,
      });
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') {
        yield { type: 'done' };
        return;
      }
      yield { type: 'error', code: 'network', message: err.message };
      return;
    }

    if (!response.ok || !response.body) {
      const code = statusToCode(response.status);
      let message = `HTTP ${response.status}`;
      try {
        const j = (await response.json()) as { error?: { message?: string } };
        if (j?.error?.message) message = j.error.message;
      } catch {
        /* ignore */
      }
      yield { type: 'error', code, message };
      return;
    }

    let usage: { promptTokens: number; completionTokens: number } | undefined;
    try {
      for await (const evt of parseSSE(response.body)) {
        if (evt.data === '[DONE]') break;
        let parsed: OpenAIDelta;
        try {
          parsed = JSON.parse(evt.data) as OpenAIDelta;
        } catch {
          continue;
        }
        const delta = parsed.choices?.[0]?.delta?.content;
        if (typeof delta === 'string') {
          yield { type: 'text', delta };
        }
        if (parsed.usage) {
          usage = {
            promptTokens: parsed.usage.prompt_tokens ?? 0,
            completionTokens: parsed.usage.completion_tokens ?? 0,
          };
        }
      }
      yield { type: 'done', usage };
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') {
        yield { type: 'done', usage };
        return;
      }
      yield { type: 'error', code: 'network', message: err.message };
    }
  },
};
