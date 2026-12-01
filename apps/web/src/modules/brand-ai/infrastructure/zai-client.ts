// The model client for Z.ai's OpenAI-compatible API (#540, PRD D3): `POST {baseUrl}/chat/completions` with the
// server's key as a bearer token, `fetch` and no SDK. Every request asks for JSON (`response_format: json_object`),
// with GLM's thinking mode as the task says, and ends after its timeout. A 429 that waiting fixes (Z.ai's codes 1302
// and 1305, or none), a 5xx, a network error or a timeout is tried again after a backoff with jitter, within the
// request's deadline and at most four times; a 429 no wait fixes (a quota, a balance, a plan) is not. The free tier
// allows about one request at a time, so this process sends one at a time and queues the rest. Z.ai's errors become
// our failures with its status and code, never its words; the key is never logged. The tests use a stub server on
// this computer (`apps/web/test/fakes/zai.ts`), never Z.ai.
import type { ModelClient, ModelRequest, ModelResult } from '../application/ports';
import { type BackoffPolicy, DEFAULT_BACKOFF, backoffDelay, retryAfterMs } from '../domain/backoff';
import type { ModelFailure } from '../domain/failures';

/** How the client is set up: Z.ai's address, the key and the model, and for tests the clock, waits and draws. */
export interface ZaiClientOptions {
  /** The API's base, such as `https://api.z.ai/api/paas/v4`, with no trailing slash. */
  baseUrl: string;
  /** The server's `ZAI_API_KEY`. */
  apiKey: string;
  /** The model, such as `glm-4.7-flash`. */
  model: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
  backoff?: BackoffPolicy;
  /** Requests this process sends at once; the rest wait their turn within their deadline. */
  concurrency?: number;
}

/** Z.ai's 429 codes that no wait fixes today: a balance, a usage or plan limit, the fair-use policy. */
const QUOTA_CODES = new Set([
  '1113',
  '1308',
  '1309',
  '1310',
  '1311',
  '1313',
  '1314',
  '1315',
  '1316',
  '1317',
  '1318',
  '1319',
  '1320',
  '1321',
]);

/** Z.ai's code for input or output its own safety filter stopped. */
const FILTERED_CODE = '1301';

/** The largest answer read; Z.ai's are far smaller, so anything beyond is not its answer. */
const MAX_BODY = 2_000_000;

/** One try's result: the final answer (or failure), or a failure worth another try, with Z.ai's `Retry-After`. */
type Try = { final: ModelResult } | { again: ModelFailure; retryAfterMs: number | null };

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** Z.ai's business code in an error body (`{"error": {"code": "1302"}}`, or `{"code": 1302}`), or null. */
export function errorCode(body: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const top = record(parsed);
  const code = record(top?.error)?.code ?? top?.code;
  return typeof code === 'string' || typeof code === 'number' ? String(code) : null;
}

/** Whether an error from `fetch` or a body read is the request's own timeout. */
const isTimeout = (error: unknown) =>
  error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');

/** A count of tokens Z.ai reported, or 0. */
const tokens = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);

/** One slot per request in flight; a request waits for a slot until `until`, and gives up then. */
function slots(size: number, now: () => number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return {
    acquire(until: number): Promise<boolean> {
      if (active < size) {
        active += 1;
        return Promise.resolve(true);
      }
      return new Promise((resolve) => {
        const turn = () => {
          clearTimeout(timer);
          active += 1;
          resolve(true);
        };
        const timer = setTimeout(
          () => {
            waiting.splice(waiting.indexOf(turn), 1);
            resolve(false);
          },
          Math.max(0, until - now()),
        );
        waiting.push(turn);
      });
    },
    release() {
      active -= 1;
      waiting.shift()?.();
    },
  };
}

