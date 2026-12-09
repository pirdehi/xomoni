import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE } from '@test/fakes/brand';
import { BASIC_ANSWERS, V2_KEY, V2_TAKE_ID, fakeTestsV2Deps, fakeTestsV2Store, v2Take } from '@test/fakes/brand-v2';
import { TESTS_V2_PROBLEM_MESSAGES } from '../application/tests-v2';
import { BRAND_PROBLEM_MESSAGES, LOAD_FAILED_MESSAGE } from '../domain/problems';
import {
  continueAdvancedWork,
  finishTestV2Work,
  requireTestsV2,
  requireTestsV2Sample,
  startTestV2Work,
  testV2PageData,
  testsV2Message,
  testsV2PageData,
  testsV2Results,
} from './tests-v2';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

/** Where `work` navigated: its destination, or `not-found`. */
async function navigated(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof NavigationThrow) return error.destination;
    throw error;
  }
  throw new Error('expected a navigation');
}

describe('the five tests’ access check (#617)', () => {
  it('answers the site’s 404 while the five tests or the brand book are off', async () => {
    expect(await navigated(requireTestsV2('/brand/tests/v2', fakeTestsV2Deps(undefined, { on: () => false })))).toBe(
      'not-found',
    );
    expect(
      await navigated(
        requireTestsV2('/brand/tests/v2', fakeTestsV2Deps(undefined, { active: () => Promise.resolve(false) })),
      ),
    ).toBe('not-found');
  });

  it('sends a visitor to sign in and back', async () => {
    const deps = fakeTestsV2Deps(undefined, {
      requireViewer: (to) => Promise.reject(new NavigationThrow(`/login?next=${to}`)),
    });
    expect(await navigated(requireTestsV2('/brand/tests/v2/values-why', deps))).toBe(
      '/login?next=/brand/tests/v2/values-why',
    );
  });

  it('shows the sample only while the sample or the tests are on', async () => {
    await expect(requireTestsV2Sample(fakeTestsV2Deps())).resolves.toBeUndefined();
    expect(await navigated(requireTestsV2Sample(fakeTestsV2Deps(undefined, { sample: () => false })))).toBe(
      'not-found',
    );
  });
});

describe('the pages’ data', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('reads the overview, and sends a person who hasn’t agreed to the start page', async () => {
    const page = await testsV2PageData(fakeTestsV2Deps());
    expect(page).toMatchObject({ ok: true, data: { access: 'active' } });
    const fresh = fakeTestsV2Deps(fakeTestsV2Store({ profile: () => Promise.resolve(null) }));
    expect(await navigated(testsV2PageData(fresh))).toBe('/brand/start');
  });

  it('reads one test, the not-found page for one that isn’t there, and says when it couldn’t read', async () => {
    expect(await testV2PageData(V2_KEY, fakeTestsV2Deps())).toMatchObject({ ok: true, data: { profile: PROFILE } });
    expect(await navigated(testV2PageData('archetypes', fakeTestsV2Deps()))).toBe('not-found');
    const down = fakeTestsV2Deps(fakeTestsV2Store({ myTest: () => Promise.reject(new Error('down')) }));
    expect(await testV2PageData(V2_KEY, down)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
  });
});

describe('the results reader for the brand book and the coach (#621)', () => {
  it('gives nothing while the five tests are off, and the store as the person while they are on', async () => {
    const store = fakeTestsV2Store();
    expect(await testsV2Results(fakeTestsV2Deps(store, { on: () => false }))).toBeUndefined();
    expect(await testsV2Results(fakeTestsV2Deps(store))).toBe(store);
  });
});

describe('the actions’ work', () => {
  it('starts a test and opens its page', async () => {
    expect(await redirectOf(startTestV2Work(V2_KEY, fakeTestsV2Deps()))).toBe('/brand/tests/v2/values-why');
  });

  it('sends a person without consent to the start page, and says when a test isn’t there', async () => {
    const fresh = fakeTestsV2Deps(fakeTestsV2Store({ profile: () => Promise.resolve(null) }));
    expect(await redirectOf(startTestV2Work(V2_KEY, fresh))).toBe('/brand/start');
    expect(await startTestV2Work('nope', fakeTestsV2Deps())).toEqual({
      error: BRAND_PROBLEM_MESSAGES.no_such_test,
      problem: 'no_such_test',
    });
  });

  it('finishes a level once complete, and says what is left otherwise', async () => {
    const done = fakeTestsV2Deps(fakeTestsV2Store({}, v2Take({ answers: BASIC_ANSWERS })));
    expect(await redirectOf(finishTestV2Work(V2_KEY, V2_TAKE_ID, done))).toBe('/brand/tests/v2/values-why');
    const open = fakeTestsV2Deps(fakeTestsV2Store({}, v2Take()));
    expect(await finishTestV2Work(V2_KEY, V2_TAKE_ID, open)).toMatchObject({ problem: 'incomplete' });
  });

  it('continues to advanced while the access port says active, and says when it doesn’t', async () => {
    const take = v2Take({ status: 'completed', answers: BASIC_ANSWERS });
    const refusing = fakeTestsV2Deps(fakeTestsV2Store({}, take), {
      access: { advancedAccess: () => Promise.resolve('none') },
    });
    expect(await continueAdvancedWork(V2_KEY, V2_TAKE_ID, refusing)).toEqual({
      error: TESTS_V2_PROBLEM_MESSAGES.advanced_locked,
      problem: 'advanced_locked',
    });
    const paid = fakeTestsV2Deps(fakeTestsV2Store({}, take), {
      access: { advancedAccess: () => Promise.resolve('active') },
    });
    expect(await redirectOf(continueAdvancedWork(V2_KEY, V2_TAKE_ID, paid))).toBe('/brand/tests/v2/values-why');
  });

  it('words each problem', () => {
    expect(testsV2Message('advanced_locked')).toBe(TESTS_V2_PROBLEM_MESSAGES.advanced_locked);
    expect(testsV2Message('failed')).toBe(BRAND_PROBLEM_MESSAGES.failed);
  });
});
