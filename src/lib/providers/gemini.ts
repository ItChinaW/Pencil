import { parseSSE } from '@/lib/streaming/sse';
import type { ErrorCode } from '@/types';
import type { ChatChunk, ChatMessage, ChatRequest, ProviderAdapter } from './types';

function statusToCode(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  return 'unknown';
}

interface GeminiEventData {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

function toGeminiContents(messages: ChatMessage[]) {
  return messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
}

export const geminiAdapter: ProviderAdapter = {
  id: 'gemini',
  async *chat(req: ChatRequest): AsyncIterable<ChatChunk> {
    const systemMsg = req.messages.find((m) => m.role === 'system');
    const url =
      `${req.baseURL.replace(/\/$/, '')}/v1beta/models/${req.model}:streamGenerateContent` +
      `?alt=sse&key=${encodeURIComponent(req.apiKey)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: toGeminiContents(req.messages),
          ...(systemMsg ? { systemInstruction: { parts: [{ text: systemMsg.content }] } } : {}),
          ...(req.temperature !== undefined
            ? { generationConfig: { temperature: req.temperature } }
            : {}),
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

    let promptTokens = 0;
    let completionTokens = 0;
    try {
      for await (const evt of parseSSE(response.body)) {
        let parsed: GeminiEventData;
        try {
          parsed = JSON.parse(evt.data) as GeminiEventData;
        } catch {
          continue;
        }
        const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text === 'string') yield { type: 'text', delta: text };
        if (parsed.usageMetadata) {
          promptTokens = parsed.usageMetadata.promptTokenCount ?? promptTokens;
          completionTokens = parsed.usageMetadata.candidatesTokenCount ?? completionTokens;
        }
      }
      yield { type: 'done', usage: { promptTokens, completionTokens } };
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
