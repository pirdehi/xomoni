import fixture from '@test/fixtures/brand-rater-form.json';
import { describe, expect, it, vi } from 'vitest';
import { checkRaterForm } from '../domain/rater-form';
import { type RaterLinkView, type RaterOverview, RaterError } from '../domain/raters';
import type { RateLimiter } from './ports';
import {
  type RaterLinkStore,
  type RaterStore,
  answerRaterLink,
  closeRaterRound,
  loadRaters,
  makeRaterLinks,
  openRaterLink,
  revokeRaterLink,
  withdrawRaterLink,
} from './raters';

const TOKEN = 'T'.repeat(43);
const LINK_ID = '00000000-0000-4000-a000-000000000001';
const OVERVIEW: RaterOverview = {
  formReady: true,
  round: { status: 'none', openedAt: null, closedAt: null },
  counts: { waiting: 0, answered: 0, expired: 0, closed: 0 },
  released: false,
  links: [],
};
const checked = checkRaterForm(fixture);
if (!checked.ok) throw new Error('fixture');
const FORM = checked.form;
const OPEN: RaterLinkView = { state: 'open', name: 'Ada', expiresAt: '2026-12-15T09:00:00Z', form: FORM };
const GOOD = {
  circle: 'desk',
  years: 'short',
  closeness: 2,
  words: ['birch', 'delta'],
  marks: { glow: 3, hum: 6 },
  moment: 'Synthetic.',
};

const allow: RateLimiter = () => ({ ok: true });
const deny: RateLimiter = () => ({ ok: false, retryAfterMs: 4000 });

function raterStore(over: Partial<RaterStore> = {}) {
  return {
    overview: vi.fn<RaterStore['overview']>(() => Promise.resolve(OVERVIEW)),
    invite: vi.fn<RaterStore['invite']>(() =>
      Promise.resolve([{ id: LINK_ID, token: TOKEN, label: null, expiresAt: '2026-12-15T09:00:00Z' }]),
    ),
    revoke: vi.fn<RaterStore['revoke']>(() => Promise.resolve()),
    closeRound: vi.fn<RaterStore['closeRound']>(() =>
      Promise.resolve({ closedAt: '2026-12-12T09:00:00Z', answered: 3, released: true }),
    ),
    ...over,
  };
}

function linkStore(over: Partial<RaterLinkStore> = {}) {
  return {
    open: vi.fn<RaterLinkStore['open']>(() => Promise.resolve(OPEN)),
    submit: vi.fn<RaterLinkStore['submit']>(() => Promise.resolve()),
    withdraw: vi.fn<RaterLinkStore['withdraw']>(() => Promise.resolve(true)),
    ...over,
  };
}

describe('the person’s links (#619)', () => {
  it('loads the overview, and a failure as its problem', async () => {
    expect(await loadRaters(raterStore())).toEqual({ ok: true, value: OVERVIEW });
    const broken = raterStore({ overview: () => Promise.reject(new Error('down')) });
    expect(await loadRaters(broken)).toEqual({ ok: false, problem: 'failed', detail: 'down' });
  });

  it('makes links from the form’s fields', async () => {
    const store = raterStore();
    const result = await makeRaterLinks({ store, allow }, 'u1', { count: '2', shownName: ' Ada ', 'label-1': 'Ben' });
    expect(result.ok).toBe(true);
    expect(store.invite).toHaveBeenCalledWith(2, 'Ada', [null, 'Ben']);
  });

  it('takes the person’s limit first, then the fields', async () => {
    const store = raterStore();
    const limit = vi.fn(deny);
    expect(await makeRaterLinks({ store, allow: limit }, 'u1', {})).toEqual({
      ok: false,
      problem: 'rate_limited',
      retryAfterMs: 4000,
    });
    expect(limit).toHaveBeenCalledWith('u1');
    expect(await makeRaterLinks({ store, allow }, 'u1', { count: '0', shownName: '' })).toMatchObject({
      ok: false,
      problem: 'bad_input',
      fields: { count: expect.any(String) as unknown, shownName: expect.any(String) as unknown },
    });
    expect(store.invite).not.toHaveBeenCalled();
  });

  it('says the database’s refusal as its problem, anything else as failed', async () => {
    const refused = raterStore({ invite: () => Promise.reject(new RaterError('too_many_links', 'ten')) });
    expect(await makeRaterLinks({ store: refused, allow }, 'u1', { count: 1, shownName: 'Ada' })).toEqual({
      ok: false,
      problem: 'too_many_links',
      detail: 'ten',
    });
    const thrown = raterStore({ invite: () => Promise.reject(new Error('odd')) });
    expect(await makeRaterLinks({ store: thrown, allow }, 'u1', { count: 1, shownName: 'Ada' })).toEqual({
      ok: false,
      problem: 'failed',
      detail: 'odd',
    });
  });

  it('revokes only an id that can be a link, within the limit', async () => {
    const store = raterStore();
    expect(await revokeRaterLink({ store, allow }, 'u1', LINK_ID)).toEqual({ ok: true, value: null });
    expect(store.revoke).toHaveBeenCalledWith(LINK_ID);
    const untouched = raterStore();
    for (const id of ['not-a-uuid', 42, undefined])
      expect(await revokeRaterLink({ store: untouched, allow }, 'u1', id)).toEqual({ ok: false, problem: 'not_found' });
    expect(await revokeRaterLink({ store: untouched, allow: deny }, 'u1', LINK_ID)).toMatchObject({
      problem: 'rate_limited',
    });
    expect(untouched.revoke).not.toHaveBeenCalled();
    const answered = raterStore({ revoke: () => Promise.reject(new RaterError('answered', 'no')) });
    expect(await revokeRaterLink({ store: answered, allow }, 'u1', LINK_ID)).toMatchObject({ problem: 'answered' });
  });

  it('closes the person’s round within their limit, and says what came of it (#637)', async () => {
    const store = raterStore();
    expect(await closeRaterRound({ store, allow }, 'u1')).toEqual({
      ok: true,
      value: { closedAt: '2026-12-12T09:00:00Z', answered: 3, released: true },
    });
    expect(store.closeRound).toHaveBeenCalledOnce();
  });

  it('closes nothing past the limit, and says the database’s refusal as its problem (#637)', async () => {
    const limited = raterStore();
    const limit = vi.fn(deny);
    expect(await closeRaterRound({ store: limited, allow: limit }, 'u1')).toEqual({
      ok: false,
      problem: 'rate_limited',
      retryAfterMs: 4000,
    });
    expect(limit).toHaveBeenCalledWith('u1');
    expect(limited.closeRound).not.toHaveBeenCalled();
    const none = raterStore({ closeRound: () => Promise.reject(new RaterError('no_round', 'none open')) });
    expect(await closeRaterRound({ store: none, allow }, 'u1')).toEqual({
      ok: false,
      problem: 'no_round',
      detail: 'none open',
    });
    const down = raterStore({ closeRound: () => Promise.reject(new Error('down')) });
    expect(await closeRaterRound({ store: down, allow }, 'u1')).toMatchObject({ problem: 'failed', detail: 'down' });
  });
});

