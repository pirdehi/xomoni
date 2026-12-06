// The brand book's start and tests (#541), as use cases on the brand store: starting with consent, beginning or
// retaking a test, saving answers, finishing a test, and reading the overview, a session and a result. Each returns its
// outcome or the problem to show; the store's failures become problems here, never thrown at a page. Scores always
// come from the database: nothing here computes, accepts or forwards a score from the browser (ADR-0052).
import { ANSWER_PROBLEMS, answerProblem } from '../domain/answers';
import { type AnswerChanges, isSessionId, parseAnswerWrite } from '../domain/answer-write';
import { type TestCard, type TestRecord, previousTake, testCards } from '../domain/history';
import { INSTRUMENT_KEYS } from '../domain/instrument';
import { type AccountDates, isNewAccount, landingFor } from '../domain/landing';
import { BrandError, type BrandProblem, problemOf } from '../domain/problems';
import { progress } from '../domain/scoring';
import type { TestSession } from '../domain/session';
import { BRAND_CONSENT_VERSION, type BrandProfile, type StartField, readStart } from '../domain/start';
import type { BrandStore, RateLimiter } from './ports';

/** Why a use case didn't do its work, with what the page needs to say so. */
export interface BrandFailure {
  readonly ok: false;
  readonly problem: BrandProblem;
  /** The database's or the store's own words, for the server's logs only. */
  readonly detail?: string;
  /** The start form's wrong fields, with their messages. */
  readonly fields?: Partial<Record<StartField, string>>;
  /** Answers that don't fit their question, by item key, with their messages. */
  readonly items?: Readonly<Record<string, string>>;
  /** After too many writes: how long until the next one is taken, in milliseconds. */
  readonly retryAfterMs?: number;
}

/** What a use case did: its value, or a {@link BrandFailure}. */
export type BrandResult<T = null> = { readonly ok: true; readonly value: T } | BrandFailure;

/** A use case's value. */
export const ok = <T>(value: T): BrandResult<T> => ({ ok: true, value });

/** A use case's refusal with its problem, and what the page or the logs need with it. */
export const refused = (problem: BrandProblem, more: Omit<BrandFailure, 'ok' | 'problem'> = {}): BrandFailure => ({
  ok: false,
  problem,
  ...more,
});

/** Runs `work`, turning anything the store threw into its problem (the interview's and analyses' use cases too). */
export async function guard<T>(work: () => Promise<BrandResult<T>>): Promise<BrandResult<T>> {
  try {
    return await work();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (error instanceof BrandError && error.problem === 'invalid_answer' && error.itemKey)
      return refused('invalid_answer', {
        detail,
        items: { [error.itemKey]: ANSWER_PROBLEMS[error.answerProblem ?? 'unknown_item'] },
      });
    return refused(problemOf(error), { detail });
  }
}

/**
 * Starts the brand book: checks the start form's fields (`fields`, as the form sent them) and records the goal, role,
 * career stage and the consent to the version the page shows ({@link BRAND_CONSENT_VERSION}). Again later, it updates
 * them and records the consent again; the stage never goes back.
 */
export async function startBrand(store: BrandStore, fields: Readonly<Record<string, unknown>>): Promise<BrandResult> {
  const check = readStart(fields);
  if (!check.ok) return refused('bad_input', { fields: check.fields });
  return guard(async () => {
    await store.start(check.input, BRAND_CONSENT_VERSION);
    return ok(null);
  });
}

/**
 * Begins one of the four tests (`key`, untrusted), or picks up the take of it in progress: the session's id. After a
 * finished take, it is a retake, a new session, so the earlier result stays. The database refuses without consent.
 */
export async function beginTest(store: BrandStore, key: unknown): Promise<BrandResult<string>> {
  if (typeof key !== 'string' || !(INSTRUMENT_KEYS as readonly string[]).includes(key)) return refused('no_such_test');
  return guard(async () => ok(await store.startTest(key)));
}

/** Whether `itemKey` is one of the instrument's items. */
const hasItem = (session: TestSession, itemKey: string) =>
  session.instrument.items.some((item) => item.key === itemKey);

/** Each answer that doesn't fit its question, by item key, with its message; empty when all fit. */
function answerProblems(session: TestSession, answers: AnswerChanges): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const [itemKey, value] of Object.entries(answers)) {
    const problem =
      value === null
        ? hasItem(session, itemKey)
          ? null
          : 'unknown_item'
        : answerProblem(session.instrument, itemKey, value);
    if (problem) problems[itemKey] = ANSWER_PROBLEMS[problem];
  }
  return problems;
}

/**
 * Saves answers for the person `userId`, from an untrusted request body (`body`, parsed JSON): at most `allow`'s writes
 * a minute, then the write's shape, then the session, which must be theirs (another person's is `not_found`, as one
 * that doesn't exist) and in progress, then each answer against its question. Nothing is saved when any answer doesn't
 * fit. The database's trigger checks every answer again.
 */
