import { afterEach, describe, expect, it, vi } from 'vitest';
import { completion, zaiError } from '@test/fakes/zai';
import type { ModelRequest } from '../application/ports';
import { backoffDelay } from '../domain/backoff';
import { CALL_SETTINGS } from '../domain/tasks';
import { errorCode, zaiClient } from './zai-client';

const KEY = 'zai_unit_test_key';
const BASE = 'https://zai.example.test/api/paas/v4';

const request = (overrides: Partial<ModelRequest> = {}): ModelRequest => ({
  purpose: 'book.voice',
  messages: [
    { role: 'system', content: 'S' },
    { role: 'user', content: 'U' },
  ],
  ...CALL_SETTINGS.section,
  ...overrides,
});

type Reply = { status?: number; body?: unknown; raw?: string; headers?: Record<string, string> } | Error;

/** A fetch that answers from a script, keeps each call, and a clock the waits move. */
function harness(...script: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  let clock = 0;
  const sleeps: number[] = [];
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    calls.push({ url, init: init ?? {} });
    const next = script.shift() ?? { body: completion('{"ok": true}') };
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(
      new Response(next.raw ?? JSON.stringify(next.body ?? completion('{}')), {
        status: next.status ?? 200,
        headers: next.headers,
      }),
    );
  });
  const client = zaiClient({
    baseUrl: `${BASE}/`,
    apiKey: KEY,
    model: 'glm-4.7-flash',
    fetch: fetch as typeof globalThis.fetch,
    sleep: (ms) => {
      sleeps.push(ms);
      clock += ms;
      return Promise.resolve();
    },
    random: () => 0.5,
    now: () => clock,
  });
  return { client, calls, sleeps, tick: (ms: number) => (clock += ms) };
}

const timeoutError = () => new DOMException('The operation timed out.', 'TimeoutError');

describe('zaiClient: the request (#540)', () => {
  it('posts to /chat/completions with the key as a bearer token, asking for JSON', async () => {
    const { client, calls } = harness();
    await client.complete(request());
    expect(calls).toHaveLength(1);
    const [{ url, init }] = calls as [{ url: string; init: RequestInit }];
    expect(url).toBe(`${BASE}/chat/completions`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      authorization: `Bearer ${KEY}`,
      'content-type': 'application/json',
      accept: 'application/json',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'glm-4.7-flash',
      messages: request().messages,
      stream: false,
      max_tokens: CALL_SETTINGS.section.maxTokens,
      response_format: { type: 'json_object' },
      thinking: { type: 'disabled' },
      temperature: 0.7,
    });
  });

  it('turns sampling off for a classification, and thinking on when asked', async () => {
    const { client, calls } = harness();
    await client.complete(request({ temperature: null, thinking: true }));
    const body = JSON.parse(calls[0]?.init.body as string) as Record<string, unknown>;
    expect(body.do_sample).toBe(false);
    expect(body).not.toHaveProperty('temperature');
    expect(body.thinking).toEqual({ type: 'enabled' });
  });
});

