import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADA_ID, OPEN_SESSION, SESSIONS, fakeBrandStore } from '@test/fakes/brand';
import type { BrandStore } from '../application/ports';
import { BRAND_PROBLEM_MESSAGES, BrandError } from '../domain/problems';
import { BRAND_CONSENT_VERSION, START_PROBLEMS } from '../domain/start';
import { finishTest, startBrand, startTest } from './actions';
import { requireBrandSession } from './access';

vi.mock('./access', () => ({ requireBrandSession: vi.fn() }));
const session = vi.mocked(requireBrandSession);

let store: ReturnType<typeof fakeBrandStore>;
const as = (next: BrandStore) => session.mockResolvedValue({ viewer: { id: ADA_ID }, store: next });

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const FILLED = { goal: 'Be known', role: 'Writer', careerStage: 'Mid-career', adult: 'on', consent: 'on' };
const OTHER = '00000000-0000-4000-b000-0000000000ff';
const complete = { ...OPEN_SESSION, answers: Object.fromEntries(OPEN_SESSION.instrument.items.map((i) => [i.key, 3])) };

describe('the brand book’s Server Actions (#541)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  beforeEach(() => {
    session.mockReset();
    store = fakeBrandStore();
    as(store);
  });
  afterEach(() => error.mockClear());

  describe('startBrand', () => {
    it('records the start with the consent’s version, then opens the tests', async () => {
      expect(await redirectOf(startBrand({}, form(FILLED)))).toBe('/brand/tests');
      expect(session).toHaveBeenCalledWith('/brand/start');
      expect(store.start).toHaveBeenCalledWith(
        { goal: 'Be known', role: 'Writer', careerStage: 'Mid-career' },
        BRAND_CONSENT_VERSION,
      );
    });

    it('needs a session: a visitor goes to sign in, and nothing is recorded', async () => {
      session.mockRejectedValue(new NavigationThrow('/login?next=%2Fbrand%2Fstart'));
      expect(await redirectOf(startBrand({}, form(FILLED)))).toBe('/login?next=%2Fbrand%2Fstart');
      expect(store.start).not.toHaveBeenCalled();
    });

    it('is the 404 while the brand book is off', async () => {
      session.mockRejectedValue(new NavigationThrow('not-found'));
      expect(await redirectOf(startBrand({}, form(FILLED)))).toBe('not-found');
    });

    it('keeps missing, wrong and oversized fields on the form with their messages', async () => {
      expect(await startBrand({}, form({}))).toEqual({ fields: START_PROBLEMS });
      expect(await startBrand({}, form({ ...FILLED, goal: 'x'.repeat(501), careerStage: 'Astronaut' }))).toEqual({
        fields: { goal: START_PROBLEMS.goal, careerStage: START_PROBLEMS.careerStage },
      });
      expect(await startBrand({}, 'not a form' as unknown as FormData)).toEqual({ fields: START_PROBLEMS });
      expect(store.start).not.toHaveBeenCalled();
    });

    it('says when the database refused or failed, logging only the failure', async () => {
      as(fakeBrandStore({ start: () => Promise.reject(new BrandError('signed_out', 'brand_start: 42501')) }));
      expect(await startBrand({}, form(FILLED))).toEqual({ error: BRAND_PROBLEM_MESSAGES.signed_out });
      expect(error).not.toHaveBeenCalled();
      as(fakeBrandStore({ start: () => Promise.reject(new Error('timeout')) }));
      expect(await startBrand({}, form(FILLED))).toEqual({ error: BRAND_PROBLEM_MESSAGES.failed });
      expect(error).toHaveBeenCalledWith('brand: start failed', 'timeout');
    });
  });

  describe('startTest', () => {
    it('opens the test’s session: a new take, a retake or the one in progress', async () => {
      expect(await redirectOf(startTest('archetypes'))).toBe(`/brand/tests/${SESSIONS.open}`);
      expect(session).toHaveBeenCalledWith('/brand/tests');
      expect(store.startTest).toHaveBeenCalledWith('archetypes');
    });

    it('refuses a key that isn’t one of the four tests', async () => {
      for (const key of ['mbti', '', 7, null, { key: 'archetypes' }])
        expect(await startTest(key)).toEqual({ error: BRAND_PROBLEM_MESSAGES.no_such_test });
      expect(store.startTest).not.toHaveBeenCalled();
    });

    it('sends a person without consent to the start page', async () => {
      as(fakeBrandStore({ startTest: () => Promise.reject(new BrandError('consent_required', 'hint')) }));
      expect(await redirectOf(startTest('values'))).toBe('/brand/start');
    });

    it('needs a session', async () => {
      session.mockRejectedValue(new NavigationThrow('/login?next=%2Fbrand%2Ftests'));
      expect(await redirectOf(startTest('values'))).toBe('/login?next=%2Fbrand%2Ftests');
      expect(store.startTest).not.toHaveBeenCalled();
    });

    it('says when the test isn’t there or the database failed', async () => {
      as(fakeBrandStore({ startTest: () => Promise.reject(new BrandError('no_such_test', 'P0002')) }));
      expect(await startTest('values')).toEqual({ error: BRAND_PROBLEM_MESSAGES.no_such_test });
      as(fakeBrandStore({ startTest: () => Promise.reject(new Error('down')) }));
      expect(await startTest('values')).toEqual({ error: BRAND_PROBLEM_MESSAGES.failed });
      expect(error).toHaveBeenCalledWith('brand: start test failed', 'down');
    });
  });

  describe('finishTest', () => {
    it('finishes a complete test and opens its result; only the id is sent, never a score', async () => {
      as(fakeBrandStore({ session: () => Promise.resolve(complete) }));
      expect(await redirectOf(finishTest(SESSIONS.open))).toBe(`/brand/tests/${SESSIONS.open}/results`);
      expect(session).toHaveBeenCalledWith(`/brand/tests/${SESSIONS.open}`);
    });

    it('refuses another person’s session, and an id that isn’t one', async () => {
      expect(await finishTest(OTHER)).toEqual({ error: BRAND_PROBLEM_MESSAGES.not_found });
      expect(await finishTest({ id: SESSIONS.open })).toEqual({ error: BRAND_PROBLEM_MESSAGES.not_found });
      expect(session).toHaveBeenLastCalledWith('/brand/tests');
      expect(store.completeTest).not.toHaveBeenCalled();
    });

    it('says what is left before it finishes', async () => {
      expect(await finishTest(SESSIONS.open)).toEqual({ error: BRAND_PROBLEM_MESSAGES.incomplete });
    });

    it('needs a session', async () => {
      session.mockRejectedValue(new NavigationThrow('/login?next=x'));
      expect(await redirectOf(finishTest(SESSIONS.open))).toBe('/login?next=x');
    });
  });
});
