import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADA_ID, SESSIONS, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import type { RateLimiter } from '../application/ports';
import { slidingWindowLimiter } from '../application/rate-limit';
import { ANSWER_PROBLEMS } from '../domain/answers';
import { BRAND_PROBLEM_MESSAGES, BrandError } from '../domain/problems';
import { ANSWER_WRITES_PER_MINUTE, type AnswersRouteDeps, handleSaveAnswers } from './answers-route';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

const SITE = 'https://xomoni.test';
const OTHER = '00000000-0000-4000-b000-0000000000ff';

/** A post to the route from the site's own page (or `origin`), with `body` as JSON unless it is a string. */
function post(
  body: unknown,
  { origin = SITE, headers = {} }: { origin?: string | null; headers?: Record<string, string> } = {},
) {
  return new Request(`${SITE}/api/brand/answers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const allowAll: RateLimiter = () => ({ ok: true });

function routeDeps(over: Partial<AnswersRouteDeps> = {}, store = fakeBrandStore()) {
  return { deps: { ...fakeBrandDeps({}, store), allow: allowAll, ...over }, store };
}

describe('POST /api/brand/answers (#541)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('saves a person’s answers to their own test in progress', async () => {
    const { deps, store } = routeDeps();
    const response = await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3, a05: null } }), deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: true, saved: 2 });
    expect(store.saveAnswers).toHaveBeenCalledWith(SESSIONS.open, { a04: 3, a05: null });
  });

  describe('auth', () => {
    it('refuses a visitor, or a session that still owes a code, with 401', async () => {
      const { deps, store } = routeDeps({ currentViewer: () => Promise.resolve(null) });
      const response = await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3 } }), deps);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false, error: BRAND_PROBLEM_MESSAGES.signed_out });
      expect(store.session).not.toHaveBeenCalled();
    });

    it('answers 404 while the brand book is off, before anything else', async () => {
      const { deps } = routeDeps({ active: () => Promise.resolve(false) });
      const response = await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3 } }), deps);
      expect(response.status).toBe(404);
      expect(deps.currentViewer).not.toHaveBeenCalled();
    });

    it('refuses a post from another site, or with no sign of where it came from, with 403', async () => {
      const { deps, store } = routeDeps();
      expect((await handleSaveAnswers(post({}, { origin: 'https://evil.example' }), deps)).status).toBe(403);
      expect((await handleSaveAnswers(post({}, { origin: null }), deps)).status).toBe(403);
      const sameOrigin = post(
        { sessionId: SESSIONS.open, answers: { a04: 3 } },
        {
          origin: null,
          headers: { 'Sec-Fetch-Site': 'same-origin' },
        },
      );
      expect((await handleSaveAnswers(sameOrigin, deps)).status).toBe(200);
      expect(store.saveAnswers).toHaveBeenCalledTimes(1);
    });
  });

  describe('input', () => {
    it('refuses a body that isn’t JSON, or isn’t a write, with 400', async () => {
      const { deps, store } = routeDeps();
      for (const body of ['{not json', '', { sessionId: SESSIONS.open }, { answers: { a01: 3 } }, [1, 2]]) {
        const response = await handleSaveAnswers(post(body), deps);
        expect(response.status, JSON.stringify(body)).toBe(400);
        expect(await response.json()).toEqual({ ok: false, error: BRAND_PROBLEM_MESSAGES.bad_input });
      }
      expect(store.saveAnswers).not.toHaveBeenCalled();
    });

    it('never takes a score: a write that carries one is refused', async () => {
      const { deps, store } = routeDeps();
      const response = await handleSaveAnswers(
        post({ sessionId: SESSIONS.open, answers: { a01: 3 }, scores: { fox: 100 } }),
        deps,
      );
      expect(response.status).toBe(400);
      expect(store.saveAnswers).not.toHaveBeenCalled();
    });

    it('refuses an oversized body with 413, by its declared size or by what came', async () => {
      const { deps } = routeDeps();
      const declared = post(
        { sessionId: SESSIONS.open, answers: { a01: 3 } },
        { headers: { 'Content-Length': '60000' } },
      );
      const declaredResponse = await handleSaveAnswers(declared, deps);
      expect(declaredResponse.status).toBe(413);
      expect(deps.currentViewer).not.toHaveBeenCalled();
      const large = await handleSaveAnswers(
        post({ sessionId: SESSIONS.open, answers: { story: 'x'.repeat(50_000) } }),
        deps,
      );
      expect(large.status).toBe(413);
      expect(await large.json()).toEqual({ ok: false, error: BRAND_PROBLEM_MESSAGES.too_large });
    });

    it('refuses answers that don’t fit their question with 422, naming each, and saves none', async () => {
      const { deps, store } = routeDeps();
      const response = await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a01: 9, a02: 3 } }), deps);
      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({
        ok: false,
        error: BRAND_PROBLEM_MESSAGES.invalid_answer,
        problems: { a01: ANSWER_PROBLEMS.not_on_scale },
      });
      expect(store.saveAnswers).not.toHaveBeenCalled();
    });
  });

  describe('sessions', () => {
    it('refuses another person’s session with 404, as one that doesn’t exist', async () => {
      const { deps, store } = routeDeps();
      const response = await handleSaveAnswers(post({ sessionId: OTHER, answers: { a01: 3 } }), deps);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ ok: false, error: BRAND_PROBLEM_MESSAGES.not_found });
      expect(store.saveAnswers).not.toHaveBeenCalled();
    });

    it('refuses a finished test with 409', async () => {
      const { deps } = routeDeps();
      const response = await handleSaveAnswers(post({ sessionId: SESSIONS.second, answers: { a01: 3 } }), deps);
      expect(response.status).toBe(409);
    });
  });

  describe('rate limit', () => {
    it('allows 120 writes a minute per person, then 429 with Retry-After', async () => {
      expect(ANSWER_WRITES_PER_MINUTE).toBe(120);
      let now = 0;
      const allow = slidingWindowLimiter({ limit: ANSWER_WRITES_PER_MINUTE, windowMs: 60_000, now: () => now });
      const { deps } = routeDeps({ allow });
      for (let write = 0; write < ANSWER_WRITES_PER_MINUTE; write++)
        expect((await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3 } }), deps)).status).toBe(
          200,
        );
      now = 15_000;
      const refused = await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3 } }), deps);
      expect(refused.status).toBe(429);
      expect(refused.headers.get('Retry-After')).toBe('45');
      expect(await refused.json()).toEqual({ ok: false, error: BRAND_PROBLEM_MESSAGES.rate_limited });
      now = 60_000;
      expect((await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3 } }), deps)).status).toBe(200);
    });

    it('counts each person by their own id', async () => {
      const allow = vi.fn<RateLimiter>(() => ({ ok: true }));
      const { deps } = routeDeps({ allow });
      await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3 } }), deps);
      expect(allow).toHaveBeenCalledWith(ADA_ID);
    });
  });

  it('answers 503 when the database fails, logging its words only on the server', async () => {
    const store = fakeBrandStore({ saveAnswers: () => Promise.reject(new Error('connection reset')) });
    const { deps } = routeDeps({}, store);
    const response = await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3 } }), deps);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('connection reset');
    expect(error).toHaveBeenCalledWith('brand: saving answers failed', 'connection reset');
  });

  it('answers 409 when the test was finished in another tab meanwhile', async () => {
    const store = fakeBrandStore({ saveAnswers: () => Promise.reject(new BrandError('finished', 'rls')) });
    const { deps } = routeDeps({}, store);
    expect((await handleSaveAnswers(post({ sessionId: SESSIONS.open, answers: { a04: 3 } }), deps)).status).toBe(409);
  });

  it('reads an unreadable body as no write', async () => {
    const { deps } = routeDeps();
    const request = post('{}');
    vi.spyOn(request, 'text').mockRejectedValue(new Error('aborted'));
    expect((await handleSaveAnswers(request, deps)).status).toBe(400);
  });
});