export async function saveAnswers(
  deps: { readonly store: BrandStore; readonly allow: RateLimiter },
  userId: string,
  body: unknown,
): Promise<BrandResult<{ saved: number }>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  const write = parseAnswerWrite(body);
  if (!write) return refused('bad_input');
  return guard(async () => {
    const session = await deps.store.session(write.sessionId);
    if (!session) return refused('not_found');
    if (session.status !== 'in_progress') return refused('finished');
    const items = answerProblems(session, write.answers);
    if (Object.keys(items).length > 0) return refused('invalid_answer', { items });
    await deps.store.saveAnswers(write.sessionId, write.answers);
    return ok({ saved: Object.keys(write.answers).length });
  });
}

/**
 * Finishes one of the person's tests (`sessionId`, untrusted) once every question is answered; the database scores it.
 * A take already finished is left as it is and counts as done, so a second press goes to the same results.
 */
export async function finishTest(store: BrandStore, sessionId: unknown): Promise<BrandResult<string>> {
  if (!isSessionId(sessionId)) return refused('not_found');
  return guard(async () => {
    const session = await store.session(sessionId);
    if (!session) return refused('not_found');
    if (session.status === 'completed') return ok(sessionId);
    if (!progress(session.instrument, session.answers).complete) return refused('incomplete');
    await store.completeTest(sessionId);
    return ok(sessionId);
  });
}

/** The person's profile, or null when they never started. */
export async function loadProfile(store: BrandStore): Promise<BrandResult<BrandProfile | null>> {
  return guard(async () => ok(await store.profile()));
}

/** What the tests' overview shows: the profile and one card per active test, in order. */
export interface Overview {
  readonly profile: BrandProfile | null;
  readonly cards: readonly TestCard[];
}

/** The tests' overview: the profile, the active tests and every take of them. */
export async function loadOverview(store: BrandStore): Promise<BrandResult<Overview>> {
  return guard(async () => {
    const [profile, instruments, records] = await Promise.all([
      store.profile(),
      store.activeInstruments(),
      store.tests(),
    ]);
    return ok({ profile, cards: testCards(instruments, records) });
  });
}

/** One of the person's sessions (`sessionId`, untrusted), with their profile; the session is null when it isn't theirs. */
export async function loadSession(
  store: BrandStore,
  sessionId: string,
): Promise<BrandResult<{ profile: BrandProfile | null; session: TestSession | null }>> {
  return guard(async () => {
    const [profile, session] = await Promise.all([
      store.profile(),
      isSessionId(sessionId) ? store.session(sessionId) : null,
    ]);
    return ok({ profile, session });
  });
}

/** A finished take with the take of the same test before it, for its changes; the session is null when it isn't theirs. */
export interface ResultView {
  readonly session: TestSession | null;
  readonly previous: TestRecord | null;
}

/** One of the person's results (`sessionId`, untrusted) and the take before it. */
export async function loadResult(store: BrandStore, sessionId: string): Promise<BrandResult<ResultView>> {
  if (!isSessionId(sessionId)) return ok<ResultView>({ session: null, previous: null });
  return guard<ResultView>(async () => {
    const [session, records] = await Promise.all([store.session(sessionId), store.tests()]);
    if (!session) return ok({ session: null, previous: null });
    const previous = previousTake(records, {
      id: session.id,
      key: session.instrument.key,
      completedAt: session.completedAt,
    });
    return ok({ session, previous });
  });
}

/** Where a sign-in lands (#544, #565), and why the brand book's part of it didn't happen, if it didn't. */
export interface Landing {
  /** A same-site path. */
  readonly to: string;
  /** The profile couldn't be read, or `signed_up` couldn't be recorded: the person lands all the same. */
  readonly failure?: BrandFailure;
}

/**
 * Where a sign-in lands, with the brand book on (#565): `next` is a same-site path already checked, `account` the
 * signed-in account's dates and `now` the time in milliseconds. Every account goes home, the brand roadmap, unless it
 * asked for another page (`landingFor`), new or not, at any stage. A new account (`isNewAccount`: no brand profile, its
 * email confirmed just now) is first recorded as signed up, which makes its profile, so this happens once (#544).
 * Nothing here stops a landing: an unreadable profile or a failed recording is said, and the person lands all the same.
 */
export async function landAfterSignIn(
  store: BrandStore,
  account: AccountDates,
  next: string,
  now: number,
): Promise<Landing> {
  const to = landingFor(next);
  const read = await loadProfile(store);
  if (!read.ok) return { to, failure: read };
  if (!isNewAccount(account, read.value, now)) return { to };
  const recorded = await guard(async () => {
    await store.recordSignedUp();
    return ok(null);
  });
  return recorded.ok ? { to } : { to, failure: recorded };
}
