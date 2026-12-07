import { describe, expect, it, vi } from 'vitest';
import { ANSWERS_V2_API_PATH } from '../domain/answer-write-v2';
import { createAnswerSaver } from './answer-saver';
import { sendAnswersV2 } from './answer-saver-v2';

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
