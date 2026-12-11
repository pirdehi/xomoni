import fixture from '@test/fixtures/brand-rater-form.json';
import { describe, expect, it } from 'vitest';
import {
  RATER_API_PATH,
  RATER_LIMITS,
  RATER_PROBLEM_MESSAGES,
  RaterError,
  invitationText,
  isRaterToken,
  lastShownName,
  linkDay,
  canCloseRound,
  linksLeft,
  needsReminder,
  parseClosedRound,
  parseMadeLinks,
  parseRaterLink,
  parseRaterOverview,
  raterLinkPath,
  raterLinkUrl,
  raterProblemOf,
  readInviteRequest,
  reminderText,
} from './raters';

const TOKEN = 'A'.repeat(21) + '-_' + 'z9'.repeat(10);
const LINK = {
  id: '00000000-0000-4000-a000-000000000001',
  label: 'Synthetic colleague',
  shown_name: 'Ada',
  state: 'waiting',
  created_at: '2026-12-01T09:00:00Z',
  expires_at: '2026-12-15T09:00:00Z',
};
const OVERVIEW = {
  minimum: 3,
  live_limit: 10,
  form_ready: true,
  round: { status: 'open', opened_at: '2026-12-01T09:00:00Z', closed_at: null },
  counts: { waiting: 2, answered: 1, expired: 0, closed: 1 },
  released: false,
  links: [LINK],
};
const DAY = 86_400_000;

describe('rater links’ tokens and addresses (#619)', () => {
  it('takes only 43 base64url characters as a token', () => {
    expect(TOKEN).toHaveLength(43);
    expect(isRaterToken(TOKEN)).toBe(true);
    for (const value of [TOKEN.slice(1), `${TOKEN}a`, `${TOKEN.slice(1)}+`, `${TOKEN.slice(1)}=`, 42, null, undefined])
      expect(isRaterToken(value)).toBe(false);
  });

  it('builds the rater page’s path and whole link, encoded', () => {
    expect(raterLinkPath(TOKEN)).toBe(`/rate/${TOKEN}`);
    expect(raterLinkPath('a/b c')).toBe('/rate/a%2Fb%20c');
    expect(raterLinkUrl('https://xomoni.test', TOKEN)).toBe(`https://xomoni.test/rate/${TOKEN}`);
    expect(RATER_API_PATH).toBe('/api/rate');
  });
});

