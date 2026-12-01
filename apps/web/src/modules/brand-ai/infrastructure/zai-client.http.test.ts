// The model client against a stub of Z.ai's API on this computer (#540): real HTTP, real `fetch`, real timeouts; only
// the backoff's waits are skipped. No request leaves the computer.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_ZAI_KEY, type ZaiStub, completion, startZaiStub, zaiError } from '@test/fakes/zai';
import type { ModelRequest } from '../application/ports';
import { CALL_SETTINGS } from '../domain/tasks';
import { zaiClient } from './zai-client';

let stub: ZaiStub;
beforeAll(async () => {
  stub = await startZaiStub();
});
afterAll(async () => {
  await stub.close();
});
beforeEach(() => {
  stub.reset();
});

const request = (overrides: Partial<ModelRequest> = {}): ModelRequest => ({
  purpose: 'guardrail.classify',
  messages: [
    { role: 'system', content: 'Classify.' },
    { role: 'user', content: '<person_data id="n">{"text":"my bio"}</person_data id="n">' },
  ],
  ...CALL_SETTINGS.classify,
  ...overrides,
});

const client = () =>
  zaiClient({
    baseUrl: stub.url,
    apiKey: TEST_ZAI_KEY,
    model: 'glm-4.7-flash',
    sleep: () => Promise.resolve(),
    backoff: { maxAttempts: 4, baseMs: 10, capMs: 20 },
  });

describe('zaiClient over HTTP (#540)', () => {
  it("sends Z.ai's request shape with the bearer key, and reads its answer", async () => {
    stub.reply({ body: completion('{"in_domain": true, "reason": "bio"}', { tokensIn: 77, tokensOut: 9 }) });
    expect(await client().complete(request())).toEqual({
      ok: true,
      content: '{"in_domain": true, "reason": "bio"}',
      model: 'glm-4.7-flash',
      tokensIn: 77,
      tokensOut: 9,
      truncated: false,
    });
    expect(stub.requests).toHaveLength(1);
    const [sent] = stub.requests;
    expect(sent?.method).toBe('POST');
    expect(sent?.path).toBe('/chat/completions');
    expect(sent?.headers.authorization).toBe(`Bearer ${TEST_ZAI_KEY}`);
    expect(sent?.headers['content-type']).toBe('application/json');
    expect(sent?.body).toEqual({
      model: 'glm-4.7-flash',
      messages: request().messages,
      stream: false,
      max_tokens: CALL_SETTINGS.classify.maxTokens,
      response_format: { type: 'json_object' },
      thinking: { type: 'disabled' },
      do_sample: false,
    });
  });

  it('rides out a 429, then answers', async () => {
    stub.reply({ status: 429, body: zaiError('1302', 'Rate limit reached for requests') }, { body: completion('{}') });
    expect(await client().complete(request())).toMatchObject({ ok: true, content: '{}' });
    expect(stub.requests).toHaveLength(2);
  });

  it('times out a slow answer, trying again only within the deadline', async () => {
    const slow = { delayMs: 2_000 };
    stub.reply(slow, slow, slow, slow);
    const started = Date.now();
    const outcome = await client().complete(request({ timeoutMs: 100, deadlineMs: 230 }));
    expect(outcome).toEqual({ ok: false, failure: { kind: 'timeout' }, model: 'glm-4.7-flash' });
    expect(stub.requests.length).toBeGreaterThanOrEqual(2);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('reports a 500 that lasts as an upstream failure, with its code', async () => {
    const error = { status: 500, body: zaiError('1200', 'API Call Error') };
    stub.reply(error, error, error, error);
    expect(await client().complete(request())).toEqual({
      ok: false,
      failure: { kind: 'upstream', status: 500, code: '1200' },
      model: 'glm-4.7-flash',
    });
    expect(stub.requests).toHaveLength(4);
  });

  it('calls a malformed body invalid_output, without trying again', async () => {
    stub.reply({ raw: '{"choices": [ broken' });
    expect(await client().complete(request())).toEqual({
      ok: false,
      failure: { kind: 'invalid_output', problem: 'the API answered something that is not JSON' },
      model: 'glm-4.7-flash',
    });
    expect(stub.requests).toHaveLength(1);
  });

  it('refuses a spent quota at once', async () => {
    stub.reply({ status: 429, body: zaiError('1308', 'Usage limit reached') });
    expect(await client().complete(request())).toMatchObject({ failure: { kind: 'quota_exhausted', code: '1308' } });
    expect(stub.requests).toHaveLength(1);
  });

  it('answers unreachable as an upstream network failure', async () => {
    const closed = await startZaiStub();
    const url = closed.url;
    await closed.close();
    const outcome = await zaiClient({
      baseUrl: url,
      apiKey: TEST_ZAI_KEY,
      model: 'm',
      sleep: () => Promise.resolve(),
    }).complete(request());
    expect(outcome).toEqual({ ok: false, failure: { kind: 'upstream', status: null, code: 'network' }, model: 'm' });
  });
});
