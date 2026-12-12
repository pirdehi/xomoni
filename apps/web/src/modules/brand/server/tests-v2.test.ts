import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE } from '@test/fakes/brand';
import {
  BASIC_ANSWERS,
  V2_KEY,
  V2_TAKE_ID,
  fakeTestsV2Deps,
  fakeTestsV2Store,
  v2Consent,
  v2Take,
} from '@test/fakes/brand-v2';
import { CONSENT_V2_PROBLEMS, CONSENT_V2_VERSIONS, CONSENT_V2_WORDS } from '../domain/consent-v2';
import { TESTS_V2_PROBLEM_MESSAGES } from '../application/tests-v2';
import { BRAND_PROBLEM_MESSAGES, LOAD_FAILED_MESSAGE } from '../domain/problems';
import {
  agreeToTestsV2Work,
  continueAdvancedWork,
  finishTestV2Work,
  openSectionV2Work,
  requireTestsV2,
  requireTestsV2Sample,
  startTestV2Work,
  testV2PageData,
  testsV2Message,
  testsHomePath,
  testsV2PageData,
  testsV2Results,
  testsV2Switch,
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

describe('where the tests are, and the switch, for the brand pages (#635)', () => {
  it('sends a person to the five tests’ overview while they are on, and to the four’s otherwise', () => {
    expect(testsHomePath(fakeTestsV2Deps(undefined, { on: () => true }))).toBe('/brand/tests/v2');
    expect(testsHomePath(fakeTestsV2Deps(undefined, { on: () => false }))).toBe('/brand/tests');
    expect(testsHomePath(fakeTestsV2Deps(undefined, { on: () => false, sample: () => true }))).toBe('/brand/tests');
  });

  it('reads the switch as on, sample or off', () => {
    expect(testsV2Switch(fakeTestsV2Deps(undefined, { on: () => true, sample: () => true }))).toBe('on');
    expect(testsV2Switch(fakeTestsV2Deps(undefined, { on: () => false, sample: () => true }))).toBe('sample');
    expect(testsV2Switch(fakeTestsV2Deps(undefined, { on: () => false, sample: () => false }))).toBe('off');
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

describe('the five tests’ consents on the server (#622)', () => {
  it('reads the overview with the consents, so the page can ask for the five tests’ own', async () => {
    const deps = fakeTestsV2Deps(fakeTestsV2Store({ consents: () => Promise.resolve([]) }));
    expect(await testsV2PageData(deps)).toMatchObject({ ok: true, data: { consents: [] } });
  });

  it('sends a person to the overview from a test before they agreed to its current words', async () => {
    const none = fakeTestsV2Deps(fakeTestsV2Store({ consents: () => Promise.resolve([]) }));
    expect(await redirectOf(testV2PageData(V2_KEY, none))).toBe('/brand/tests/v2');
    const old = fakeTestsV2Deps(
      fakeTestsV2Store({ consents: () => Promise.resolve([v2Consent('tests', { version: 'old' })]) }),
    );
    expect(await redirectOf(testV2PageData(V2_KEY, old))).toBe('/brand/tests/v2');
    expect(await redirectOf(startTestV2Work(V2_KEY, none))).toBe('/brand/tests/v2');
  });

  it('records the five tests’ consent from the form, then opens the overview', async () => {
    const store = fakeTestsV2Store({ consents: () => Promise.resolve([]) });
    expect(await redirectOf(agreeToTestsV2Work({ adult: 'on', agree: 'on' }, fakeTestsV2Deps(store)))).toBe(
      '/brand/tests/v2',
    );
    expect(store.giveConsent).toHaveBeenCalledWith('tests', CONSENT_V2_VERSIONS.tests);
  });

  it('says which box is empty, and nothing is given', async () => {
    const store = fakeTestsV2Store();
    expect(await agreeToTestsV2Work({ adult: 'on' }, fakeTestsV2Deps(store))).toEqual({
      fields: { agree: CONSENT_V2_WORDS.problems.agree },
    });
    expect(store.giveConsent).not.toHaveBeenCalled();
  });

  it('refuses everything while the five tests are off, and a visitor goes to sign in', async () => {
    const off = fakeTestsV2Deps(undefined, { on: () => false });
    expect(await navigated(agreeToTestsV2Work({ adult: 'on', agree: 'on' }, off))).toBe('not-found');
    expect(await navigated(openSectionV2Work(V2_KEY, 'unlived', true, off))).toBe('not-found');
  });

  it('opens a section: the consents given, or the reason in words', async () => {
    const store = fakeTestsV2Store();
    expect(await openSectionV2Work(V2_KEY, 'unlived', true, fakeTestsV2Deps(store))).toEqual({});
    expect(store.giveConsent).toHaveBeenCalledTimes(2);
    expect(await openSectionV2Work(V2_KEY, 'unlived', false, fakeTestsV2Deps(fakeTestsV2Store()))).toEqual({
      error: CONSENT_V2_PROBLEMS.mood_consent_required,
      problem: 'mood_consent_required',
    });
  });

  it('words the consents’ problems', () => {
    expect(testsV2Message('section_consent_required')).toBe(CONSENT_V2_PROBLEMS.section_consent_required);
  });
});
