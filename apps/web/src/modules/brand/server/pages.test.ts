import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DONE_SESSION,
  OPEN_SESSION,
  PROFILE,
  RECORDS,
  SESSIONS,
  fakeBrandDeps,
  fakeBrandStore,
} from '@test/fakes/brand';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { resultPageData, startPageData, testPageData, testsPageData } from './pages';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

const OTHER = '00000000-0000-4000-b000-0000000000ff';
const NO_CONSENT = { ...PROFILE, consentAt: null, consentVersion: null };
const down = () => Promise.reject(new Error('down'));

describe('the brand pages’ data (#541)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  describe('the start page', () => {
    it('gives the profile and whether the current consent is given', async () => {
      expect(await startPageData(fakeBrandDeps())).toEqual({ ok: true, data: { profile: PROFILE, started: true } });
      const fresh = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.resolve(null) }));
      expect(await startPageData(fresh)).toEqual({ ok: true, data: { profile: null, started: false } });
    });

    it('checks the session for /brand/start, and says when it couldn’t read', async () => {
      const deps = fakeBrandDeps({}, fakeBrandStore({ profile: down }));
      expect(await startPageData(deps)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
      expect(deps.requireViewer).toHaveBeenCalledWith('/brand/start');
      expect(error).toHaveBeenCalledWith('brand: start could not load', 'failed', 'down');
    });

    it('is the 404 while the brand book is off', async () => {
      const deps = fakeBrandDeps({ active: () => Promise.resolve(false) });
      expect(await redirectOf(startPageData(deps))).toBe('not-found');
    });
  });

  describe('the tests’ overview', () => {
    it('gives the cards, and whether all four are done', async () => {
      const page = await testsPageData(fakeBrandDeps());
      expect(page.ok && page.data.cards).toHaveLength(4);
      expect(page.ok && page.data.allDone).toBe(false);
    });

    it('sends a person without the current consent to the start page', async () => {
      const deps = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.resolve(NO_CONSENT) }));
      expect(await redirectOf(testsPageData(deps))).toBe('/brand/start');
    });

    it('says when it couldn’t read', async () => {
      expect(await testsPageData(fakeBrandDeps({}, fakeBrandStore({ activeInstruments: down })))).toEqual({
        ok: false,
        message: LOAD_FAILED_MESSAGE,
      });
    });
  });

  describe('a test', () => {
    it('gives a session in progress, checking the session for its own address', async () => {
      const deps = fakeBrandDeps();
      expect(await testPageData(SESSIONS.open, deps)).toEqual({ ok: true, data: { session: OPEN_SESSION } });
      expect(deps.requireViewer).toHaveBeenCalledWith(`/brand/tests/${SESSIONS.open}`);
    });

    it('is not found for another person’s session or an id that isn’t one', async () => {
      expect(await redirectOf(testPageData(OTHER, fakeBrandDeps()))).toBe('not-found');
      expect(await redirectOf(testPageData('../admin', fakeBrandDeps()))).toBe('not-found');
    });

    it('sends a finished test to its result, and a person without consent to the start page', async () => {
      expect(await redirectOf(testPageData(SESSIONS.second, fakeBrandDeps()))).toBe(
        `/brand/tests/${SESSIONS.second}/results`,
      );
      const deps = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.resolve(null) }));
      expect(await redirectOf(testPageData(SESSIONS.open, deps))).toBe('/brand/start');
    });

    it('says when it couldn’t read', async () => {
      expect(await testPageData(SESSIONS.open, fakeBrandDeps({}, fakeBrandStore({ session: down })))).toEqual({
        ok: false,
        message: LOAD_FAILED_MESSAGE,
      });
    });
  });

  describe('a result', () => {
    it('gives a finished take and the take before it', async () => {
      expect(await resultPageData(SESSIONS.second, fakeBrandDeps())).toEqual({
        ok: true,
        data: { session: DONE_SESSION, previous: RECORDS[0] },
      });
    });

    it('is not found for another person’s session, and opens the test while it is in progress', async () => {
      expect(await redirectOf(resultPageData(OTHER, fakeBrandDeps()))).toBe('not-found');
      expect(await redirectOf(resultPageData(SESSIONS.open, fakeBrandDeps()))).toBe(`/brand/tests/${SESSIONS.open}`);
    });

    it('says when it couldn’t read', async () => {
      expect(await resultPageData(SESSIONS.second, fakeBrandDeps({}, fakeBrandStore({ tests: down })))).toEqual({
        ok: false,
        message: LOAD_FAILED_MESSAGE,
      });
    });
  });
});