describe('zaiClient: the answer (#540)', () => {
  it('reads the content, the model, the tokens, and whether it was cut off', async () => {
    const { client } = harness(
      { body: completion('{"a": 1}', { model: 'glm-4.7-flash-0119', tokensIn: 321, tokensOut: 45 }) },
      { body: completion('{"a": ', { finish: 'length' }) },
    );
    expect(await client.complete(request())).toEqual({
      ok: true,
      content: '{"a": 1}',
      model: 'glm-4.7-flash-0119',
      tokensIn: 321,
      tokensOut: 45,
      truncated: false,
    });
    expect(await client.complete(request())).toMatchObject({ ok: true, truncated: true });
  });

  it('counts no tokens it was not told, and keeps the configured model when none is named', async () => {
    const { client } = harness({ body: { choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] } });
    expect(await client.complete(request())).toMatchObject({
      ok: true,
      model: 'glm-4.7-flash',
      tokensIn: 0,
      tokensOut: 0,
    });
  });

  it("maps Z.ai's own safety filter, and a context that is too long", async () => {
    const { client } = harness(
      { body: completion('', { finish: 'sensitive' }) },
      { status: 400, body: zaiError('1301') },
      { body: completion('', { finish: 'model_context_window_exceeded' }) },
    );
    expect(await client.complete(request())).toMatchObject({ ok: false, failure: { kind: 'content_filtered' } });
    expect(await client.complete(request())).toMatchObject({ ok: false, failure: { kind: 'content_filtered' } });
    expect(await client.complete(request())).toMatchObject({
      ok: false,
      failure: { kind: 'upstream', status: 200, code: 'context_window' },
    });
  });

  it('calls an answer it cannot read invalid_output: not JSON, no content, or far too much', async () => {
    const { client } = harness(
      { raw: '<html>Bad gateway</html>' },
      { body: { choices: [] } },
      { body: { choices: [{ message: { content: 42 } }] } },
      { raw: 'x'.repeat(2_000_001) },
    );
    for (const problem of [
      'the API answered something that is not JSON',
      'the API answered with no content',
      'the API answered with no content',
      'the API answered too much',
    ])
      expect(await client.complete(request())).toEqual({
        ok: false,
        failure: { kind: 'invalid_output', problem },
        model: 'glm-4.7-flash',
      });
  });
});

describe('zaiClient: retries with backoff (#540)', () => {
  it('waits and tries again after a 429, then answers', async () => {
    const { client, calls, sleeps } = harness(
      { status: 429, body: zaiError('1302') },
      { body: completion('{"ok": 1}') },
    );
    expect(await client.complete(request())).toMatchObject({ ok: true, content: '{"ok": 1}' });
    expect(calls).toHaveLength(2);
    expect(sleeps).toEqual([backoffDelay(1, { maxAttempts: 4, baseMs: 1_000, capMs: 8_000 }, () => 0.5)]);
  });

  it("waits at least as long as Z.ai's Retry-After says", async () => {
    const { client, sleeps } = harness({ status: 429, body: zaiError('1305'), headers: { 'retry-after': '5' } }, {});
    await client.complete(request());
    expect(sleeps).toEqual([5_000]);
  });

  it('stops after four tries, longer apart each time, and says it stayed rate-limited', async () => {
    const limited = { status: 429, body: zaiError('1302'), headers: { 'retry-after': '1' } };
    const { client, calls, sleeps } = harness(limited, limited, limited, limited, {});
    expect(await client.complete(request())).toEqual({
      ok: false,
      failure: { kind: 'rate_limited', retryAfterMs: 1_000 },
      model: 'glm-4.7-flash',
    });
    expect(calls).toHaveLength(4);
    expect(sleeps).toEqual([1_000, 1_500, 3_000]);
  });

  it('tries again after a 429 with no code, a 5xx, a network error, a timeout and a dropped answer', async () => {
    const { client, calls } = harness(
      { status: 429, raw: 'Too Many Requests' },
      { status: 503, body: zaiError('1234') },
      new TypeError('fetch failed'),
      { body: completion('', { finish: 'network_error' }) },
      {},
    );
    // Four tries at most: the fifth answer is never asked for.
    expect(await client.complete(request())).toMatchObject({
      ok: false,
      failure: { kind: 'upstream', status: 200, code: 'network_error' },
    });
    expect(calls).toHaveLength(4);

    const timing = harness(timeoutError(), {});
    expect(await timing.client.complete(request())).toMatchObject({ ok: true });
    expect(timing.calls).toHaveLength(2);
  });

  it('reports the last failure: a timeout, a 500, a network error', async () => {
    expect(
      await harness(timeoutError(), timeoutError(), timeoutError(), timeoutError()).client.complete(request()),
    ).toMatchObject({
      failure: { kind: 'timeout' },
    });
    const error500 = { status: 500, body: zaiError('1200') };
    expect(await harness(error500, error500, error500, error500).client.complete(request())).toMatchObject({
      failure: { kind: 'upstream', status: 500, code: '1200' },
    });
    const down = new TypeError('fetch failed');
    expect(await harness(down, down, down, down).client.complete(request())).toMatchObject({
      failure: { kind: 'upstream', status: null, code: 'network' },
    });
  });

  it('never retries what waiting does not fix: a spent quota, the key, a bad parameter', async () => {
    for (const [reply, failure] of [
      [
        { status: 429, body: zaiError('1113') },
        { kind: 'quota_exhausted', code: '1113' },
      ],
      [
        { status: 429, body: zaiError('1308') },
        { kind: 'quota_exhausted', code: '1308' },
      ],
      [
        { status: 401, body: zaiError('1000') },
        { kind: 'upstream', status: 401, code: '1000' },
      ],
      [
        { status: 400, body: zaiError('1214') },
        { kind: 'upstream', status: 400, code: '1214' },
      ],
      [
        { status: 404, raw: 'not found' },
        { kind: 'upstream', status: 404, code: null },
      ],
    ] as const) {
      const { client, calls, sleeps } = harness(reply, {});
      expect(await client.complete(request()), JSON.stringify(reply)).toMatchObject({ ok: false, failure });
      expect(calls).toHaveLength(1);
      expect(sleeps).toEqual([]);
    }
  });

  it('never tries beyond the deadline, nor waits past it', async () => {
    const limited = { status: 429, body: zaiError('1302'), headers: { 'retry-after': '30' } };
    const { client, calls } = harness(limited, {});
    expect(await client.complete(request({ deadlineMs: 20_000 }))).toMatchObject({ failure: { kind: 'rate_limited' } });
    expect(calls).toHaveLength(1);
  });

  it('gives each try at most the time left before the deadline', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const { client } = harness();
    await client.complete(request({ timeoutMs: 60_000, deadlineMs: 5_000 }));
    expect(timeout).toHaveBeenCalledWith(5_000);
    timeout.mockRestore();
  });

  it('never puts the key in what it answers', async () => {
    const { client } = harness({ status: 401, body: zaiError('1000', `bad key ${KEY}`) });
    expect(JSON.stringify(await client.complete(request()))).not.toContain(KEY);
  });
});

