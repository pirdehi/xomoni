import { afterEach, describe, expect, it, vi } from 'vitest';
import { V2_KEY, V2_TAKE_ID, fakeTestsV2Deps, fakeTestsV2Store, v2Take } from '@test/fakes/brand-v2';
import type { RateLimiter } from '../application/ports';
import { TESTS_V2_PROBLEM_MESSAGES, TestsV2Error } from '../application/tests-v2';
import { ANSWER_V2_PROBLEMS } from '../domain/answers-v2';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { type AnswersV2RouteDeps, handleSaveAnswersV2 } from './answers-v2-route';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

const SITE = 'https://xomoni.test';
const OTHER = '00000000-0000-4000-c000-0000000000ff';

function post(body: unknown, { origin = SITE }: { origin?: string | null } = {}) {
  return new Request(`${SITE}/api/brand/v2/answers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const allowAll: RateLimiter = () => ({ ok: true });
const write = (answers: Record<string, unknown>, sessionId = V2_TAKE_ID) => ({ test: V2_KEY, sessionId, answers });

function routeDeps(over: Partial<AnswersV2RouteDeps> = {}, store = fakeTestsV2Store({}, v2Take())) {
  return { deps: { ...fakeTestsV2Deps(store), allow: allowAll, ...over }, store };
}

describe('POST /api/brand/v2/answers (#617)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('saves a person’s answers to their own take in progress', async () => {
    const { deps, store } = routeDeps();
    const response = await handleSaveAnswersV2(post(write({ v01: 4, 'w-now': ['bold'] })), deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: true, saved: 2 });
    expect(store.saveAnswers).toHaveBeenCalledWith(V2_TAKE_ID, { v01: 4, 'w-now': ['bold'] });
  });

  it('answers the site’s 404 while the five tests or the brand book are off', async () => {
    for (const over of [{ on: () => false }, { active: () => Promise.resolve(false) }]) {
      const { deps, store } = routeDeps(over);
      expect((await handleSaveAnswersV2(post(write({ v01: 4 })), deps)).status).toBe(404);
      expect(store.saveAnswers).not.toHaveBeenCalled();
    }
  });

  it('refuses another site with 403, a visitor with 401, and a large body with 413', async () => {
    const { deps } = routeDeps();
    expect((await handleSaveAnswersV2(post(write({ v01: 4 }), { origin: 'https://evil.test' }), deps)).status).toBe(
      403,
    );
    const visitor = routeDeps({ currentViewer: () => Promise.resolve(null) });
    expect((await handleSaveAnswersV2(post(write({ v01: 4 })), visitor.deps)).status).toBe(401);
    const big = await handleSaveAnswersV2(post(write({ 'why-1': { text: 'x'.repeat(50_000) } })), deps);
    expect(big.status).toBe(413);
  });

  it('refuses past the limit with 429 and Retry-After', async () => {
    const { deps } = routeDeps({ allow: () => ({ ok: false, retryAfterMs: 1500 }) });
    const response = await handleSaveAnswersV2(post(write({ v01: 4 })), deps);
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('2');
  });

  it('refuses a body that isn’t a write, or carries a score, with 400', async () => {
    const { deps } = routeDeps();
    expect((await handleSaveAnswersV2(post('not json'), deps)).status).toBe(400);
    expect((await handleSaveAnswersV2(post({ ...write({ v01: 4 }), scores: { care: 1 } }), deps)).status).toBe(400);
  });

  it('refuses another person’s take with 404, a finished one with 409', async () => {
    const { deps } = routeDeps();
    expect((await handleSaveAnswersV2(post(write({ v01: 4 }, OTHER)), deps)).status).toBe(404);
    const done = routeDeps({}, fakeTestsV2Store({}, v2Take({ status: 'completed' })));
    expect((await handleSaveAnswersV2(post(write({ v01: 4 })), done.deps)).status).toBe(409);
  });

  it('refuses an answer that doesn’t fit with 422, naming it', async () => {
    const { deps, store } = routeDeps();
    const response = await handleSaveAnswersV2(post(write({ v01: 9 })), deps);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      ok: false,
      error: BRAND_PROBLEM_MESSAGES.invalid_answer,
      problems: { v01: ANSWER_V2_PROBLEMS.not_on_scale },
    });
    expect(store.saveAnswers).not.toHaveBeenCalled();
  });

  it('answers 503 and logs when the database fails, and 403 when the level is locked', async () => {
    const down = routeDeps({}, fakeTestsV2Store({ saveAnswers: () => Promise.reject(new Error('down')) }, v2Take()));
    expect((await handleSaveAnswersV2(post(write({ v01: 4 })), down.deps)).status).toBe(503);
    expect(error).toHaveBeenCalled();
    const locked = routeDeps(
      {},
      fakeTestsV2Store({ saveAnswers: () => Promise.reject(new TestsV2Error('advanced_locked', 'db')) }, v2Take()),
    );
    const response = await handleSaveAnswersV2(post(write({ v01: 4 })), locked.deps);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: TESTS_V2_PROBLEM_MESSAGES.advanced_locked });
  });

  it('refuses an opt-in section’s answer without its consents with 403, naming it, and saves nothing (#622)', async () => {
    const { deps, store } = routeDeps({}, fakeTestsV2Store({}, v2Take({ level: 'advanced' })));
    const response = await handleSaveAnswersV2(
      post(write({ unlived: { optIn: true, adult: true, confirmed: ['ok-optional', 'ok-not-therapy'] } })),
      deps,
    );
    expect(response.status).toBe(403);
    const body = (await response.json()) as { problems: Record<string, string> };
    expect(Object.keys(body.problems)).toEqual(['unlived']);
    expect(store.saveAnswers).not.toHaveBeenCalled();
  });
});