describe('a rater’s link (#619)', () => {
  it('opens a link by its token, asking nothing for a token of the wrong shape', async () => {
    expect(await openRaterLink(linkStore(), TOKEN)).toEqual({ ok: true, value: OPEN });
    const store = linkStore();
    for (const token of ['short', 42, null])
      expect(await openRaterLink(store, token)).toEqual({ ok: false, problem: 'no_link' });
    expect(store.open).not.toHaveBeenCalled();
    expect(await openRaterLink(linkStore({ open: () => Promise.resolve(null) }), TOKEN)).toEqual({
      ok: false,
      problem: 'no_link',
    });
  });

  it('sends answers that fit, with the 18+ confirmation', async () => {
    const store = linkStore();
    expect(await answerRaterLink(store, { token: TOKEN, answers: GOOD, adult: true })).toEqual({
      ok: true,
      value: null,
    });
    expect(store.submit).toHaveBeenCalledWith(TOKEN, GOOD, true);
  });

  it('refuses a bad token or no confirmation before asking anything', async () => {
    const store = linkStore();
    expect(await answerRaterLink(store, { token: 'x', answers: GOOD, adult: true })).toEqual({
      ok: false,
      problem: 'no_link',
    });
    for (const adult of [false, 'true', undefined])
      expect(await answerRaterLink(store, { token: TOKEN, answers: GOOD, adult })).toEqual({
        ok: false,
        problem: 'adult_required',
      });
    expect(store.open).not.toHaveBeenCalled();
  });

  it('refuses a link answered, closed or gone, reading its form again', async () => {
    const answer = (view: RaterLinkView | null) =>
      answerRaterLink(linkStore({ open: () => Promise.resolve(view) }), { token: TOKEN, answers: GOOD, adult: true });
    expect(await answer({ state: 'answered', name: 'Ada' })).toEqual({ ok: false, problem: 'already_answered' });
    expect(await answer({ state: 'closed', name: 'Ada' })).toEqual({ ok: false, problem: 'closed' });
    expect(await answer(null)).toEqual({ ok: false, problem: 'no_link' });
  });

  it('refuses answers that don’t fit, by question, and sends nothing', async () => {
    const store = linkStore();
    const result = await answerRaterLink(store, {
      token: TOKEN,
      answers: { ...GOOD, closeness: 9, score: 1 },
      adult: true,
    });
    expect(result).toEqual({
      ok: false,
      problem: 'invalid_answers',
      answers: { closeness: 'invalid', score: 'unknown' },
    });
    expect(store.submit).not.toHaveBeenCalled();
  });

  it('says the database’s refusal of a submission', async () => {
    const store = linkStore({ submit: () => Promise.reject(new RaterError('own_link', 'own')) });
    expect(await answerRaterLink(store, { token: TOKEN, answers: GOOD, adult: true })).toMatchObject({
      ok: false,
      problem: 'own_link',
    });
  });

  it('withdraws by the link, and says when it names none', async () => {
    const store = linkStore();
    expect(await withdrawRaterLink(store, TOKEN)).toEqual({ ok: true, value: null });
    expect(store.withdraw).toHaveBeenCalledWith(TOKEN);
    expect(await withdrawRaterLink(store, 'bad')).toEqual({ ok: false, problem: 'no_link' });
    expect(await withdrawRaterLink(linkStore({ withdraw: () => Promise.resolve(false) }), TOKEN)).toEqual({
      ok: false,
      problem: 'no_link',
    });
    expect(
      await withdrawRaterLink(linkStore({ withdraw: () => Promise.reject(new Error('down')) }), TOKEN),
    ).toMatchObject({ problem: 'failed' });
  });
});