describe('the person’s overview (#619)', () => {
  it('reads the database’s overview into the page’s', () => {
    expect(parseRaterOverview(OVERVIEW)).toEqual({
      formReady: true,
      round: { status: 'open', openedAt: '2026-12-01T09:00:00Z', closedAt: null },
      counts: OVERVIEW.counts,
      released: false,
      links: [
        {
          id: LINK.id,
          label: LINK.label,
          shownName: 'Ada',
          state: 'waiting',
          createdAt: LINK.created_at,
          expiresAt: LINK.expires_at,
        },
      ],
    });
  });

  it('refuses anything else', () => {
    expect(parseRaterOverview(null)).toBeNull();
    expect(parseRaterOverview({ ...OVERVIEW, links: [{ ...LINK, state: 'withdrawn' }] })).toBeNull();
    expect(parseRaterOverview({ ...OVERVIEW, counts: { waiting: 1 } })).toBeNull();
    expect(
      parseRaterOverview({ ...OVERVIEW, round: { status: 'paused', opened_at: null, closed_at: null } }),
    ).toBeNull();
    const { round: _round, ...noRound } = OVERVIEW;
    expect(parseRaterOverview(noRound)).toBeNull();
  });

  it('counts the links left within ten live, and the last name given', () => {
    const overview = parseRaterOverview(OVERVIEW);
    if (!overview) throw new Error('overview');
    expect(linksLeft(overview)).toBe(7);
    const full = { waiting: 8, answered: 4, expired: 0, closed: 0 };
    expect(linksLeft({ counts: full, round: overview.round })).toBe(0);
    // A closed round's links count for nothing: the next link opens a new round with ten of its own (#637).
    const closed = { status: 'closed', openedAt: null, closedAt: '2026-12-10T09:00:00Z' } as const;
    expect(linksLeft({ counts: full, round: closed })).toBe(RATER_LIMITS.live);
    expect(linksLeft({ counts: full, round: { status: 'none', openedAt: null, closedAt: null } })).toBe(10);
    expect(lastShownName(overview)).toBe('Ada');
    expect(lastShownName({ links: [] })).toBe('');
    // The links come oldest first: the name given last is the last link's.
    const [only] = overview.links;
    if (!only) throw new Error('link');
    expect(lastShownName({ links: [{ ...only, shownName: 'Ada L.' }, only] })).toBe('Ada');
    expect(lastShownName({ links: [only, { ...only, shownName: 'Ada L.' }] })).toBe('Ada L.');
  });

  it('lets the person close a round only while one is open (#637)', () => {
    const at = (status: 'none' | 'open' | 'closed') => ({ round: { status, openedAt: null, closedAt: null } });
    expect([canCloseRound(at('open')), canCloseRound(at('closed')), canCloseRound(at('none'))]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('reads a round just closed, and nothing else (#637)', () => {
    expect(parseClosedRound({ closed_at: '2026-12-10T09:00:00Z', answered: 4, released: true })).toEqual({
      closedAt: '2026-12-10T09:00:00Z',
      answered: 4,
      released: true,
    });
    expect(parseClosedRound({ closed_at: '2026-12-10T09:00:00Z', answered: -1, released: false })).toBeNull();
    expect(parseClosedRound({ answered: 1, released: false })).toBeNull();
    expect(parseClosedRound(null)).toBeNull();
  });

  it('reads links just made, with their tokens, and nothing else', () => {
    const made = [{ id: LINK.id, token: TOKEN, label: null, expires_at: LINK.expires_at }];
    expect(parseMadeLinks(made)).toEqual([{ id: LINK.id, token: TOKEN, label: null, expiresAt: LINK.expires_at }]);
    expect(parseMadeLinks([{ ...made[0], token: 'short' }])).toBeNull();
    expect(parseMadeLinks({})).toBeNull();
  });
});

describe('readInviteRequest (#619)', () => {
  it('reads the count, the name trimmed and one label per link', () => {
    expect(
      readInviteRequest({ count: '3', shownName: '  Ada ', 'label-0': ' Ben ', 'label-1': '', 'label-3': 'Ignored' }),
    ).toEqual({ ok: true, request: { count: 3, shownName: 'Ada', labels: ['Ben', null, null] } });
  });

  it('refuses a count outside 1 to 10, with no labels read', () => {
    for (const count of ['0', '11', '2.5', 'x', undefined])
      expect(readInviteRequest({ count, shownName: 'Ada', 'label-0': 'x'.repeat(99) })).toEqual({
        ok: false,
        fields: { count: `Make 1 to ${String(RATER_LIMITS.live)} links.` },
      });
  });

  it('refuses a blank or long name, and a long label', () => {
    expect(readInviteRequest({ count: 1, shownName: '  ' })).toEqual({
      ok: false,
      fields: { shownName: 'Say the name your raters know you by.' },
    });
    expect(readInviteRequest({ count: 1, shownName: 'n'.repeat(61) })).toMatchObject({
      ok: false,
      fields: { shownName: 'At most 60 characters.' },
    });
    expect(readInviteRequest({ count: 1, shownName: '😀'.repeat(60) })).toMatchObject({ ok: true });
    expect(readInviteRequest({ count: 2, shownName: 'Ada', 'label-1': 'l'.repeat(61) })).toMatchObject({
      ok: false,
      fields: { labels: 'A label has at most 60 characters.' },
    });
    expect(readInviteRequest({ count: 1, shownName: 42 })).toMatchObject({ ok: false });
  });
});

describe('parseRaterLink (#619)', () => {
  it('reads an open link with its form, and an answered or closed one with only the name', () => {
    expect(parseRaterLink({ state: 'open', name: 'Ada', expires_at: LINK.expires_at, form: fixture })).toMatchObject({
      state: 'open',
      name: 'Ada',
      expiresAt: LINK.expires_at,
      form: { key: 'perception-rater' },
    });
    expect(parseRaterLink({ state: 'answered', name: 'Ada' })).toEqual({ state: 'answered', name: 'Ada' });
    expect(parseRaterLink({ state: 'closed', name: 'Ada' })).toEqual({ state: 'closed', name: 'Ada' });
  });

  it('is null for no link, or for anything else', () => {
    expect(parseRaterLink(null)).toBeNull();
    expect(parseRaterLink(undefined)).toBeNull();
    expect(parseRaterLink({ state: 'open', name: 'Ada' })).toBeNull();
    expect(parseRaterLink({ state: 'gone', name: 'Ada' })).toBeNull();
  });
});

describe('raterProblemOf (#619)', () => {
  it('goes by the database’s hint first', () => {
    for (const hint of [
      'consent_required',
      'no_form',
      'too_many_links',
      'rate_limited',
      'answered',
      'no_round',
      'closed',
      'adult_required',
      'own_link',
      'invalid_answers',
      'bad_input',
    ])
      expect(raterProblemOf({ code: 'P0001', hint })).toBe(hint);
    expect(raterProblemOf({ code: 'P0001', hint: 'second_factor_required' })).toBe('signed_out');
  });

  it('then the code: a missing row, a refused caller, anything else', () => {
    expect(raterProblemOf({ code: 'P0002' })).toBe('not_found');
    expect(raterProblemOf({ code: '22P02' })).toBe('not_found');
    expect(raterProblemOf({ code: 'P0002' }, 'no_link')).toBe('no_link');
    expect(raterProblemOf({ code: '42501' })).toBe('signed_out');
    expect(raterProblemOf({ code: 'XX000', hint: 'something new' })).toBe('failed');
    expect(raterProblemOf({})).toBe('failed');
  });

  it('carries a store’s failure as its problem, and has words for every problem', () => {
    const error = new RaterError('closed', 'brand_rater_submit: closed');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('RaterError');
    expect(error.problem).toBe('closed');
    expect(error.message).toBe('brand_rater_submit: closed');
    for (const message of Object.values(RATER_PROBLEM_MESSAGES)) expect(message).toMatch(/\S/);
  });
});

describe('reminders (#619)', () => {
  const made = Date.parse('2026-12-01T09:00:00Z');
  const link = { state: 'waiting' as const, createdAt: '2026-12-01T09:00:00Z', expiresAt: '2026-12-15T09:00:00Z' };

  it('are worth it for a link waiting a week, or two days from expiring', () => {
    expect(needsReminder(link, made + 6 * DAY)).toBe(false);
    expect(needsReminder(link, made + 7 * DAY)).toBe(true);
    const young = { ...link, createdAt: '2026-12-10T09:00:00Z' };
    expect(needsReminder(young, Date.parse('2026-12-12T09:00:00Z'))).toBe(false);
    expect(needsReminder(young, Date.parse('2026-12-13T09:00:00Z'))).toBe(true);
  });

  it('never for a link that isn’t waiting', () => {
    for (const state of ['answered', 'expired', 'closed'] as const)
      expect(needsReminder({ ...link, state }, made + 10 * DAY)).toBe(false);
  });

  it('say the day in UTC, and the invitation carries the link', () => {
    expect(linkDay('2026-12-14T23:30:00Z')).toBe('14 December 2026');
    expect(reminderText('2026-12-14T23:30:00Z')).toContain('14 December 2026');
    const invitation = invitationText(`https://xomoni.test/rate/${TOKEN}`, '2026-12-14T23:30:00Z');
    expect(invitation).toContain(`https://xomoni.test/rate/${TOKEN}`);
    expect(invitation).toContain('14 December 2026');
  });
});
