// The five tests' use cases (#617, ADR-0060): the overview with each test's progress per level, one test with the
// person's latest take, starting at basic, saving answers (all or none, each checked against its question in the order
// sent), finishing a level, and continuing to advanced when the access port says `active` (#620's port; payment comes
// last, so until it merges a stub opens it to everyone). Each returns its value or the problem to show; a store's
// failure becomes a problem here. The five tests' own consent comes before a take, and an opt-in section's answers
// need the mood checks' consent and the section's (#622, ADR-0063); the database checks both again.
// Nothing here computes or accepts a score: scoring is the server's, #618.
import {
  ANSWER_V2_PROBLEMS,
  type AnswerV2Problem,
  answerV2Problem,
  levelKeysV2,
  progressV2,
} from '../domain/answers-v2';
import { type AnswerChangesV2, parseAnswerWriteV2 } from '../domain/answer-write-v2';
import { isSessionId } from '../domain/answer-write';
import { type Level, isTestKey } from '../domain/instrument-v2';
import { BrandError, type BrandProblem } from '../domain/problems';
import type { ResultInputV2 } from '../domain/results-v2';
import {
  CONSENT_V2_PROBLEMS,
  type ConsentRecord,
  type ConsentScope,
  type ConsentV2Problem,
  consentProblemV2,
  hasCurrentConsentV2,
  sectionNeeded,
} from '../domain/consent-v2';
import {
  type AdvancedAccess,
  type MyTestV2,
  type TakeProgress,
  type TestV2Listing,
  takeProgress,
} from '../domain/session-v2';
import { type BrandProfile, hasCurrentConsent } from '../domain/start';
import type { RateLimiter } from './ports';

/** The paid level's port: #620 provides it; until then a stub that says `active` for everyone (no paywall). */
export interface AdvancedAccessPort {
  advancedAccess(userId: string): Promise<AdvancedAccess>;
}

/**
 * The five tests' consents, as the signed-in person (#622): every one they gave (`brand_my_consents`), giving one to
 * the words of a version (`brand_give_consent`, with the age confirmed), and withdrawing one, which deletes what it
 * covered (`brand_withdraw_consent`). A call that fails throws a `BrandError` or a `TestsV2Error` with its problem.
 */
export interface ConsentsV2Store {
  /** Every consent the person gave, newest first, ended ones too. */
  consents(): Promise<ConsentRecord[]>;
  /** Gives the consent of `scope` to the words of `version`, the person having confirmed they are 18 or over. */
  giveConsent(scope: ConsentScope, version: string): Promise<void>;
  /** Withdraws the active consent of `scope`; whether there was one. */
  withdrawConsent(scope: ConsentScope): Promise<boolean>;
}

/**
 * The five tests' data, as the signed-in person (#617): their profile, the active tests, one test with their latest
 * take, and the take's writes through the database's functions and the answers' table (Row Level Security and the
 * answers' trigger check each). A call that fails throws a `BrandError` with its problem.
 */
export interface TestsV2Store extends ConsentsV2Store {
  /** The person's profile, or null when they never started. */
  profile(): Promise<BrandProfile | null>;
  /** The active v2 tests, in the order they are taken (`brand_tests_v2`). */
  tests(): Promise<TestV2Listing[]>;
  /** One test as the person sees it, with their latest take (`brand_my_test_v2`); null when there is none. */
  myTest(key: string): Promise<MyTestV2 | null>;
  /** Starts the test at basic, or returns the take in progress; its id (`brand_start_test_v2`). */
  start(key: string): Promise<string>;
  /** Saves answers in a take in progress: a value is written, `null` clears it; cleared ones first. */
  saveAnswers(sessionId: string, answers: AnswerChangesV2): Promise<void>;
  /** Finishes the level the take is at (`brand_complete_test_v2`); the level finished. */
  complete(sessionId: string): Promise<Level>;
  /** Opens a finished basic take again at advanced (`brand_continue_advanced`). */
  continueAdvanced(sessionId: string): Promise<void>;
  /**
   * The person's latest take of the test with a finished level, with the test's full definition, for the results
   * (`brand_result_input_v2`, #621); null when no level of it is finished.
   */
  resultInput(key: string): Promise<ResultInputV2 | null>;
}

/**
 * What went wrong: one of the brand book's problems, the advanced level not open for this person, or a consent of the
 * five tests missing (#622).
 */
export type TestsV2Problem = BrandProblem | 'advanced_locked' | ConsentV2Problem;

/** The words for each problem of the five tests' own. */
export const TESTS_V2_PROBLEM_MESSAGES = {
  advanced_locked: 'The advanced level isn’t open on your account yet.',
  ...CONSENT_V2_PROBLEMS,
} as const;

/** Why a v2 use case didn't do its work. */
export interface TestsV2Failure {
  readonly ok: false;
  readonly problem: TestsV2Problem;
  /** The store's own words, for the server's logs only. */
  readonly detail?: string;
  /** Answers that don't fit their question, by key, with their messages. */
  readonly items?: Readonly<Record<string, string>>;
  /** After too many writes: how long until the next one is taken, in milliseconds. */
  readonly retryAfterMs?: number;
}

