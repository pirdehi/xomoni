import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { MAX_EARLY_RETRIES, type SaveOutcome, type SendAnswers, createAnswerSaver, sendAnswers } from './answer-saver';

const SESSION = '00000000-0000-4000-b000-000000000001';

/** A send that answers each call from `outcomes` in turn (then saved); after `holdNext`, the next call waits for `release`. */
function scriptedSend(outcomes: SaveOutcome[] = []) {
  const calls: { answers: Record<string, unknown>; keepalive: boolean }[] = [];
  let release: (() => void) | null = null;
  let hold = false;
  const send = vi.fn<SendAnswers>(async (_session, answers, { keepalive }) => {
    calls.push({ answers: { ...answers }, keepalive });
    if (hold) {
      hold = false;
      await new Promise<void>((resolve) => (release = resolve));
    }
    return outcomes.shift() ?? { ok: true };
  });
  return {
    send,
    calls,
    holdNext: () => {
      hold = true;
    },
    release: () => release?.(),
  };
}

describe('createAnswerSaver (#541)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends an answer at once, and says when everything is saved', async () => {
    const { send, calls } = scriptedSend();
    const onChange = vi.fn();
    const saver = createAnswerSaver({ sessionId: SESSION, send, onChange });
    saver.set('a01', 4);
    expect(saver.state()).toMatchObject({ status: 'saving', unsaved: 1 });
    await vi.waitFor(() => expect(saver.state().status).toBe('saved'));
    expect(calls).toEqual([{ answers: { a01: 4 }, keepalive: false }]);
    expect(send).toHaveBeenCalledWith(SESSION, { a01: 4 }, { keepalive: false });
    expect(saver.state()).toEqual({ status: 'saved', error: null, unsaved: 0, problems: {} });
    expect(onChange).toHaveBeenCalled();
  });

  it('sends typed answers after a pause, the latest value only', async () => {
    const { calls, send } = scriptedSend();
    const saver = createAnswerSaver({ sessionId: SESSION, send, delayMs: 800 });
    saver.set('role', 'W', { defer: true });
    saver.set('role', 'Wr', { defer: true });
    await vi.advanceTimersByTimeAsync(500);
    saver.set('role', 'Writer', { defer: true });
    await vi.advanceTimersByTimeAsync(799);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(calls).toEqual([{ answers: { role: 'Writer' }, keepalive: false }]));
  });

  it('sends one write at a time, gathering what came meanwhile into the next', async () => {
    const script = scriptedSend();
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    script.holdNext();
    saver.set('a01', 4);
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    saver.set('a02', 2);
    saver.set('a03', 5);
    saver.set('a02', 3);
    expect(script.calls).toHaveLength(1);
    expect(saver.state().unsaved).toBe(3);
    script.release();
    await vi.waitFor(() => expect(saver.state().status).toBe('saved'));
    expect(script.calls.map((call) => call.answers)).toEqual([{ a01: 4 }, { a02: 3, a03: 5 }]);
  });

  it('keeps a failed answer to send again, and says why', async () => {
    const script = scriptedSend([{ ok: false, error: BRAND_PROBLEM_MESSAGES.failed }]);
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    saver.set('a01', 4);
    await vi.waitFor(() => expect(saver.state().status).toBe('error'));
    expect(saver.state()).toMatchObject({ error: BRAND_PROBLEM_MESSAGES.failed, unsaved: 1 });
    expect(await saver.flush()).toBe(true);
    expect(script.calls.map((call) => call.answers)).toEqual([{ a01: 4 }, { a01: 4 }]);
    expect(saver.state()).toMatchObject({ status: 'saved', error: null, unsaved: 0 });
  });

  it('keeps a newer answer over a failed older one', async () => {
    const script = scriptedSend([{ ok: false, error: 'down' }]);
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    script.holdNext();
    saver.set('a01', 4);
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    saver.set('a01', 5, { defer: true });
    script.release();
    await vi.waitFor(() => expect(saver.state().status).toBe('error'));
    await saver.flush();
    expect(script.calls.at(-1)?.answers).toEqual({ a01: 5 });
  });

  it('drops an answer the server refused as not fitting, showing why, until it is changed', async () => {
    const script = scriptedSend([
      { ok: false, error: BRAND_PROBLEM_MESSAGES.invalid_answer, problems: { role: 'That answer is too long.' } },
    ]);
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    saver.set('role', 'x'.repeat(50));
    await vi.waitFor(() => expect(saver.state().status).toBe('error'));
    expect(saver.state()).toMatchObject({ problems: { role: 'That answer is too long.' }, unsaved: 0 });
    expect(await saver.flush()).toBe(false);
    saver.set('role', 'Writer');
    expect(saver.state().problems).toEqual({});
    expect(await saver.flush()).toBe(true);
  });

  it('tries again by itself after the wait the server asked for', async () => {
    const script = scriptedSend([{ ok: false, error: BRAND_PROBLEM_MESSAGES.rate_limited, retryAfterMs: 2_000 }]);
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    saver.set('a01', 4);
    await vi.advanceTimersByTimeAsync(0);
    expect(saver.state().status).toBe('error');
    await vi.advanceTimersByTimeAsync(1_998);
    expect(script.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(saver.state().status).toBe('saved'));
    expect(script.calls).toHaveLength(2);
  });

  it('flushes a deferred answer at once, and with nothing to send is saved', async () => {
    const script = scriptedSend();
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    expect(await saver.flush()).toBe(true);
    saver.set('role', 'Writer', { defer: true });
    expect(await saver.flush()).toBe(true);
    expect(script.calls).toEqual([{ answers: { role: 'Writer' }, keepalive: false }]);
  });

  it('flush sends an answer given while the last write was on its way', async () => {
    const script = scriptedSend();
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    script.holdNext();
    saver.set('a01', 4);
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    const flushed = saver.flush();
    saver.set('a02', 1, { defer: true });
    script.release();
    expect(await flushed).toBe(true);
    expect(script.calls.map((call) => call.answers)).toEqual([{ a01: 4 }, { a02: 1 }]);
  });

  it('on leaving, sends what isn’t saved, the one on its way included, with keepalive', async () => {
    const script = scriptedSend();
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    saver.leave();
    expect(script.calls).toEqual([]);
    script.holdNext();
    saver.set('a01', 4);
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    saver.set('role', 'Typed', { defer: true });
    saver.leave();
    expect(script.calls[1]).toEqual({ answers: { a01: 4, role: 'Typed' }, keepalive: true });
    await vi.waitFor(() => expect(saver.state().unsaved).toBe(1));
    script.release();
    await vi.waitFor(() => expect(saver.state().status).toBe('saved'));
    // The deferred answer went with the page; its timer sends nothing more.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(script.calls).toHaveLength(2);
  });

  it('sends a failed write again ahead of the answers given meanwhile, in the order given (#617)', async () => {
    const script = scriptedSend([{ ok: false, error: BRAND_PROBLEM_MESSAGES.rate_limited, retryAfterMs: 1_000 }]);
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    script.holdNext();
    saver.set('gate', 'open');
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    saver.set('mood', 4);
    saver.set('inside', 2);
    script.release();
    await vi.waitFor(() => expect(saver.state().status).toBe('error'));
    expect(saver.state().unsaved).toBe(3);
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(saver.state().status).toBe('saved'));
    expect(script.calls.map((call) => Object.keys(call.answers))).toEqual([['gate'], ['gate', 'mood', 'inside']]);
  });

  it('keeps a failed write’s own order, and a newer answer to one of its keys where that was given', async () => {
    const script = scriptedSend([{ ok: false, error: 'down' }]);
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    saver.set('a', 1, { defer: true });
    saver.set('b', 2, { defer: true });
    script.holdNext();
    const first = saver.flush();
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    saver.set('c', 3, { defer: true });
    saver.set('a', 9, { defer: true });
    script.release();
    expect(await first).toBe(false);
    expect(await saver.flush()).toBe(true);
    expect(script.calls.map((call) => Object.entries(call.answers))).toEqual([
      [
        ['a', 1],
        ['b', 2],
      ],
      [
        ['b', 2],
        ['c', 3],
        ['a', 9],
      ],
    ]);
  });

  it('saves the rest of a write at once when the server refuses one answer of it, and sets that one aside', async () => {
    const script = scriptedSend([
      { ok: true },
      { ok: false, error: BRAND_PROBLEM_MESSAGES.invalid_answer, problems: { b: 'That answer is too long.' } },
    ]);
    const saved: Record<string, unknown>[] = [];
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send, onSaved: (batch) => saved.push(batch) });
    script.holdNext();
    saver.set('z', 0);
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    saver.set('a', 1);
    saver.set('b', 'x'.repeat(50));
    saver.set('c', 3);
    script.release();
    await vi.waitFor(() => expect(script.calls).toHaveLength(3));
    await vi.waitFor(() => expect(saver.state().unsaved).toBe(0));
    expect(script.calls.map((call) => call.answers)).toEqual([
      { z: 0 },
      { a: 1, b: 'x'.repeat(50), c: 3 },
      { a: 1, c: 3 },
    ]);
    // Never sent again as it is, never counted as saved, and shown until it changes.
    expect(saved).toEqual([{ z: 0 }, { a: 1, c: 3 }]);
    expect(saver.state()).toMatchObject({
      status: 'error',
      error: BRAND_PROBLEM_MESSAGES.invalid_answer,
      problems: { b: 'That answer is too long.' },
    });
    expect(await saver.flush()).toBe(false);
    saver.set('b', 'Short');
    expect(await saver.flush()).toBe(true);
    expect(saver.state()).toMatchObject({ status: 'saved', error: null, problems: {} });
  });

  it('sends an answer refused for coming too early again after the rest, and never drops it (#617)', async () => {
    const tooEarly = { ok: false as const, error: 'Not saved.', problems: { mood: 'Open this section first.' } };
    // The server holds no opt-in yet: the mood is refused; the opt-in, given after it here, then goes first.
    const script = scriptedSend([tooEarly]);
    const saver = createAnswerSaver({
      sessionId: SESSION,
      send: script.send,
      retryable: (_key, message) => message === 'Open this section first.',
    });
    script.holdNext();
    saver.set('mood', 4);
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    saver.set('gate', 'open');
    script.release();
    await vi.waitFor(() => expect(saver.state().status).toBe('saved'));
    expect(script.calls.map((call) => Object.keys(call.answers))).toEqual([['mood'], ['gate', 'mood']]);
    expect(saver.state().problems).toEqual({});
  });

  it('sets an answer aside with its message once it is still too early after its retries', async () => {
    const tooEarly = { ok: false as const, error: 'Not saved.', problems: { inside: 'Open this section first.' } };
    const script = scriptedSend([tooEarly, tooEarly, tooEarly, tooEarly]);
    const saver = createAnswerSaver({
      sessionId: SESSION,
      send: script.send,
      retryable: (_key, message) => message === 'Open this section first.',
    });
    saver.set('inside', 2);
    await vi.waitFor(() => expect(saver.state().problems).toEqual({ inside: 'Open this section first.' }));
    expect(script.calls).toHaveLength(MAX_EARLY_RETRIES + 1);
    expect(saver.state()).toMatchObject({ status: 'error', error: 'Not saved.', unsaved: 0 });
    expect(await saver.flush()).toBe(false);
    expect(script.calls).toHaveLength(MAX_EARLY_RETRIES + 1);
  });

  it('tells which writes were saved, a keepalive one included', async () => {
    const script = scriptedSend();
    const saved: Record<string, unknown>[] = [];
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send, onSaved: (batch) => saved.push(batch) });
    saver.set('a01', 4);
    await vi.waitFor(() => expect(saver.state().status).toBe('saved'));
    saver.set('role', 'Typed', { defer: true });
    saver.leave();
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    expect(saved).toEqual([{ a01: 4 }, { role: 'Typed' }]);
  });

  it('on leaving, keeps what a failed keepalive couldn’t save', async () => {
    const script = scriptedSend([{ ok: false, error: 'offline' }]);
    const saver = createAnswerSaver({ sessionId: SESSION, send: script.send });
    saver.set('role', 'Typed', { defer: true });
    saver.leave();
    await vi.waitFor(() => expect(script.calls).toHaveLength(1));
    expect(saver.state().unsaved).toBe(1);
    expect(await saver.flush()).toBe(true);
  });
});

