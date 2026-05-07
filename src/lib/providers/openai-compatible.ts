import { parseSSE } from '@/lib/streaming/sse';
import type { ErrorCode } from '@/types';
import type { ChatChunk, ChatRequest, ProviderAdapter, ToolCall } from './types';

function statusToCode(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  return 'unknown';
}

interface OpenAIDelta {
  choices?: Array<{
    delta?: {
      content?: string;
      reasoning_content?: string;
      tool_calls?: Array<{
        index: number;
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason?: string;
  }>;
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
          ...(req.tools?.length ? { tools: req.tools, tool_choice: 'auto' } : {}),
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
    // 累积 tool_calls（流式下按 index 拼接）
    const toolCallBuffers: Record<number, { id: string; name: string; args: string }> = {};

    try {
      for await (const evt of parseSSE(response.body)) {
        if (evt.data === '[DONE]') break;
        let parsed: OpenAIDelta;
        try {
          parsed = JSON.parse(evt.data) as OpenAIDelta;
        } catch {
          continue;
        }

        const choice = parsed.choices?.[0];
        const delta = choice?.delta;

        // 普通文本。reasoning_content 是模型思考过程，不能作为用户可见正文渲染。
        if (typeof delta?.content === 'string' && delta.content) {
          yield { type: 'text', delta: delta.content };
        }
        if (typeof delta?.reasoning_content === 'string' && delta.reasoning_content) {
          yield { type: 'reasoning', delta: delta.reasoning_content };
        }

        // tool_calls 流式拼接
        if (delta?.tool_calls) {
          for (const tc of delta.tool_calls) {
            const buf = toolCallBuffers[tc.index] ?? { id: '', name: '', args: '' };
            if (tc.id) buf.id = tc.id;
            if (tc.function?.name) buf.name += tc.function.name;
            if (tc.function?.arguments) buf.args += tc.function.arguments;
            toolCallBuffers[tc.index] = buf;
          }
        }

        if (parsed.usage) {
          usage = {
            promptTokens: parsed.usage.prompt_tokens ?? 0,
            completionTokens: parsed.usage.completion_tokens ?? 0,
          };
        }
      }

      // 流结束后，emit 完整的 tool_calls
      for (const [idx, buf] of Object.entries(toolCallBuffers)) {
        const toolCall: ToolCall = {
          id: buf.id || `call_${idx}`,
          type: 'function',
          function: { name: buf.name, arguments: buf.args },
        };
        yield { type: 'tool_call', toolCall };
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