describe('zaiClient: one request at a time (#540)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends the next request only once the one before has its answer', async () => {
    const releases: (() => void)[] = [];
    const started: string[] = [];
    const fetch = (_url: unknown, init?: RequestInit) => {
      const purpose =
        (JSON.parse(init?.body as string) as { messages: { content: string }[] }).messages[0]?.content ?? '';
      started.push(purpose);
      return new Promise<Response>((resolve) => {
        releases.push(() => resolve(new Response(JSON.stringify(completion('{}')))));
      });
    };
    const client = zaiClient({ baseUrl: BASE, apiKey: KEY, model: 'm', fetch });
    const first = client.complete(request({ messages: [{ role: 'system', content: 'first' }] }));
    const second = client.complete(request({ messages: [{ role: 'system', content: 'second' }] }));
    await vi.waitFor(() => expect(started).toEqual(['first']));
    releases[0]?.();
    await first;
    await vi.waitFor(() => expect(started).toEqual(['first', 'second']));
    releases[1]?.();
    expect(await second).toMatchObject({ ok: true });
  });

  it('gives up waiting for its turn at the deadline, as a timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    let release: () => void = () => undefined;
    const fetch = () =>
      new Promise<Response>((resolve) => {
        release = () => resolve(new Response(JSON.stringify(completion('{}'))));
      });
    const client = zaiClient({ baseUrl: BASE, apiKey: KEY, model: 'm', fetch });
    const first = client.complete(request());
    const second = client.complete(request({ deadlineMs: 1_000 }));
    await vi.advanceTimersByTimeAsync(1_001);
    expect(await second).toEqual({ ok: false, failure: { kind: 'timeout' }, model: 'm' });
    release();
    expect(await first).toMatchObject({ ok: true });
  });
});

describe('errorCode (#540)', () => {
  it("reads Z.ai's business code in either shape", () => {
    expect(errorCode('{"error": {"code": "1302", "message": "Rate limit"}}')).toBe('1302');
    expect(errorCode('{"code": 1214, "message": "bad"}')).toBe('1214');
    expect(errorCode('{"error": {"message": "no code"}}')).toBeNull();
    expect(errorCode('Too Many Requests')).toBeNull();
    expect(errorCode('[]')).toBeNull();
  });
});