/** A v2 use case's value, or its failure. */
export type TestsV2Result<T> = { readonly ok: true; readonly value: T } | TestsV2Failure;

const ok = <T>(value: T): TestsV2Result<T> => ({ ok: true, value });
const refused = (problem: TestsV2Problem, more: Omit<TestsV2Failure, 'ok' | 'problem'> = {}): TestsV2Failure => ({
  ok: false,
  problem,
  ...more,
});

/** A failure of the v2 store, with the problem to show and, for an answer it refused, which one and why. */
export class TestsV2Error extends Error {
  readonly problem: TestsV2Problem;
  readonly itemKey: string | null;
  readonly answerProblem: AnswerV2Problem | null;

  constructor(problem: TestsV2Problem, detail: string, item?: { key: string | null; problem: AnswerV2Problem | null }) {
    super(detail);
    this.name = 'TestsV2Error';
    this.problem = problem;
    this.itemKey = item?.key ?? null;
    this.answerProblem = item?.problem ?? null;
  }
}

/** A store's failure as its problem: an answer it refused named by key, anything unexpected `failed`. */
async function guard<T>(work: () => Promise<TestsV2Result<T>>): Promise<TestsV2Result<T>> {
  try {
    return await work();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (error instanceof TestsV2Error) {
      if (error.problem === 'invalid_answer' && error.itemKey)
        return refused('invalid_answer', {
          detail,
          items: { [error.itemKey]: ANSWER_V2_PROBLEMS[error.answerProblem ?? 'bad_shape'] },
        });
      return refused(error.problem, { detail });
    }
    return refused(error instanceof BrandError ? error.problem : 'failed', { detail });
  }
}

/** One test on the overview: its listing, the person's take, its progress per level. */
export interface TestV2Card {
  readonly listing: TestV2Listing;
  readonly test: MyTestV2 | null;
  readonly progress: TakeProgress | null;
}

/** The overview: the profile, the consents, one card per active test, and whether the advanced level is open. */
export interface TestsV2Overview {
  readonly profile: BrandProfile | null;
  /** Every consent the person gave to the five tests (#622). */
  readonly consents: readonly ConsentRecord[];
  readonly cards: readonly TestV2Card[];
  readonly access: AdvancedAccess;
}

/** The overview of the five tests for `userId`. */
export async function loadTestsV2(
  store: TestsV2Store,
  access: AdvancedAccessPort,
  userId: string,
): Promise<TestsV2Result<TestsV2Overview>> {
  return guard(async () => {
    const [profile, consents, listings, level] = await Promise.all([
      store.profile(),
      store.consents(),
      store.tests(),
      access.advancedAccess(userId),
    ]);
    const tests = await Promise.all(listings.map((listing) => store.myTest(listing.key)));
    return ok({
      profile,
      consents,
      access: level,
      cards: listings.map((listing, index) => {
        const test = tests[index] ?? null;
        return { listing, test, progress: test ? takeProgress(test) : null };
      }),
    });
  });
}

/**
 * One test's page: the profile, the consents, the test with the person's take, whether advanced is open, and the next
 * test.
 */
export interface TestV2Page {
  readonly profile: BrandProfile | null;
  /** Every consent the person gave to the five tests (#622). */
  readonly consents: readonly ConsentRecord[];
  readonly test: MyTestV2 | null;
  readonly access: AdvancedAccess;
  /** The active test after this one in the order they are taken, for the done state's way on; null after the last. */
  readonly next: Pick<TestV2Listing, 'key' | 'title'> | null;
}

/** One of the five tests (`key`, untrusted) for `userId`; the test is null when there is no such test. */
export async function loadTestV2(
  store: TestsV2Store,
  access: AdvancedAccessPort,
  userId: string,
  key: string,
): Promise<TestsV2Result<TestV2Page>> {
  if (!isTestKey(key)) {
    return guard(async () => {
      const [profile, consents, level] = await Promise.all([
        store.profile(),
        store.consents(),
        access.advancedAccess(userId),
      ]);
      return ok({ profile, consents, test: null, access: level, next: null });
    });
  }
  return guard(async () => {
    const [profile, consents, test, level, listings] = await Promise.all([
      store.profile(),
      store.consents(),
      store.myTest(key),
      access.advancedAccess(userId),
      store.tests(),
    ]);
    const at = listings.findIndex((listing) => listing.key === key);
    const after = at >= 0 ? listings[at + 1] : undefined;
    return ok({ profile, consents, test, access: level, next: after ? { key: after.key, title: after.title } : null });
  });
}

/**
 * Starts one of the five tests (`key`, untrusted) at basic, or picks up its take in progress; the take's id. The brand
 * book's consent first, then the five tests' own to the current words.
 */
