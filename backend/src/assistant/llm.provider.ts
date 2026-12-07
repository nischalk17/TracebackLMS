import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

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

export interface GeminiFailure {
  failed: true;
  status: number;
  detail: string;
}

const BUSY = 'The study assistant is busy right now. Try again in a minute.';

/**
 * Turns a failed Gemini call into an honest message. The real status is logged
 * (never the key); students only see a cause they can act on or wait out.
 */
export function unavailable(f?: GeminiFailure) {
  if (!f) return new ServiceUnavailableException(BUSY);
  if (/location is not supported/i.test(f.detail)) {
    return new ServiceUnavailableException(
      "The study assistant is not available from this server's region (the AI provider's free tier does not accept requests from it). Please tell the course owner.",
    );
  }
  if ([400, 401, 403].includes(f.status)) {
    return new ServiceUnavailableException(
      'The study assistant is not set up correctly on this server (the AI provider rejected its request or API key). Please tell the course owner.',
    );
  }
  if (f.status === 404) {
    return new ServiceUnavailableException(
      'The study assistant is not set up correctly on this server (an AI model is unavailable). Please tell the course owner.',
    );
  }
  if (f.status === 429) {
    return new ServiceUnavailableException(
      'The study assistant has reached its free usage limit for now. Try again later.',
    );
  }
  return new ServiceUnavailableException(BUSY);
}

/**
 * Gemini over plain HTTPS (free tier). The key goes in a header, never in the
 * URL, so it cannot end up in access logs. Overloaded models are common on the
 * free tier, so every call retries and generation falls through a model list.
 */
@Injectable()
export class GeminiProvider implements LlmProvider {
  private readonly logger = new Logger(GeminiProvider.name);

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
    let detail = 'network error or timeout';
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
        detail = await res
          .json()
          .then((j: { error?: { message?: string } }) =>
            String(j?.error?.message ?? res.statusText).slice(0, 200),
          )
          .catch(() => res.statusText);
        if (!RETRYABLE.has(res.status)) break;
      } catch {
        lastStatus = 0; // network error or timeout: treat as retryable
        detail = 'network error or timeout';
      }
      await sleep(600 * 2 ** i);
    }
    this.logger.warn(
      `Gemini call to ${url.split(':')[0]} failed: status ${lastStatus}, ${detail}`,
    );
    return { failed: true, status: lastStatus, detail } as GeminiFailure;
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
      })) as { embeddings?: { values: number[] }[] } & Partial<GeminiFailure>;
      if (!res.embeddings || res.embeddings.length !== batch.length) {
        throw unavailable(res.failed ? (res as GeminiFailure) : undefined);
      }
      out.push(...res.embeddings.map((e) => e.values));
    }
    return out;
  }

  async generate(system: string, user: string) {
    let failure: GeminiFailure | undefined;
    for (const model of this.models) {
      const res = (await this.post(`models/${model}:generateContent`, {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
      })) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      } & Partial<GeminiFailure>;
      if (res.failed) {
        failure = res as GeminiFailure;
        // A rejected key fails the same way on every model: stop early.
        if ([400, 401, 403].includes(failure.status)) break;
      }
      const text = res.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();
      if (text) return text;
    }
    throw unavailable(failure);
  }
}
