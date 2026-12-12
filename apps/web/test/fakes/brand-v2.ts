// The five tests' test data (#617): the synthetic sample test as the person sees it, takes of it at each level, the
// consents (#622), and a store whose every method is a `vi.fn` answering from them. Never the private content.
import { vi } from 'vitest';
import type { TestsV2Store } from '@/modules/brand/application/tests-v2';
import type { TestsV2Deps } from '@/modules/brand/server/tests-v2';
import type { AnswersV2 } from '@/modules/brand/domain/answers-v2';
import { type ConsentRecord, type ConsentScope, currentVersion } from '@/modules/brand/domain/consent-v2';
import { SAMPLE_PUBLIC_TEST } from '@/modules/brand/domain/sample-test-v2';
import { sampleResultInputV2 } from '@/modules/brand/domain/sample-results-v2';
import { type Level, TEST_KEYS, type TestKey } from '@/modules/brand/domain/instrument-v2';
import type { MyTestV2, TakeV2, TestV2Listing } from '@/modules/brand/domain/session-v2';
import { ADA_ID, PROFILE } from './brand';

/** The sample test's key: `values-why`. */
export const V2_KEY = SAMPLE_PUBLIC_TEST.key;

/** Ada's take of the sample test. */
export const V2_TAKE_ID = '00000000-0000-4000-c000-000000000617';

/** Every basic question of the sample answered (an optional choice left empty, a prompt skipped). */
export const BASIC_ANSWERS: AnswersV2 = {
  v01: 5,
  v02: 3,
  v03: 6,
  'l-work': { now: 3, later: 5 },
  'l-rest': { now: 'unknown', later: 4 },
  'w-now': ['bold'],
  fc1: { most: 'fc1-a', least: 'fc1-c' },
  'c-family': 'very',
  'c-mastery': 'some',
  'c-adventure': 'not',
  'c-calm': 'not',
  'value-cards': { order: ['c-family', 'c-mastery'] },
  'why-1': { skipped: true },
};

/** A take of the sample test. */
export function v2Take(patch: Partial<TakeV2> = {}): TakeV2 {
  return {
    id: V2_TAKE_ID,
    status: 'in_progress',
    level: 'basic',
    startedAt: '2026-12-07T09:00:00Z',
    completedAt: null,
    answers: {},
    ...patch,
  };
}

/** The sample test with `take` (none by default). */
export const myV2Test = (take: TakeV2 | null = null): MyTestV2 => ({ instrument: SAMPLE_PUBLIC_TEST, take });

/** The sample test as `brand_tests_v2` lists it. */
export const V2_LISTING: TestV2Listing = {
  key: V2_KEY,
  version: 1,
  title: SAMPLE_PUBLIC_TEST.title,
  intro: SAMPLE_PUBLIC_TEST.intro,
  minutes: { basic: 6, advanced: 15 },
  questions: { basic: 14, advanced: 24 },
};

/** A consent of `scope` to the current words, active unless `more` says otherwise (#622). */
export function v2Consent(scope: ConsentScope, more: Partial<ConsentRecord> = {}): ConsentRecord {
  return {
    id: `consent-${scope}`,
    scope,
    version: currentVersion(scope),
    adult: true,
    givenAt: '2026-12-08T09:00:00Z',
    endedAt: null,
    endReason: null,
    testTitle: null,
    sectionTitle: null,
    ...more,
  };
}

/** Ada's consents by default: the five tests', current. */
export const V2_CONSENTS: readonly ConsentRecord[] = [v2Consent('tests')];

/** A v2 store answering from the sample: one test, Ada's take as `take` (none by default). */
export function fakeTestsV2Store(overrides: Partial<TestsV2Store> = {}, take: TakeV2 | null = null) {
  return {
    profile: vi.fn<TestsV2Store['profile']>(() => Promise.resolve(PROFILE)),
    consents: vi.fn<TestsV2Store['consents']>(() => Promise.resolve([...V2_CONSENTS])),
    giveConsent: vi.fn<TestsV2Store['giveConsent']>(() => Promise.resolve()),
    withdrawConsent: vi.fn<TestsV2Store['withdrawConsent']>(() => Promise.resolve(true)),
    tests: vi.fn<TestsV2Store['tests']>(() => Promise.resolve([V2_LISTING])),
    myTest: vi.fn<TestsV2Store['myTest']>((key) => Promise.resolve(key === V2_KEY ? myV2Test(take) : null)),
    start: vi.fn<TestsV2Store['start']>(() => Promise.resolve(V2_TAKE_ID)),
    saveAnswers: vi.fn<TestsV2Store['saveAnswers']>(() => Promise.resolve()),
    complete: vi.fn<TestsV2Store['complete']>(() => Promise.resolve(take?.level ?? 'basic')),
    continueAdvanced: vi.fn<TestsV2Store['continueAdvanced']>(() => Promise.resolve()),
    resultInput: vi.fn<TestsV2Store['resultInput']>(() => Promise.resolve(null)),
    ...overrides,
  };
}

/** The five tests' request deps for a server test: on, Ada signed in, the store and access given. */
export function fakeTestsV2Deps(
  store: TestsV2Store = fakeTestsV2Store(),
  overrides: Partial<TestsV2Deps> = {},
): TestsV2Deps {
  return {
    active: () => Promise.resolve(true),
    on: () => true,
    sample: () => true,
    requireViewer: () => Promise.resolve({ id: ADA_ID }),
    currentViewer: () => Promise.resolve({ id: ADA_ID }),
    store: () => Promise.resolve(store),
    access: { advancedAccess: () => Promise.resolve('active') },
    ...overrides,
  };
}

/**
 * The five tests' results reader (#621) for the journey (#635): each of `keys` (all five by default) finished at
 * `level`, the sample's made-up take, and none of the others.
 */
export function fiveResults(level: Level = 'basic', keys: readonly TestKey[] = TEST_KEYS) {
  return {
    resultInput: vi.fn((key: string) =>
      Promise.resolve(keys.includes(key as TestKey) ? sampleResultInputV2(key as TestKey, level) : null),
    ),
  };
}
