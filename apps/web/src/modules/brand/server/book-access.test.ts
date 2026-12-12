import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { describe, expect, it, vi } from 'vitest';
import { ADA_ID } from '@test/fakes/brand';
import { analysedStore, fakeBookDeps, fakeBookStore } from '@test/fakes/brand-book';
import { bookRequestDeps, requireBookSession } from './book-access';

const brand = vi.hoisted(() => ({
  active: vi.fn(() => Promise.resolve(true)),
  requireViewer: vi.fn(() => Promise.resolve({ id: 'ada' })),
  currentViewer: vi.fn(() => Promise.resolve(null)),
  store: vi.fn(() => Promise.resolve({})),
}));
vi.mock('./access', async (original) => ({ ...(await original<Record<string, unknown>>()), brandDeps: brand }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));
vi.mock('@/shared/supabase/server', () => ({
  createServerSupabase: () => Promise.resolve({ from: vi.fn(), rpc: vi.fn() }),
}));

describe('requireBookSession (#543)', () => {
  it('gives the person, their brand data and their books, as them', async () => {
    const store = analysedStore();
    const books = fakeBookStore();
    const deps = fakeBookDeps({}, store, books);
    expect(await requireBookSession('/brand/book', deps)).toEqual({ viewer: { id: ADA_ID }, store, books });
    expect(deps.requireViewer).toHaveBeenCalledWith('/brand/book');
  });

  it('is the 404 while the brand book is off, before the session or the books', async () => {
    const deps = fakeBookDeps({ active: vi.fn(() => Promise.resolve(false)) });
    expect(await redirectOf(requireBookSession('/brand/book', deps))).toBe('not-found');
    expect(deps.requireViewer).not.toHaveBeenCalled();
    expect(deps.books).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in and back', async () => {
    const deps = fakeBookDeps({
      requireViewer: vi.fn(() => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Fbook%2Fedit'))),
    });
    expect(await redirectOf(requireBookSession('/brand/book/edit', deps))).toBe('/login?next=%2Fbrand%2Fbook%2Fedit');
    expect(deps.books).not.toHaveBeenCalled();
  });

  it('asks the brand module for the switch, the person and their store, and reads the books as them', async () => {
    expect(await bookRequestDeps.active()).toBe(true);
    expect(await bookRequestDeps.requireViewer('/brand/book')).toEqual({ id: 'ada' });
    expect(brand.requireViewer).toHaveBeenCalledWith('/brand/book');
    expect(await bookRequestDeps.currentViewer()).toBeNull();
    expect(await bookRequestDeps.store()).toEqual({});
    const books = await bookRequestDeps.books();
    expect(typeof books.latestBook).toBe('function');
  });

  it('reads the five tests’ results only while BRAND_TESTS_V2 is on (#680)', async () => {
    for (const mode of ['off', 'sample', '']) {
      vi.stubEnv('BRAND_TESTS_V2', mode);
      expect(await bookRequestDeps.results?.()).toBeUndefined();
    }
    vi.stubEnv('BRAND_TESTS_V2', 'on');
    const results = await bookRequestDeps.results?.();
    expect(typeof results?.resultInput).toBe('function');
    vi.unstubAllEnvs();
  });

  it('reads the day’s budget from the gateway’s settings', () => {
    vi.stubEnv('BRAND_AI_DAILY_CALLS', '25');
    expect(bookRequestDeps.dailyCalls()).toBe(25);
    vi.stubEnv('BRAND_AI_DAILY_CALLS', '');
    expect(bookRequestDeps.dailyCalls()).toBe(60);
    vi.unstubAllEnvs();
  });
});
