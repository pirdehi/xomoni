import fixture from '@test/fixtures/brand-rater-form.json';
import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADA_ID, PROFILE, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import type { RaterLinkStore, RaterStore } from '../application/raters';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { checkRaterForm } from '../domain/rater-form';
import { RATER_PROBLEM_MESSAGES, type RaterLinkView, type RaterOverview, RaterError } from '../domain/raters';
import {
  RATER_PAGE_OPENS_PER_MINUTE,
  type RaterDeps,
  type RaterPageDeps,
  clientAddress,
  closeRaterRoundWork,
  makeRaterLinksWork,
  raterLinkPageData,
  ratersPageData,
  revokeRaterLinkWork,
} from './raters';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({
  requireViewer: vi.fn(),
  currentViewer: vi.fn(),
  viewerIsSuperadmin: vi.fn(),
}));

const TOKEN = 'T'.repeat(43);
const LINK_ID = '00000000-0000-4000-a000-000000000001';
const OVERVIEW: RaterOverview = {
  formReady: true,
  round: { status: 'open', openedAt: '2026-12-01T09:00:00Z', closedAt: null },
  counts: { waiting: 1, answered: 0, expired: 0, closed: 0 },
  released: false,
  links: [],
};
const checked = checkRaterForm(fixture);
if (!checked.ok) throw new Error('fixture');
const OPEN: RaterLinkView = { state: 'open', name: 'Ada', expiresAt: '2026-12-15T09:00:00Z', form: checked.form };
const MADE = [{ id: LINK_ID, token: TOKEN, label: null, expiresAt: '2026-12-15T09:00:00Z' }];

function raterStore(over: Partial<RaterStore> = {}) {
  return {
    overview: vi.fn<RaterStore['overview']>(() => Promise.resolve(OVERVIEW)),
    invite: vi.fn<RaterStore['invite']>(() => Promise.resolve(MADE)),
    revoke: vi.fn<RaterStore['revoke']>(() => Promise.resolve()),
    closeRound: vi.fn<RaterStore['closeRound']>(() =>
      Promise.resolve({ closedAt: '2026-12-12T09:00:00Z', answered: 2, released: false }),
    ),
    ...over,
  };
}

function deps(store = raterStore(), brand = fakeBrandDeps()): RaterDeps & { store: ReturnType<typeof raterStore> } {
  return { brand, raters: () => Promise.resolve(store), allow: () => ({ ok: true }), store };
}

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe('the person’s raters page (#619)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('gives the overview and when it was read, after the access check', async () => {
    const given = deps();
    const before = Date.now();
    const page = await ratersPageData(given);
    expect(page).toMatchObject({ ok: true, data: { overview: OVERVIEW } });
    if (!page.ok) throw new Error('loaded');
    expect(page.data.now).toBeGreaterThanOrEqual(before);
    expect(given.brand.requireViewer).toHaveBeenCalledWith('/brand/raters');
  });

  it('sends a person to the start page before consent', async () => {
    for (const profile of [null, { ...PROFILE, consentAt: null, consentVersion: null }]) {
      const given = deps(raterStore(), fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.resolve(profile) })));
      expect(await redirectOf(ratersPageData(given))).toBe('/brand/start');
      expect(given.store.overview).not.toHaveBeenCalled();
    }
  });

  it('is the 404 while off, and says when it couldn’t read', async () => {
    const off = deps(raterStore(), fakeBrandDeps({ active: () => Promise.resolve(false) }));
    expect(await redirectOf(ratersPageData(off))).toBe('not-found');
    const noProfile = deps(
      raterStore(),
      fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.reject(new Error('db')) })),
    );
    expect(await ratersPageData(noProfile)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    const broken = deps(raterStore({ overview: () => Promise.reject(new Error('down')) }));
    expect(await ratersPageData(broken)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    expect(error).toHaveBeenCalledWith('brand: raters could not load', 'failed', 'down');
  });
});

