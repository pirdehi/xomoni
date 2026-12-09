import { describe, expect, it, vi } from 'vitest';
import { RATER_PROBLEM_MESSAGES } from '../domain/raters';
import { sendRaterAnswers, withdrawRaterAnswers } from './rater-client';

const TOKEN = 'T'.repeat(43);

/** A fetch that answers `body` with `status`, recording what it was asked. */
const answering = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })),
  );

describe('the rater page’s requests (#619)', () => {
  it('posts the answers, the token and the confirmation to /api/rate, as JSON', async () => {
    const send = answering(200, { ok: true });
    expect(await sendRaterAnswers(TOKEN, { circle: 'desk' }, true, send)).toEqual({ ok: true });
    const [path, init] = send.mock.calls[0] ?? [];
    expect(path).toBe('/api/rate');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', cache: 'no-store' });
    expect(JSON.parse(init?.body as string)).toEqual({
      action: 'submit',
      token: TOKEN,
      answers: { circle: 'desk' },
      adult: true,
    });
  });

  it('posts a withdrawal with the token only', async () => {
    const send = answering(200, { ok: true });
    expect(await withdrawRaterAnswers(TOKEN, send)).toEqual({ ok: true });
    expect(JSON.parse(send.mock.calls[0]?.[1]?.body as string)).toEqual({ action: 'withdraw', token: TOKEN });
  });

  it('tells each refusal apart, with the answers’ problems', async () => {
    const send = answering(422, { ok: false, problem: 'invalid_answers', answers: { closeness: 'invalid' } });
    expect(await sendRaterAnswers(TOKEN, {}, true, send)).toEqual({
      ok: false,
      problem: 'invalid_answers',
      message: RATER_PROBLEM_MESSAGES.invalid_answers,
      answers: { closeness: 'invalid' },
    });
    expect(await withdrawRaterAnswers(TOKEN, answering(404, { ok: false, problem: 'no_link' }))).toEqual({
      ok: false,
      problem: 'no_link',
      message: RATER_PROBLEM_MESSAGES.no_link,
    });
  });

  it('says failed for an unknown problem, a body that isn’t JSON, or no answer at all', async () => {
    const failed = { ok: false, problem: 'failed', message: RATER_PROBLEM_MESSAGES.failed };
    expect(await sendRaterAnswers(TOKEN, {}, true, answering(500, { ok: false, problem: 'mystery' }))).toEqual(failed);
    expect(await sendRaterAnswers(TOKEN, {}, true, answering(502, 'Bad gateway'))).toEqual(failed);
    expect(await sendRaterAnswers(TOKEN, {}, true, answering(200, { ok: false }))).toEqual(failed);
    const offline = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('offline')));
    expect(await withdrawRaterAnswers(TOKEN, offline)).toEqual(failed);
  });
});
