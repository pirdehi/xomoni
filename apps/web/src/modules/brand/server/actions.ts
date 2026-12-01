'use server';
// The brand book's Server Actions (#541): starting with consent, beginning or retaking a test, and finishing one. Each
// checks the brand book's switch and the session again (a visitor goes to sign in and comes back; an account with an
// authenticator app acts only from a session that gave a code), takes only ids and the form's fields from the page, and
// never a score: the database scores a test when it is finished (ADR-0052). Answers are saved through the route
// handler `answers-route.ts`, which a page can still reach as it closes.
//
// And *Delete my brand data*, from the account page (#547, ADR-0050). It needs no switch, since only someone with brand
// data sees it, but it checks the session again too (`requireViewer`), then the typed word, before the database is
// asked; the database deletes the caller's rows only, in one transaction. Nothing here acts on X (ADR-0006).
import { redirect } from 'next/navigation';
import { requireViewer } from '@/modules/auth/server/session';
import { deleteBrandData } from '../application/my-data';
import { beginTest, finishTest as finishTestCase, startBrand as startBrandCase } from '../application/use-cases';
import { isSessionId } from '../domain/answer-write';
import { DELETE_MESSAGES } from '../domain/my-data';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem } from '../domain/problems';
import { BRAND_ROUTES, resultsPath, testPath } from '../domain/routes';
import type { StartField } from '../domain/start';
import { requireBrandSession } from './access';
import { brandDataStore } from './brand-data';

/** What the start form gets back when it didn't go on: each wrong field's message, or a message for the whole form. */
export interface StartFormState {
  /** A message safe to show to the person. */
  readonly error?: string;
  /** The wrong fields, with their messages. */
  readonly fields?: Partial<Record<StartField, string>>;
}

/** What a test's button gets back when it didn't go on: a message safe to show. */
export interface TestActionState {
  readonly error?: string;
}

/** The message for `problem`, with the store's detail logged when it is an unexpected failure. */
function messageFor(problem: BrandProblem, action: string, detail?: string): string {
  if (problem === 'failed') console.error(`brand: ${action} failed`, detail);
  return BRAND_PROBLEM_MESSAGES[problem];
}

/** The fields of a form, or none when what came isn't a form. */
const fieldsOf = (form: unknown): Record<string, unknown> =>
  form instanceof FormData ? Object.fromEntries(form.entries()) : {};

/**
 * The start form: the goal, role and career stage, the age and the consent. Recorded with the consent's version, then
 * on to the tests; a wrong field stays on the form with its message.
 */
export async function startBrand(_previous: StartFormState, form: FormData): Promise<StartFormState> {
  const { store } = await requireBrandSession(BRAND_ROUTES.start);
  const result = await startBrandCase(store, fieldsOf(form));
  if (!result.ok) {
    if (result.fields) return { fields: result.fields };
    return { error: messageFor(result.problem, 'start', result.detail) };
  }
  redirect(BRAND_ROUTES.tests);
}

/**
 * Begins the test `key` (`archetypes`, `big-five`, `values` or `professional`), picks up its take in progress, or
 * retakes it once finished (a new session; the earlier result stays), then opens it. Without consent, the start page.
 */
export async function startTest(key: unknown): Promise<TestActionState> {
  const { store } = await requireBrandSession(BRAND_ROUTES.tests);
  const result = await beginTest(store, key);
  if (!result.ok) {
    if (result.problem === 'consent_required') redirect(BRAND_ROUTES.start);
    return { error: messageFor(result.problem, 'start test', result.detail) };
  }
  redirect(testPath(result.value));
}

/**
 * Finishes the test in progress `sessionId` once every question is answered, then opens its result. The database
 * scores it; nothing the page sends but the id is used.
 */
export async function finishTest(sessionId: unknown): Promise<TestActionState> {
  const { store } = await requireBrandSession(isSessionId(sessionId) ? testPath(sessionId) : BRAND_ROUTES.tests);
  const result = await finishTestCase(store, sessionId);
  if (!result.ok) return { error: messageFor(result.problem, 'finish test', result.detail) };
  redirect(resultsPath(result.value));
}

/** What the deletion hands back to the account page's card: done, or a message safe to show. */
export interface BrandDataActionState {
  /** The brand data is gone. */
  deleted?: boolean;
  /** Why nothing was deleted. */
  error?: string;
}

/** Deletes all of the signed-in person's brand data, when the form's `confirm` field is exactly `delete`. */
export async function deleteMyBrandData(form: FormData): Promise<BrandDataActionState> {
  await requireViewer('/account');
  const outcome = await deleteBrandData(await brandDataStore(), form.get('confirm'));
  return outcome.ok ? { deleted: true } : { error: DELETE_MESSAGES[outcome.problem] };
}
