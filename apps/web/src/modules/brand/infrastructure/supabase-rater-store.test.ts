import fixture from '@test/fixtures/brand-rater-form.json';
import { describe, expect, it, vi } from 'vitest';
import { RaterError } from '../domain/raters';
import { supabaseRaterLinkStore, supabaseRaterRound, supabaseRaterStore } from './supabase-rater-store';

const TOKEN = 'T'.repeat(43);
const ID = '00000000-0000-4000-a000-000000000001';
const OVERVIEW = {
  minimum: 3,
  live_limit: 10,
  form_ready: true,
  round: { status: 'open', opened_at: '2026-12-01T09:00:00Z', closed_at: null },
  counts: { waiting: 1, answered: 0, expired: 0, closed: 0 },
  released: false,
  links: [
    {
      id: ID,
      label: null,
      shown_name: 'Ada',
      state: 'waiting',
      created_at: '2026-12-01T09:00:00Z',
      expires_at: '2026-12-15T09:00:00Z',
    },
  ],
};

/** A scripted client: each function answers from `rpcs`. */
function scripted(rpcs: Record<string, { data: unknown; error: unknown }>) {
  const client = {
    rpc: vi.fn(
      async (name: string, _args?: unknown) => rpcs[name] ?? { data: null, error: { message: 'no such function' } },
    ),
  };
  return client;
}

/** The problem a call threw. */
async function problemOf(work: Promise<unknown>): Promise<string> {
  const error: unknown = await work.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof RaterError)) throw new Error(`expected a RaterError, got ${String(error)}`);
  return error.problem;
}

describe('supabaseRaterStore, the person’s links (#619)', () => {
  it('reads the overview through brand_rater_overview, which takes no id', async () => {
    const client = scripted({ brand_rater_overview: { data: OVERVIEW, error: null } });
    const overview = await supabaseRaterStore(client as never).overview();
    expect(client.rpc).toHaveBeenCalledWith('brand_rater_overview');
    expect(overview.links[0]?.shownName).toBe('Ada');
  });

  it('says a refusal, or an answer of the wrong shape, as a problem', async () => {
    const refused = scripted({
      brand_rater_overview: { data: null, error: { message: 'code', hint: 'second_factor_required' } },
    });
    expect(await problemOf(supabaseRaterStore(refused as never).overview())).toBe('signed_out');
    const odd = scripted({ brand_rater_overview: { data: { links: 'x' }, error: null } });
    expect(await problemOf(supabaseRaterStore(odd as never).overview())).toBe('failed');
  });

  it('makes links with brand_rater_invite’s own argument names', async () => {
    const made = [{ id: ID, token: TOKEN, label: 'Ben', expires_at: '2026-12-15T09:00:00Z' }];
    const client = scripted({ brand_rater_invite: { data: made, error: null } });
    const links = await supabaseRaterStore(client as never).invite(2, 'Ada', ['Ben', null]);
    expect(client.rpc).toHaveBeenCalledWith('brand_rater_invite', {
      how_many: 2,
      shown_name: 'Ada',
      labels: ['Ben', null],
    });
    expect(links).toEqual([{ id: ID, token: TOKEN, label: 'Ben', expiresAt: '2026-12-15T09:00:00Z' }]);
  });

  it('says the database’s limits and a list it can’t read', async () => {
    const limited = scripted({
      brand_rater_invite: { data: null, error: { code: 'P0001', message: 'ten', hint: 'too_many_links' } },
    });
    expect(await problemOf(supabaseRaterStore(limited as never).invite(1, 'Ada', []))).toBe('too_many_links');
    const odd = scripted({ brand_rater_invite: { data: [{ token: 'short' }], error: null } });
    expect(await problemOf(supabaseRaterStore(odd as never).invite(1, 'Ada', []))).toBe('failed');
  });

  it('revokes with brand_rater_revoke, another person’s link as none', async () => {
    const client = scripted({ brand_rater_revoke: { data: null, error: null } });
    await supabaseRaterStore(client as never).revoke(ID);
    expect(client.rpc).toHaveBeenCalledWith('brand_rater_revoke', { invite_id: ID });
    const missing = scripted({
      brand_rater_revoke: { data: null, error: { code: 'P0002', message: 'No such link.' } },
    });
    expect(await problemOf(supabaseRaterStore(missing as never).revoke(ID))).toBe('not_found');
    const answered = scripted({
      brand_rater_revoke: { data: null, error: { code: 'P0001', message: 'answered', hint: 'answered' } },
    });
    expect(await problemOf(supabaseRaterStore(answered as never).revoke(ID))).toBe('answered');
  });

  it('closes the caller’s round with brand_rater_close_round, none open as no_round (#637)', async () => {
    const client = scripted({
      brand_rater_close_round: {
        data: { closed_at: '2026-12-12T09:00:00Z', answered: 3, released: true },
        error: null,
      },
    });
    expect(await supabaseRaterStore(client as never).closeRound()).toEqual({
      closedAt: '2026-12-12T09:00:00Z',
      answered: 3,
      released: true,
    });
    expect(client.rpc).toHaveBeenCalledWith('brand_rater_close_round');
    const none = scripted({
      brand_rater_close_round: { data: null, error: { code: 'P0001', message: 'none', hint: 'no_round' } },
    });
    expect(await problemOf(supabaseRaterStore(none as never).closeRound())).toBe('no_round');
    const visitor = scripted({ brand_rater_close_round: { data: null, error: { code: '42501', message: 'no' } } });
    expect(await problemOf(supabaseRaterStore(visitor as never).closeRound())).toBe('signed_out');
    const odd = scripted({ brand_rater_close_round: { data: { closed: true }, error: null } });
    expect(await problemOf(supabaseRaterStore(odd as never).closeRound())).toBe('failed');
  });
});

