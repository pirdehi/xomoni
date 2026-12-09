import fixture from '@test/fixtures/brand-rater-form.json';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RateLimiter } from '../application/ports';
import type { RaterLinkStore } from '../application/raters';
import { checkRaterForm } from '../domain/rater-form';
import { RATER_PROBLEM_MESSAGES, type RaterLinkView, RaterError } from '../domain/raters';
import {
  MAX_RATER_BODY_BYTES,
  RATER_POSTS_PER_LINK,
  RATER_POSTS_PER_MINUTE,
  type RaterRouteDeps,
  handleRaterPost,
} from './rater-route';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({
  requireViewer: vi.fn(),
  currentViewer: vi.fn(),
  viewerIsSuperadmin: vi.fn(),
}));

const SITE = 'https://xomoni.test';
const TOKEN = 'T'.repeat(43);
const checked = checkRaterForm(fixture);
if (!checked.ok) throw new Error('fixture');
const OPEN: RaterLinkView = { state: 'open', name: 'Ada', expiresAt: '2026-12-15T09:00:00Z', form: checked.form };
const GOOD = {
  circle: 'market',
  years: 'long',
  closeness: 5,
  words: ['amber', 'ember'],
  marks: { glow: 7, hum: 1 },
  moment: 'Synthetic.',
};