describe('sendAnswers', () => {
  const respond = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(typeof body === 'string' ? body : JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json', ...headers },
        }),
      ),
    );

  it('posts the write to the site’s route with the page’s cookies', async () => {
    const fetcher = respond(200, { ok: true, saved: 1 });
    expect(await sendAnswers(SESSION, { a01: 4 }, { keepalive: true }, fetcher)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith('/api/brand/answers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: SESSION, answers: { a01: 4 } }),
      credentials: 'same-origin',
      keepalive: true,
    });
  });

  it('gives the server’s message and the answers it refused', async () => {
    const fetcher = respond(422, { ok: false, error: 'Doesn’t fit.', problems: { a01: 'Off the scale.' } });
    expect(await sendAnswers(SESSION, { a01: 9 }, { keepalive: false }, fetcher)).toEqual({
      ok: false,
      error: 'Doesn’t fit.',
      problems: { a01: 'Off the scale.' },
    });
  });

  it('gives the wait the server asked for after too many writes, at most a minute', async () => {
    const fetcher = respond(429, { ok: false, error: 'Slow down.' }, { 'Retry-After': '3' });
    expect(await sendAnswers(SESSION, { a01: 4 }, { keepalive: false }, fetcher)).toEqual({
      ok: false,
      error: 'Slow down.',
      retryAfterMs: 3_000,
    });
    const long = respond(429, { ok: false, error: 'Slow down.' }, { 'Retry-After': '600' });
    expect(await sendAnswers(SESSION, { a01: 4 }, { keepalive: false }, long)).toMatchObject({ retryAfterMs: 60_000 });
  });

  it('reads a page it doesn’t understand, or no network, as a failed save', async () => {
    const html = respond(502, '<html>Bad gateway</html>');
    expect(await sendAnswers(SESSION, { a01: 4 }, { keepalive: false }, html)).toEqual({
      ok: false,
      error: BRAND_PROBLEM_MESSAGES.failed,
    });
    const odd = respond(400, { error: 7, problems: ['x'] });
    expect(await sendAnswers(SESSION, { a01: 4 }, { keepalive: false }, odd)).toEqual({
      ok: false,
      error: BRAND_PROBLEM_MESSAGES.failed,
    });
    const offline = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await sendAnswers(SESSION, { a01: 4 }, { keepalive: false }, offline)).toEqual({
      ok: false,
      error: BRAND_PROBLEM_MESSAGES.failed,
    });
  });

  it('uses the browser’s fetch by default', async () => {
    const fetcher = respond(200, { ok: true });
    vi.stubGlobal('fetch', fetcher);
    try {
      expect(await sendAnswers(SESSION, { a01: 4 }, { keepalive: false })).toEqual({ ok: true });
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