describe('making and revoking links (#619)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('makes links from the form, as the signed-in person', async () => {
    const given = deps();
    const allow = vi.fn(() => ({ ok: true }) as const);
    expect(await makeRaterLinksWork(form({ count: '1', shownName: 'Ada' }), { ...given, allow })).toEqual({
      made: MADE,
    });
    expect(allow).toHaveBeenCalledWith(ADA_ID);
    expect(given.store.invite).toHaveBeenCalledWith(1, 'Ada', [null]);
  });

  it('hands back each wrong field, the database’s refusal, or a failure logged', async () => {
    expect(await makeRaterLinksWork('not a form', deps())).toMatchObject({
      fields: { count: expect.any(String) as unknown },
    });
    const limited = deps(raterStore({ invite: () => Promise.reject(new RaterError('rate_limited', 'day')) }));
    expect(await makeRaterLinksWork(form({ count: '1', shownName: 'Ada' }), limited)).toEqual({
      error: RATER_PROBLEM_MESSAGES.rate_limited,
    });
    expect(error).not.toHaveBeenCalled();
    const broken = deps(raterStore({ invite: () => Promise.reject(new Error('down')) }));
    expect(await makeRaterLinksWork(form({ count: '1', shownName: 'Ada' }), broken)).toEqual({
      error: RATER_PROBLEM_MESSAGES.failed,
    });
    expect(error).toHaveBeenCalledWith('brand: make rater links failed', 'down');
  });

  it('sends a person without consent to the start page', async () => {
    const given = deps(raterStore({ invite: () => Promise.reject(new RaterError('consent_required', 'consent')) }));
    expect(await redirectOf(makeRaterLinksWork(form({ count: '1', shownName: 'Ada' }), given))).toBe('/brand/start');
  });

  it('needs a session', async () => {
    const signedOut = deps(
      raterStore(),
      fakeBrandDeps({ requireViewer: () => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Fraters')) }),
    );
    expect(await redirectOf(makeRaterLinksWork(form({}), signedOut))).toBe('/login?next=%2Fbrand%2Fraters');
    expect(await redirectOf(revokeRaterLinkWork(LINK_ID, signedOut))).toBe('/login?next=%2Fbrand%2Fraters');
    expect(await redirectOf(closeRaterRoundWork(signedOut))).toBe('/login?next=%2Fbrand%2Fraters');
    expect(signedOut.store.invite).not.toHaveBeenCalled();
    expect(signedOut.store.revoke).not.toHaveBeenCalled();
    expect(signedOut.store.closeRound).not.toHaveBeenCalled();
  });

  it('revokes a link, or says why not', async () => {
    const given = deps();
    expect(await revokeRaterLinkWork(LINK_ID, given)).toEqual({ revoked: true });
    expect(given.store.revoke).toHaveBeenCalledWith(LINK_ID);
    expect(await revokeRaterLinkWork('nope', given)).toEqual({ error: RATER_PROBLEM_MESSAGES.not_found });
    const answered = deps(raterStore({ revoke: () => Promise.reject(new RaterError('answered', 'answered')) }));
    expect(await revokeRaterLinkWork(LINK_ID, answered)).toEqual({ error: RATER_PROBLEM_MESSAGES.answered });
  });

  it('closes the signed-in person’s round, within their limit (#637)', async () => {
    const given = deps();
    const allow = vi.fn(() => ({ ok: true }) as const);
    expect(await closeRaterRoundWork({ ...given, allow })).toEqual({
      closed: { closedAt: '2026-12-12T09:00:00Z', answered: 2, released: false },
    });
    expect(allow).toHaveBeenCalledWith(ADA_ID);
    expect(given.store.closeRound).toHaveBeenCalledOnce();
  });

  it('says why a round wasn’t closed: none open, the limit, or a failure logged (#637)', async () => {
    const none = deps(raterStore({ closeRound: () => Promise.reject(new RaterError('no_round', 'none')) }));
    expect(await closeRaterRoundWork(none)).toEqual({ error: RATER_PROBLEM_MESSAGES.no_round });
    const limited = deps();
    expect(await closeRaterRoundWork({ ...limited, allow: () => ({ ok: false, retryAfterMs: 1000 }) })).toEqual({
      error: RATER_PROBLEM_MESSAGES.rate_limited,
    });
    expect(limited.store.closeRound).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    const broken = deps(raterStore({ closeRound: () => Promise.reject(new Error('down')) }));
    expect(await closeRaterRoundWork(broken)).toEqual({ error: RATER_PROBLEM_MESSAGES.failed });
    expect(error).toHaveBeenCalledWith('brand: close rater round failed', 'down');
  });
});

