import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN, GRACE_ID, fakeConsoleStore } from '@test/fakes/admin-console';
import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import type { ConsoleStore } from '../application/ports';
import type { ConsoleDeps } from './access';
import {
  loadAuditPage,
  loadOverviewPage,
  loadRoadmapPage,
  loadUserPage,
  loadUsersPage,
  requireBrandBookPage,
  requireDocumentsPage,
  requireSkyMaterialPage,
  requireTechnicalDocPage,
} from './pages';
import { TECHNICAL_DOC_MARKDOWN } from './technical-doc-source';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({
  requireViewer: vi.fn(),
  currentViewer: vi.fn(),
  sameSitePath: vi.fn(),
  secondFactorPath: vi.fn(),
}));

function deps(store: ConsoleStore, signedIn = true): ConsoleDeps & { requireViewer: ReturnType<typeof vi.fn> } {
  return {
    requireViewer: vi.fn((returnTo: string) =>
      signedIn
        ? Promise.resolve(ADMIN)
        : Promise.reject(new NavigationThrow(`/product/login?next=${encodeURIComponent(returnTo)}`)),
    ),
    currentViewer: vi.fn(() => Promise.resolve(ADMIN)),
    store: () => Promise.resolve(store),
  };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-28T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('console page data (#516)', () => {
  it('loads the overview and today for its chart', async () => {
    const d = deps(fakeConsoleStore());
    const { overview, funnel, today } = await loadOverviewPage(d);
    expect(overview.ok && overview.value.users.total).toBe(120);
    expect(funnel.ok && funnel.value.stages).toHaveLength(8);
    expect(today).toBe('2026-11-28');
    expect(d.requireViewer).toHaveBeenCalledWith('/product');
  });

  it('loads the page of accounts the address asks for, returning to the same address after sign-in', async () => {
    const store = fakeConsoleStore();
    const d = deps(store);
    const { query, users, pageSize } = await loadUsersPage({ q: 'grace', sort: 'email', page: '2' }, d);
    expect(query).toEqual({ search: 'grace', stage: null, sort: 'email', descending: false, page: 1 });
    expect(users.ok && users.value.rows).toHaveLength(1);
    expect(pageSize).toBe(25);
    expect(store.users).toHaveBeenCalledWith(query, 25);
    expect(d.requireViewer).toHaveBeenCalledWith('/product/users?q=grace&sort=email&page=2');
  });

  it('keeps the list to the stage in the address, and comes back to it after sign-in (#545)', async () => {
    const store = fakeConsoleStore();
    const d = deps(store);
    const { query } = await loadUsersPage({ stage: 'testing', sort: 'brand_activity_at' }, d);
    expect(query).toMatchObject({ stage: 'testing', sort: 'brand_activity_at', descending: true });
    expect(store.users).toHaveBeenCalledWith(query, 25);
    expect(d.requireViewer).toHaveBeenCalledWith('/product/users?stage=testing&sort=brand_activity_at');
  });

  it('never sends the database a stage it doesn’t know', async () => {
    const store = fakeConsoleStore();
    const { query } = await loadUsersPage({ stage: "testing'; drop table" }, deps(store));
    expect(query.stage).toBeNull();
    expect(store.users).toHaveBeenCalledWith(expect.objectContaining({ stage: null }), 25);
  });

  it('says so when the database can’t give a page, and logs why', async () => {
    const store = fakeConsoleStore({
      users: vi.fn(() => Promise.reject(new Error('admin_users: down'))),
      overview: vi.fn(() => Promise.reject(new Error('down'))),
      auditLog: vi.fn().mockRejectedValue('odd'),
      plan: vi.fn(() => Promise.reject(new Error('product_plan: down'))),
    });
    const d = deps(store);
    expect((await loadUsersPage({}, d)).users).toEqual({ ok: false });
    expect((await loadOverviewPage(d)).overview).toEqual({ ok: false });
    expect((await loadAuditPage(d)).entries).toEqual({ ok: false });
    expect((await loadRoadmapPage(d)).plan).toEqual({ ok: false });
    expect(console.error).toHaveBeenCalledWith('console: users failed', 'admin_users: down');
  });

  it('loads one account with who is looking, and 404s for an account that is gone', async () => {
    const d = deps(fakeConsoleStore());
    const { user, admin, brand } = await loadUserPage(GRACE_ID, d);
    expect(user.email).toBe('grace@example.com');
    expect(brand.ok && brand.value?.stage).toBe('book_edited');
    expect(admin).toEqual(ADMIN);
    expect(d.requireViewer).toHaveBeenCalledWith(`/product/users/${GRACE_ID}`);
    expect(await redirectOf(loadUserPage('gone', d))).toBe('not-found');
  });

  it('loads the audit log and the plan', async () => {
    const d = deps(fakeConsoleStore());
    const { entries } = await loadAuditPage(d);
    expect(entries.ok && entries.value).toHaveLength(3);
    const { plan } = await loadRoadmapPage(d);
    expect(plan.ok && plan.value?.plan.release.latest).toBe('0.6.1');
    const empty = await loadRoadmapPage(deps(fakeConsoleStore({ plan: vi.fn(() => Promise.resolve(null)) })));
    expect(empty.plan).toEqual({ ok: true, value: null });
  });

  it('checks every page for a super-admin first: anyone else gets the 404 and nothing is read', async () => {
    const store = fakeConsoleStore({ isSuperadmin: vi.fn(() => Promise.resolve(false)) });
    const d = deps(store);
    for (const work of [
      loadOverviewPage(d),
      loadUsersPage({}, d),
      loadUserPage(GRACE_ID, d),
      loadAuditPage(d),
      loadRoadmapPage(d),
      requireDocumentsPage(d),
      requireBrandBookPage(d),
      requireSkyMaterialPage(d),
      requireTechnicalDocPage(d),
    ]) {
      expect(await redirectOf(work)).toBe('not-found');
    }
    expect(store.overview).not.toHaveBeenCalled();
    expect(store.users).not.toHaveBeenCalled();
    expect(store.user).not.toHaveBeenCalled();
    expect(store.auditLog).not.toHaveBeenCalled();
    expect(store.plan).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to the console’s sign-in, back to the page', async () => {
    const d = deps(fakeConsoleStore(), false);
    expect(await redirectOf(loadAuditPage(d))).toBe('/product/login?next=%2Fproduct%2Faudit');
    expect(await redirectOf(requireDocumentsPage(d))).toBe('/product/login?next=%2Fproduct%2Fdocuments');
    expect(await redirectOf(loadRoadmapPage(d))).toBe('/product/login?next=%2Fproduct%2Froadmap');
    expect(await redirectOf(requireBrandBookPage(d))).toBe('/product/login?next=%2Fproduct%2Fbrand-book');
    expect(await redirectOf(requireSkyMaterialPage(d))).toBe('/product/login?next=%2Fproduct%2Fsky-material');
    expect(await redirectOf(requireTechnicalDocPage(d))).toBe('/product/login?next=%2Fproduct%2Ftechnical-doc');
  });
});

describe('the technical document’s page (#646)', () => {
  it('hands a super-admin the document’s Markdown, read from nothing else', async () => {
    const store = fakeConsoleStore();
    const d = deps(store);
    expect(await requireTechnicalDocPage(d)).toBe(TECHNICAL_DOC_MARKDOWN);
    expect(d.requireViewer).toHaveBeenCalledWith('/product/technical-doc');
    expect(store.overview).not.toHaveBeenCalled();
  });
});

describe('the brand book’s view (#545)', () => {
  it('reads the funnel and the overview side by side, and says so when the funnel alone fails', async () => {
    const store = fakeConsoleStore({ brandFunnel: vi.fn(() => Promise.reject(new Error('admin_brand_funnel: down'))) });
    const { overview, funnel } = await loadOverviewPage(deps(store));
    expect(overview.ok).toBe(true);
    expect(funnel).toEqual({ ok: false });
    expect(console.error).toHaveBeenCalledWith('console: brand funnel failed', 'admin_brand_funnel: down');
  });

  it('reads the account and its brand journey side by side, the journey failing alone', async () => {
    const store = fakeConsoleStore({ brandJourney: vi.fn(() => Promise.reject(new Error('admin_brand_user: down'))) });
    const { user, brand } = await loadUserPage(GRACE_ID, deps(store));
    expect(user.email).toBe('grace@example.com');
    expect(brand).toEqual({ ok: false });
    expect(store.brandJourney).toHaveBeenCalledWith(GRACE_ID);
  });

  it('asks for the journey only, never a test’s answers, which come on demand', async () => {
    const store = fakeConsoleStore();
    await loadUserPage(GRACE_ID, deps(store));
    expect(store.brandAnswers).not.toHaveBeenCalled();
  });

  it('refuses anyone but a super-admin before reading any brand data', async () => {
    const store = fakeConsoleStore({ isSuperadmin: vi.fn(() => Promise.resolve(false)) });
    const d = deps(store);
    expect(await redirectOf(loadUserPage(GRACE_ID, d))).toBe('not-found');
    expect(await redirectOf(loadOverviewPage(d))).toBe('not-found');
    expect(await redirectOf(loadUsersPage({ stage: 'testing' }, d))).toBe('not-found');
    expect(store.brandJourney).not.toHaveBeenCalled();
    expect(store.brandFunnel).not.toHaveBeenCalled();
    expect(store.users).not.toHaveBeenCalled();
    expect(store.user).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to the console’s sign-in before touching the store', async () => {
    const store = fakeConsoleStore();
    expect(await redirectOf(loadUserPage(GRACE_ID, deps(store, false)))).toBe(
      `/product/login?next=${encodeURIComponent(`/product/users/${GRACE_ID}`)}`,
    );
    expect(store.isSuperadmin).not.toHaveBeenCalled();
    expect(store.brandJourney).not.toHaveBeenCalled();
  });

  it('sends a super-admin who still owes a code to the code page before reading anything', async () => {
    const store = fakeConsoleStore();
    const d = deps(store);
    d.requireViewer.mockRejectedValue(new NavigationThrow('/login/two-factor?next=%2Fproduct'));
    expect(await redirectOf(loadOverviewPage(d))).toBe('/login/two-factor?next=%2Fproduct');
    expect(store.brandFunnel).not.toHaveBeenCalled();
  });

  it('shows the journey as missing when the database found nobody, though the account is there', async () => {
    const store = fakeConsoleStore({ brandJourney: vi.fn(() => Promise.resolve(null)) });
    const { brand } = await loadUserPage(GRACE_ID, deps(store));
    expect(brand).toEqual({ ok: true, value: null });
  });
});