/** A `ModelClient` for Z.ai's chat completions. One per process, so its queue covers every request. */
export function zaiClient({
  baseUrl,
  apiKey,
  model,
  fetch: request = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random = Math.random,
  now = Date.now,
  backoff = DEFAULT_BACKOFF,
  concurrency = 1,
}: ZaiClientOptions): ModelClient {
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const queue = slots(Math.max(1, concurrency), now);
  const failed = (failure: ModelFailure): ModelResult => ({ ok: false, failure, model });

  /** The request's body, in Z.ai's shape. */
  const bodyOf = (call: ModelRequest) =>
    JSON.stringify({
      model,
      messages: call.messages,
      stream: false,
      max_tokens: call.maxTokens,
      response_format: { type: 'json_object' },
      thinking: { type: call.thinking ? 'enabled' : 'disabled' },
      ...(call.temperature === null ? { do_sample: false } : { temperature: call.temperature }),
    });

  /** A 200's body as the answer, or why it isn't one. */
  function answerOf(text: string): Try {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { final: failed({ kind: 'invalid_output', problem: 'the API answered something that is not JSON' }) };
    }
    const body = record(parsed);
    const choices = body?.choices;
    const choice = Array.isArray(choices) ? record(choices[0]) : null;
    const finish = choice?.finish_reason;
    if (finish === 'sensitive') return { final: failed({ kind: 'content_filtered' }) };
    if (finish === 'network_error')
      return { again: { kind: 'upstream', status: 200, code: 'network_error' }, retryAfterMs: null };
    if (finish === 'model_context_window_exceeded')
      return { final: failed({ kind: 'upstream', status: 200, code: 'context_window' }) };
    const content = record(choice?.message)?.content;
    if (typeof content !== 'string')
      return { final: failed({ kind: 'invalid_output', problem: 'the API answered with no content' }) };
    const usage = record(body?.usage);
    return {
      final: {
        ok: true,
        content,
        model: typeof body?.model === 'string' && body.model ? body.model : model,
        tokensIn: tokens(usage?.prompt_tokens),
        tokensOut: tokens(usage?.completion_tokens),
        truncated: finish === 'length',
      },
    };
  }

  /** One try within `timeoutMs`. */
  async function attempt(call: ModelRequest, timeoutMs: number): Promise<Try> {
    let response: Response;
    let text: string;
    try {
      response = await request(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: bodyOf(call),
        signal: AbortSignal.timeout(timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      return isTimeout(error)
        ? { again: { kind: 'timeout' }, retryAfterMs: null }
        : { again: { kind: 'upstream', status: null, code: 'network' }, retryAfterMs: null };
    }
    if (text.length > MAX_BODY)
      return { final: failed({ kind: 'invalid_output', problem: 'the API answered too much' }) };
    if (response.status === 200) return answerOf(text);
    const code = errorCode(text);
    if (response.status === 429) {
      if (code !== null && QUOTA_CODES.has(code)) return { final: failed({ kind: 'quota_exhausted', code }) };
      const hint = retryAfterMs(response.headers.get('retry-after'), now());
      return { again: { kind: 'rate_limited', retryAfterMs: hint }, retryAfterMs: hint };
    }
    if (response.status >= 500)
      return { again: { kind: 'upstream', status: response.status, code }, retryAfterMs: null };
    if (code === FILTERED_CODE) return { final: failed({ kind: 'content_filtered' }) };
    return { final: failed({ kind: 'upstream', status: response.status, code }) };
  }

  return {
    async complete(call) {
      const deadline = now() + call.deadlineMs;
      if (!(await queue.acquire(deadline))) return failed({ kind: 'timeout' });
      try {
        let last: ModelFailure = { kind: 'timeout' };
        for (let tries = 1; tries <= backoff.maxAttempts; tries += 1) {
          const remaining = deadline - now();
          if (remaining <= 0) break;
          const result = await attempt(call, Math.min(call.timeoutMs, remaining));
          if ('final' in result) return result.final;
          last = result.again;
          if (tries === backoff.maxAttempts) break;
          const wait = backoffDelay(tries, backoff, random, result.retryAfterMs);
          if (now() + wait >= deadline) break;
          await sleep(wait);
        }
        return failed(last);
      } finally {
        queue.release();
      }
    },
  };
}