/** A post to the route from the site's own page (or `origin`), with `body` as JSON unless it is a string. */
function post(
  body: unknown,
  { origin = SITE, headers = {} }: { origin?: string | null; headers?: Record<string, string> } = {},
) {
  return new Request(`${SITE}/api/rate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const allowAll: RateLimiter = () => ({ ok: true });

function routeDeps(over: Partial<RaterRouteDeps> = {}, links: Partial<RaterLinkStore> = {}) {
  const store = {
    open: vi.fn<RaterLinkStore['open']>(() => Promise.resolve(OPEN)),
    submit: vi.fn<RaterLinkStore['submit']>(() => Promise.resolve()),
    withdraw: vi.fn<RaterLinkStore['withdraw']>(() => Promise.resolve(true)),
    ...links,
  };
  const deps: RaterRouteDeps = {
    open: () => Promise.resolve(true),
    links: () => Promise.resolve(store),
    byAddress: allowAll,
    byLink: allowAll,
    ...over,
  };
  return { deps, store };
}

const submit = (answers: unknown = GOOD, adult: unknown = true) => ({ action: 'submit', token: TOKEN, answers, adult });

async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

describe('POST /api/rate (#619)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('takes a rater’s answers, uncached', async () => {
    const { deps, store } = routeDeps();
    const response = await handleRaterPost(post(submit()), deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: true });
    expect(store.submit).toHaveBeenCalledWith(TOKEN, GOOD, true);
  });

  it('takes a withdrawal, and says when the token names no link', async () => {
    const { deps, store } = routeDeps();
    expect((await handleRaterPost(post({ action: 'withdraw', token: TOKEN }), deps)).status).toBe(200);
    expect(store.withdraw).toHaveBeenCalledWith(TOKEN);
    const none = routeDeps({}, { withdraw: () => Promise.resolve(false) });
    const response = await handleRaterPost(post({ action: 'withdraw', token: TOKEN }), none.deps);
    expect(response.status).toBe(404);
    expect(await json(response)).toEqual({ ok: false, problem: 'no_link', error: RATER_PROBLEM_MESSAGES.no_link });
  });

  it('is a 404 while rater links are off, before anything is read', async () => {
    const { deps, store } = routeDeps({ open: () => Promise.resolve(false) });
    const response = await handleRaterPost(post(submit()), deps);
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(store.open).not.toHaveBeenCalled();
  });

  it('refuses another site’s request', async () => {
    const { deps, store } = routeDeps();
    expect((await handleRaterPost(post(submit(), { origin: 'https://evil.test' }), deps)).status).toBe(403);
    expect((await handleRaterPost(post(submit(), { origin: null }), deps)).status).toBe(403);
    expect(store.open).not.toHaveBeenCalled();
  });

  it('refuses a body too large, by its declared length or its real one', async () => {
    const { deps } = routeDeps();
    const declared = post(submit(), { headers: { 'content-length': String(MAX_RATER_BODY_BYTES + 1) } });
    expect((await handleRaterPost(declared, deps)).status).toBe(413);
    const real = post(submit({ moment: 'x'.repeat(MAX_RATER_BODY_BYTES) }));
    const response = await handleRaterPost(real, deps);
    expect(response.status).toBe(413);
    expect(await json(response)).toMatchObject({ problem: 'too_large' });
  });

  it('limits each address, then each link, with Retry-After', async () => {
    const byAddress = vi.fn<RateLimiter>(() => ({ ok: false, retryAfterMs: 1500 }));
    const one = routeDeps({ byAddress });
    const response = await handleRaterPost(post(submit(), { headers: { 'x-real-ip': '203.0.113.9' } }), one.deps);
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('2');
    expect(byAddress).toHaveBeenCalledWith('203.0.113.9');
    const byLink = vi.fn<RateLimiter>(() => ({ ok: false, retryAfterMs: 60_000 }));
    const two = routeDeps({ byLink });
    const limited = await handleRaterPost(post(submit()), two.deps);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('60');
    expect(byLink).toHaveBeenCalledWith(TOKEN);
    expect(two.store.open).not.toHaveBeenCalled();
    expect(RATER_POSTS_PER_MINUTE).toBe(20);
    expect(RATER_POSTS_PER_LINK).toBe(10);
  });

  it('refuses a body that isn’t JSON or isn’t a request it knows', async () => {
    const { deps } = routeDeps();
    for (const body of [
      '{not json',
      'null',
      JSON.stringify({ action: 'delete', token: TOKEN }),
      JSON.stringify({ action: 'submit' }),
    ]) {
      const response = await handleRaterPost(post(body), deps);
      expect(response.status, body).toBe(400);
    }
  });

  it('says a token that names no link, a link answered or closed', async () => {
    expect((await handleRaterPost(post({ ...submit(), token: 'short' }), routeDeps().deps)).status).toBe(404);
    const answered = routeDeps({}, { open: () => Promise.resolve({ state: 'answered', name: 'Ada' }) });
    expect((await handleRaterPost(post(submit()), answered.deps)).status).toBe(409);
    const closed = routeDeps({}, { open: () => Promise.resolve({ state: 'closed', name: 'Ada' }) });
    const response = await handleRaterPost(post(submit()), closed.deps);
    expect(response.status).toBe(410);
    expect(await json(response)).toMatchObject({ problem: 'closed', error: RATER_PROBLEM_MESSAGES.closed });
  });

  it('refuses without the 18+ confirmation, and answers that don’t fit, by question', async () => {
    const { deps, store } = routeDeps();
    expect((await handleRaterPost(post(submit(GOOD, false)), deps)).status).toBe(422);
    const response = await handleRaterPost(post(submit({ ...GOOD, closeness: 0 })), deps);
    expect(response.status).toBe(422);
    expect(await json(response)).toEqual({
      ok: false,
      problem: 'invalid_answers',
      error: RATER_PROBLEM_MESSAGES.invalid_answers,
      answers: { closeness: 'invalid' },
    });
    expect(store.submit).not.toHaveBeenCalled();
  });

  it('refuses the person’s own link, and says a failure, logged', async () => {
    const own = routeDeps({}, { submit: () => Promise.reject(new RaterError('own_link', 'own')) });
    expect((await handleRaterPost(post(submit()), own.deps)).status).toBe(403);
    const broken = routeDeps({}, { submit: () => Promise.reject(new Error('down')) });
    expect((await handleRaterPost(post(submit()), broken.deps)).status).toBe(503);
    expect(error).toHaveBeenCalledWith('brand: a rater request failed', 'down');
  });
});
