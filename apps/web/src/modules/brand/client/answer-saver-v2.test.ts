import { describe, expect, it, vi } from 'vitest';
import { ANSWERS_V2_API_PATH } from '../domain/answer-write-v2';
import { ANSWER_V2_PROBLEMS } from '../domain/answers-v2';
import { createAnswerSaver } from './answer-saver';
import { sendAnswersV2, tooEarlyV2 } from './answer-saver-v2';

const ID = '00000000-0000-4000-c000-000000000617';

describe('sendAnswersV2 (#617)', () => {
  it('posts the test’s key with the take’s id and its answers to the five tests’ route', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ ok: true })));
    const outcome = await sendAnswersV2('values-why', fetcher)(ID, { fc1: { most: 'a' } }, { keepalive: true });
    expect(outcome).toEqual({ ok: true });
    const [path, init] = fetcher.mock.calls[0] ?? [];
    expect(path).toBe(ANSWERS_V2_API_PATH);
    expect(init?.keepalive).toBe(true);
    expect(JSON.parse(init?.body as string)).toEqual({
      test: 'values-why',
      sessionId: ID,
      answers: { fc1: { most: 'a' } },
    });
  });

  it('reads a refusal’s message and its answers', async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ ok: false, error: 'No.', problems: { v01: 'Off.' } }, { status: 422 })),
    );
    expect(await sendAnswersV2('values-why', fetcher)(ID, { v01: 9 }, { keepalive: false })).toEqual({
      ok: false,
      error: 'No.',
      problems: { v01: 'Off.' },
    });
  });

  it('reads only “open this section first” as an answer that came too early', () => {
    expect(tooEarlyV2('mood-before', ANSWER_V2_PROBLEMS.gate_closed)).toBe(true);
    expect(tooEarlyV2('gate', ANSWER_V2_PROBLEMS.gate_unconfirmed)).toBe(false);
    expect(tooEarlyV2('v01', ANSWER_V2_PROBLEMS.not_on_scale)).toBe(false);
  });

  it('a gated section’s opt-in refused for too many writes still reaches the server before what is inside', async () => {
    // The walk-through's loss (2026-12-08): the opt-in's write met a 429 while the mood and a question were answered;
    // they must not go first, and nothing may be dropped.
    const sent: string[][] = [];
    let release: () => void = () => undefined;
    const send = vi.fn(async (_id: string, answers: Readonly<Record<string, unknown>>) => {
      sent.push(Object.keys(answers));
      if (sent.length === 1) {
        await new Promise<void>((resolve) => (release = resolve));
        return { ok: false as const, error: 'Slow down.', retryAfterMs: 1 };
      }
      // The server's rule: nothing inside before the opt-in is saved.
      const keys = Object.keys(answers);
      if (keys.indexOf('mood-before') < keys.indexOf('shadow'))
        return { ok: false as const, error: 'No.', problems: { 'mood-before': ANSWER_V2_PROBLEMS.gate_closed } };
      return { ok: true as const };
    });
    const saver = createAnswerSaver<unknown>({ sessionId: ID, send, retryable: tooEarlyV2 });
    saver.set('shadow', { optIn: true });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    saver.set('mood-before', 4);
    saver.set('inner-q1', 3);
    release();
    await vi.waitFor(() => expect(saver.state().status).toBe('saved'));
    expect(sent).toEqual([['shadow'], ['shadow', 'mood-before', 'inner-q1']]);
    expect(saver.state()).toMatchObject({ unsaved: 0, problems: {} });
  });

  it('sends a v2 saver’s answers in the order last given', async () => {
    const send = vi.fn((_id: string, _answers: Readonly<Record<string, unknown>>) =>
      Promise.resolve({ ok: true as const }),
    );
    const saver = createAnswerSaver<unknown>({ sessionId: ID, send, delayMs: 10_000 });
    saver.set('value-cards', { order: ['a'] }, { defer: true });
    saver.set('a', 'very', { defer: true });
    saver.set('value-cards', { order: ['a'] }, { defer: true });
    await saver.flush();
    const [, sent] = send.mock.calls[0] ?? [];
    expect(Object.keys(sent ?? {})).toEqual(['a', 'value-cards']);
  });
});