describe('clientAddress (#619)', () => {
  const from = (headers: Record<string, string>) => (name: string) => headers[name] ?? null;
  it('takes Vercel’s x-real-ip, else the first x-forwarded-for, else unknown', () => {
    expect(clientAddress(from({ 'x-real-ip': ' 203.0.113.7 ', 'x-forwarded-for': '198.51.100.1' }))).toBe(
      '203.0.113.7',
    );
    expect(clientAddress(from({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }))).toBe('198.51.100.1');
    expect(clientAddress(from({ 'x-forwarded-for': ' , 10.0.0.1' }))).toBe('unknown');
    expect(clientAddress(from({}))).toBe('unknown');
  });
});

describe('the rater’s page (#619)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  function pageDeps(over: Partial<RaterPageDeps> = {}, links: Partial<RaterLinkStore> = {}) {
    const store: RaterLinkStore = {
      open: vi.fn(() => Promise.resolve(OPEN)),
      submit: vi.fn(() => Promise.resolve()),
      withdraw: vi.fn(() => Promise.resolve(true)),
      ...links,
    };
    return {
      open: () => Promise.resolve(true),
      links: () => Promise.resolve(store),
      address: () => Promise.resolve('203.0.113.7'),
      allow: vi.fn(() => ({ ok: true }) as const),
      store,
      ...over,
    };
  }

  it('opens the link by its token, counted against the address', async () => {
    const given = pageDeps();
    expect(await raterLinkPageData(TOKEN, given)).toEqual({ ok: true, link: OPEN });
    expect(given.allow).toHaveBeenCalledWith('203.0.113.7');
    expect(given.store.open).toHaveBeenCalledWith(TOKEN);
  });

  it('is the site’s 404 while rater links are off, and for a token that names no link', async () => {
    const off = pageDeps({ open: () => Promise.resolve(false) });
    expect(await redirectOf(raterLinkPageData(TOKEN, off))).toBe('not-found');
    expect(off.allow).not.toHaveBeenCalled();
    expect(await redirectOf(raterLinkPageData('short', pageDeps()))).toBe('not-found');
    expect(await redirectOf(raterLinkPageData(TOKEN, pageDeps({}, { open: () => Promise.resolve(null) })))).toBe(
      'not-found',
    );
  });

  it('tells an address that opened too many to wait, without asking the database', async () => {
    const busy = pageDeps({ allow: vi.fn(() => ({ ok: false, retryAfterMs: 1000 }) as const) });
    expect(await raterLinkPageData(TOKEN, busy)).toEqual({
      ok: false,
      problem: 'too_many_requests',
      message: RATER_PROBLEM_MESSAGES.too_many_requests,
    });
    expect(busy.store.open).not.toHaveBeenCalled();
    expect(RATER_PAGE_OPENS_PER_MINUTE).toBe(30);
  });

  it('says a failure calmly, and logs it', async () => {
    const broken = pageDeps({}, { open: () => Promise.reject(new Error('down')) });
    expect(await raterLinkPageData(TOKEN, broken)).toEqual({
      ok: false,
      problem: 'failed',
      message: RATER_PROBLEM_MESSAGES.failed,
    });
    expect(error).toHaveBeenCalledWith('brand: open rater link failed', 'down');
  });
});
