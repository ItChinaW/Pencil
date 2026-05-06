import { parseSSE } from '@/lib/streaming/sse';
import type { ErrorCode } from '@/types';
import type { ChatChunk, ChatMessage, ChatRequest, ProviderAdapter } from './types';

function statusToCode(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  return 'unknown';
}

interface AnthropicEventData {
  type?: string;
  delta?: { type?: string; text?: string };
  usage?: { input_tokens?: number; output_tokens?: number };
}

export const anthropicAdapter: ProviderAdapter = {
  id: 'anthropic',
  async *chat(req: ChatRequest): AsyncIterable<ChatChunk> {
    const url = `${req.baseURL.replace(/\/$/, '')}/v1/messages`;
    const systemMsg = req.messages.find((m) => m.role === 'system');
    const nonSystem: ChatMessage[] = req.messages.filter((m) => m.role !== 'system');

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': req.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: req.model,
          max_tokens: 4096,
          stream: true,
          ...(systemMsg ? { system: systemMsg.content } : {}),
          messages: nonSystem.map((m) => ({ role: m.role, content: m.content })),
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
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

    let inputTokens = 0;
    let outputTokens = 0;
    try {
      for await (const evt of parseSSE(response.body)) {
        let parsed: AnthropicEventData;
        try {
          parsed = JSON.parse(evt.data) as AnthropicEventData;
        } catch {
          continue;
        }
        if (parsed.type === 'content_block_delta' && parsed.delta?.type === 'text_delta') {
          yield { type: 'text', delta: parsed.delta.text ?? '' };
        }
        if (parsed.type === 'message_start' && parsed.usage?.input_tokens !== undefined) {
          inputTokens = parsed.usage.input_tokens;
        }
        if (parsed.type === 'message_delta' && parsed.usage?.output_tokens !== undefined) {
          outputTokens = parsed.usage.output_tokens;
        }
        if (parsed.type === 'message_stop') break;
      }
      yield {
        type: 'done',
        usage: { promptTokens: inputTokens, completionTokens: outputTokens },
      };
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') {
        yield { type: 'done' };
        return;
      }
      yield { type: 'error', code: 'network', message: err.message };
    }
  },
};