describe('supabaseRaterRound, the report’s round (#637)', () => {
  it('reads the caller’s round with brand_rater_results, whoever the ids name', async () => {
    const client = scripted({
      brand_rater_results: { data: { round: 'open', released: false, responses: 2, minimum: 3 }, error: null },
    });
    expect(await supabaseRaterRound(client as never).round('any', 'take')).toEqual({ status: 'open', answered: 2 });
    expect(client.rpc).toHaveBeenCalledWith('brand_rater_results');
  });

  it('reads a closed round’s pooled view', async () => {
    const client = scripted({
      brand_rater_results: {
        data: {
          round: 'closed',
          released: true,
          responses: 3,
          minimum: 3,
          group_key: null,
          groups: [],
          questions: [{ key: 'moment', kind: 'text', comments: ['a', 'b', 'c'] }],
        },
        error: null,
      },
    });
    expect(await supabaseRaterRound(client as never).round('any', 'take')).toMatchObject({
      status: 'closed',
      answered: 3,
      pool: { responses: 3, groupKey: null },
    });
  });

  it('throws the database’s refusal, or anything that isn’t a round, as a problem', async () => {
    const refused = scripted({ brand_rater_results: { data: null, error: { code: '42501', message: 'Sign in.' } } });
    expect(await problemOf(supabaseRaterRound(refused as never).round('any', 'take'))).toBe('signed_out');
    const odd = scripted({ brand_rater_results: { data: { released: 'yes' }, error: null } });
    expect(await problemOf(supabaseRaterRound(odd as never).round('any', 'take'))).toBe('failed');
  });
});

describe('supabaseRaterLinkStore, a rater’s link (#619)', () => {
  it('opens a link by its token, none as null', async () => {
    const open = { state: 'open', name: 'Ada', expires_at: '2026-12-15T09:00:00Z', form: fixture };
    const client = scripted({ brand_rater_open: { data: open, error: null } });
    expect(await supabaseRaterLinkStore(client as never).open(TOKEN)).toMatchObject({ state: 'open', name: 'Ada' });
    expect(client.rpc).toHaveBeenCalledWith('brand_rater_open', { token: TOKEN });
    const none = scripted({ brand_rater_open: { data: null, error: null } });
    expect(await supabaseRaterLinkStore(none as never).open(TOKEN)).toBeNull();
  });

  it('says a failed open, or a link it can’t read', async () => {
    const failed = scripted({ brand_rater_open: { data: null, error: { code: 'XX000', message: 'down' } } });
    expect(await problemOf(supabaseRaterLinkStore(failed as never).open(TOKEN))).toBe('failed');
    const odd = scripted({ brand_rater_open: { data: { state: 'odd' }, error: null } });
    expect(await problemOf(supabaseRaterLinkStore(odd as never).open(TOKEN))).toBe('failed');
  });

  it('submits with the token, the answers and the confirmation', async () => {
    const client = scripted({ brand_rater_submit: { data: null, error: null } });
    await supabaseRaterLinkStore(client as never).submit(TOKEN, { circle: 'desk' }, true);
    expect(client.rpc).toHaveBeenCalledWith('brand_rater_submit', {
      token: TOKEN,
      answers: { circle: 'desk' },
      adult: true,
    });
  });

  it('tells a rater that an answered link was answered already, and an unknown one doesn’t work', async () => {
    const answered = scripted({
      brand_rater_submit: { data: null, error: { code: 'P0001', message: 'answered', hint: 'answered' } },
    });
    expect(await problemOf(supabaseRaterLinkStore(answered as never).submit(TOKEN, {}, true))).toBe('already_answered');
    const missing = scripted({ brand_rater_submit: { data: null, error: { code: 'P0002', message: 'gone' } } });
    expect(await problemOf(supabaseRaterLinkStore(missing as never).submit(TOKEN, {}, true))).toBe('no_link');
    const closed = scripted({
      brand_rater_submit: { data: null, error: { code: 'P0001', message: 'closed', hint: 'closed' } },
    });
    expect(await problemOf(supabaseRaterLinkStore(closed as never).submit(TOKEN, {}, true))).toBe('closed');
  });

  it('withdraws, saying whether the token named a link', async () => {
    const yes = scripted({ brand_rater_withdraw: { data: true, error: null } });
    expect(await supabaseRaterLinkStore(yes as never).withdraw(TOKEN)).toBe(true);
    expect(yes.rpc).toHaveBeenCalledWith('brand_rater_withdraw', { token: TOKEN });
    const no = scripted({ brand_rater_withdraw: { data: false, error: null } });
    expect(await supabaseRaterLinkStore(no as never).withdraw(TOKEN)).toBe(false);
    const failed = scripted({ brand_rater_withdraw: { data: null, error: { message: 'down' } } });
    expect(await problemOf(supabaseRaterLinkStore(failed as never).withdraw(TOKEN))).toBe('failed');
  });
});