export async function beginTestV2(store: TestsV2Store, key: unknown): Promise<TestsV2Result<string>> {
  if (!isTestKey(key)) return refused('no_such_test');
  return guard(async () => {
    const [profile, consents] = await Promise.all([store.profile(), store.consents()]);
    if (!hasCurrentConsent(profile)) return refused('consent_required');
    if (!hasCurrentConsentV2(consents, 'tests')) return refused('tests_consent_required');
    return ok(await store.start(key));
  });
}

/** The person's take `sessionId` of `key`, in progress, or why not. */
async function openTake(
  store: TestsV2Store,
  key: string,
  sessionId: string,
): Promise<TestsV2Result<MyTestV2 & { take: NonNullable<MyTestV2['take']> }>> {
  const test = await store.myTest(key);
  // Another person's take, an old one or one that doesn't exist: the same, not found.
  if (!test?.take || test.take.id !== sessionId) return refused('not_found');
  if (test.take.status !== 'in_progress') return refused('finished');
  return ok({ ...test, take: test.take });
}

/**
 * Saves answers for `userId` from an untrusted body: the person's limit, then the write's shape, then the take (theirs,
 * their latest of that test, in progress), then each answer against its question, in the order sent, each seeing the
 * ones before it (a card moved and the ranking after it, a section's answers cleared and then left), and an opt-in
 * section's against the consents it needs (#622), read only when the write touches a section. Nothing is saved when
 * any answer doesn't fit. The database checks every answer again.
 */
export async function saveAnswersV2(
  deps: { readonly store: TestsV2Store; readonly allow: RateLimiter },
  userId: string,
  body: unknown,
): Promise<TestsV2Result<{ saved: number }>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  const write = parseAnswerWriteV2(body);
  if (!write) return refused('bad_input');
  return guard(async () => {
    const found = await openTake(deps.store, write.test, write.sessionId);
    if (!found.ok) return found;
    const { instrument, take } = found.value;
    const answers = new Map(Object.entries(take.answers));
    const entries = Object.entries(write.answers);
    const items: Record<string, string> = {};
    // Cleared first, as the store clears them first.
    const known = new Set(levelKeysV2(instrument, 'advanced'));
    for (const [key] of entries.filter(([, v]) => v === null)) {
      if (!known.has(key)) items[key] = ANSWER_V2_PROBLEMS.unknown_item;
      answers.delete(key);
    }
    for (const [key, value] of entries) {
      if (value === null) continue;
      const problem = answerV2Problem(instrument, take.level, Object.fromEntries(answers), key, value);
      if (problem) items[key] = ANSWER_V2_PROBLEMS[problem];
      else answers.set(key, value);
    }
    if (Object.keys(items).length > 0) return refused('invalid_answer', { items });
    const sensitive = entries.filter(([key, value]) => sectionNeeded(instrument, key, value) !== null);
    if (sensitive.length > 0) {
      const consents = await deps.store.consents();
      for (const [key, value] of sensitive) {
        const problem = consentProblemV2(instrument, consents, key, value);
        if (problem) return refused(problem, { items: { [key]: CONSENT_V2_PROBLEMS[problem] } });
      }
    }
    await deps.store.saveAnswers(write.sessionId, write.answers);
    return ok({ saved: entries.length });
  });
}

/**
 * Finishes the level a take is at (`sessionId` of `key`, untrusted) once every question of it is answered. A take
 * already finished counts as done.
 */
export async function finishLevelV2(
  store: TestsV2Store,
  key: unknown,
  sessionId: unknown,
): Promise<TestsV2Result<Level>> {
  if (!isTestKey(key) || !isSessionId(sessionId)) return refused('not_found');
  return guard(async () => {
    const test = await store.myTest(key);
    if (!test?.take || test.take.id !== sessionId) return refused('not_found');
    if (test.take.status === 'completed') return ok(test.take.level);
    if (!progressV2(test.instrument, test.take.level, test.take.answers).complete) return refused('incomplete');
    return ok(await store.complete(sessionId));
  });
}

/**
 * Continues a finished basic take (`sessionId` of `key`, untrusted) to advanced, for `userId`: only when the paid
 * level is open for them (`active`), and only once basic is finished. Already at advanced counts as done.
 */
export async function continueAdvancedV2(
  deps: { readonly store: TestsV2Store; readonly access: AdvancedAccessPort },
  userId: string,
  key: unknown,
  sessionId: unknown,
): Promise<TestsV2Result<null>> {
  if (!isTestKey(key) || !isSessionId(sessionId)) return refused('not_found');
  return guard(async () => {
    const test = await deps.store.myTest(key);
    if (!test?.take || test.take.id !== sessionId) return refused('not_found');
    if (test.take.level === 'advanced') return ok(null);
    if ((await deps.access.advancedAccess(userId)) !== 'active') return refused('advanced_locked');
    if (test.take.status !== 'completed') return refused('incomplete');
    await deps.store.continueAdvanced(sessionId);
    return ok(null);
  });
}
