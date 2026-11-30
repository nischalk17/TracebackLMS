import { Injectable, ServiceUnavailableException } from '@nestjs/common';

/** Injection token so tests (and other providers) can replace Gemini. */
export const LLM_PROVIDER = 'LLM_PROVIDER';

export interface LlmProvider {
  isConfigured(): boolean;
  embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]>;
  generate(system: string, user: string): Promise<string>;
}

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const EMBED_MODEL = 'gemini-embedding-001';
const EMBED_DIMS = 768;
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Gemini over plain HTTPS (free tier). The key goes in a header, never in the
 * URL, so it cannot end up in access logs. Overloaded models are common on the
 * free tier, so every call retries and generation falls through a model list.
 */
@Injectable()
export class GeminiProvider implements LlmProvider {
  private get key() {
    return process.env.GEMINI_API_KEY?.trim();
  }

  private get models() {
    const list = (
      process.env.GEMINI_MODELS ?? 'gemini-3.1-flash-lite,gemini-flash-latest'
    )
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    return list;
  }

  isConfigured() {
    return !!this.key && process.env.ASSISTANT_ENABLED !== 'false';
  }

  private async post(url: string, body: unknown, attempts = 3) {
    let lastStatus = 0;
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await fetch(`${BASE}/${url}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': this.key ?? '',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(25_000),
        });
        if (res.ok) return (await res.json()) as unknown;
        lastStatus = res.status;
        if (!RETRYABLE.has(res.status)) break;
      } catch {
        lastStatus = 0; // network error or timeout: treat as retryable
      }
      await sleep(600 * 2 ** i);
    }
    return { failed: true, status: lastStatus } as const;
  }

  async embed(texts: string[], kind: 'document' | 'query') {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += 50) {
      const batch = texts.slice(i, i + 50);
      const res = (await this.post(`models/${EMBED_MODEL}:batchEmbedContents`, {
        requests: batch.map((text) => ({
          model: `models/${EMBED_MODEL}`,
          content: { parts: [{ text }] },
          taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
          outputDimensionality: EMBED_DIMS,
        })),
      })) as { embeddings?: { values: number[] }[]; failed?: true };
      if (!res.embeddings || res.embeddings.length !== batch.length) {
        throw new ServiceUnavailableException(
          'The study assistant is busy right now. Try again in a minute.',
        );
      }
      out.push(...res.embeddings.map((e) => e.values));
    }
    return out;
  }

  async generate(system: string, user: string) {
    for (const model of this.models) {
      const res = (await this.post(`models/${model}:generateContent`, {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
      })) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = res.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();
      if (text) return text;
    }
    throw new ServiceUnavailableException(
      'The study assistant is busy right now. Try again in a minute.',
    );
  }
}
