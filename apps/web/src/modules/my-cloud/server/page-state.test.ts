// What My Cloud's page reads on the server (#698): the brand pages' checks, the connection, and whether a session is
// kept, with every request dependency injected. Reading the row opens nothing and counts no unlock.
import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { describe, expect, it, vi } from 'vitest';
import type { SessionStore } from '../application/ports';
import { MY_CLOUD_PATH, type MyCloudPageDeps, myCloudPageDeps, myCloudPageState } from './page-state';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

const ANA = '00000000-0000-4000-a000-0000000000a1';
const LIVE = { mode: 'live', apiId: 12345, apiHash: 'a'.repeat(32) } as const;

/** A store whose row is `row`, each method a spy. */
function store(row: Awaited<ReturnType<SessionStore['get']>> = null) {
  return {
    get: vi.fn(() => Promise.resolve(row)),
    put: vi.fn(() => Promise.resolve()),
    remove: vi.fn(() => Promise.resolve()),
    takeUnlock: vi.fn(() => Promise.resolve(true)),
  } satisfies SessionStore;
}

/** Deps for Ana with the brand book on, My Cloud live, the store `rows`, and `overrides`. */
function deps(rows = store(), overrides: Partial<MyCloudPageDeps> = {}) {
  return {
    active: vi.fn(() => Promise.resolve(true)),
    requireViewer: vi.fn(() => Promise.resolve({ id: ANA })),
    connection: vi.fn(() => LIVE),
    store: vi.fn(() => Promise.resolve(rows)),
    ...overrides,
  } satisfies MyCloudPageDeps;
}

describe('My Cloud’s page state (#698)', () => {
  it('gives the connection, the person and that a session is kept, reading the row without unlocking it', async () => {
    const rows = store({ sealed: 'sealed-value', keyVersion: 1 });
    const page = deps(rows);
    expect(await myCloudPageState(page)).toEqual({ ok: true, connection: LIVE, userId: ANA, saved: true });
    expect(page.requireViewer).toHaveBeenCalledWith('/brand/cloud');
    expect(rows.get).toHaveBeenCalledTimes(1);
    expect(rows.takeUnlock).not.toHaveBeenCalled();
    expect(rows.put).not.toHaveBeenCalled();
    expect(rows.remove).not.toHaveBeenCalled();
  });

  it('never hands the page the sealed value', async () => {
    const state = await myCloudPageState(deps(store({ sealed: 'sealed-value', keyVersion: 1 })));
    expect(JSON.stringify(state)).not.toContain('sealed-value');
  });

  it('says nothing is kept for a person with no row (another person’s row is invisible under RLS)', async () => {
    expect(await myCloudPageState(deps(store(null)))).toEqual({
      ok: true,
      connection: LIVE,
      userId: ANA,
      saved: false,
    });
  });

  it('passes on the fake connection of the end-to-end tests', async () => {
    const page = deps(store(), { connection: () => ({ mode: 'fake' }) });
    expect(await myCloudPageState(page)).toEqual({ ok: true, connection: { mode: 'fake' }, userId: ANA, saved: false });
  });

  it('reads nothing while My Cloud is unavailable', async () => {
    const page = deps(store({ sealed: 'x', keyVersion: 1 }), { connection: () => ({ mode: 'unavailable' }) });
    expect(await myCloudPageState(page)).toEqual({
      ok: true,
      connection: { mode: 'unavailable' },
      userId: ANA,
      saved: false,
    });
    expect(page.store).not.toHaveBeenCalled();
  });

  it('is the site’s 404 while the brand book is off, before the session is read', async () => {
    const page = deps(store(), { active: vi.fn(() => Promise.resolve(false)) });
    expect(await redirectOf(myCloudPageState(page))).toBe('not-found');
    expect(page.requireViewer).not.toHaveBeenCalled();
    expect(page.store).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in and back, reading nothing', async () => {
    const page = deps(store(), {
      requireViewer: vi.fn(() => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Fcloud'))),
    });
    expect(await redirectOf(myCloudPageState(page))).toBe('/login?next=%2Fbrand%2Fcloud');
    expect(page.store).not.toHaveBeenCalled();
  });

  it('says it couldn’t read when the store fails, so the page offers to reload', async () => {
    const rows = store();
    rows.get.mockRejectedValueOnce(new Error('database down'));
    expect(await myCloudPageState(deps(rows))).toEqual({ ok: false });
    const page = deps(store(), { store: vi.fn(() => Promise.reject(new Error('no client'))) });
    expect(await myCloudPageState(page)).toEqual({ ok: false });
  });

  it('comes back to My Cloud after signing in, and uses the brand module’s checks by default', () => {
    expect(MY_CLOUD_PATH).toBe('/brand/cloud');
    expect(Object.keys(myCloudPageDeps).sort()).toEqual(['active', 'connection', 'requireViewer', 'store']);
  });

  it('reads the connection from the environment and the rows on the request’s own Supabase session', async () => {
    // The tests' environment sets no Telegram app: My Cloud is unavailable.
    expect(myCloudPageDeps.connection()).toEqual({ mode: 'unavailable' });
    const rows = await myCloudPageDeps.store();
    expect(typeof rows.get).toBe('function');
  });
});
