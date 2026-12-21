'use server';
// The brand book's Server Actions (#541): starting with consent, beginning or retaking a test, and finishing one. Each
// checks the brand book's switch and the session again (a visitor goes to sign in and comes back; an account with an
// authenticator app acts only from a session that gave a code), takes only ids and the form's fields from the page, and
// never a score: the database scores a test when it is finished (ADR-0052). Answers are saved through the route
// handler `answers-route.ts`, which a page can still reach as it closes.
//
// The interview and the analyses (#542): starting the interview, saving an answer, finishing it, and making or
// updating one analysis. Each also takes the person's rate limit and runs one at a time per person and task; the
// brand AI is called only from here, through the gateway, which checks the session and the budget again. The coach
// (#546) asks one question the same way, its words its own (`domain/coach.ts`).
//
// And *Delete my brand data*, from the account page (#547, ADR-0050). It needs no switch, since only someone with brand
// data sees it, but it checks the session again too (`requireViewer`), then the typed word, before the database is
// asked; the database deletes the caller's rows only, in one transaction. Nothing here acts on X (ADR-0006).
//
// The five tests' reports in the brand AI's words (#636): writing a report's words when its page opens.
//
// The brand book (#543): creating it, making each section, putting it together, saving an edit, restoring a version
// and recording an export. Their work is in `book-actions.ts`; they are here because a page may call the server only
// through this file.
import { redirect } from 'next/navigation';
import { requireViewer } from '@/modules/auth/server/session';
import { type AnalysisMode, makeAnalysis } from '../application/analyses';
import {
  type CoachChatView,
  type CoachExchange,
  type CoachOverview,
  askCoach as askCoachCase,
  deleteChat,
  loadChat,
  loadXomoni,
} from '../application/coach';
import {
  answerInterview,
  finishInterview as finishInterviewCase,
  startInterview as startInterviewCase,
} from '../application/interview';
import { deleteBrandData } from '../application/my-data';
import { beginTest, finishTest as finishTestCase, startBrand as startBrandCase } from '../application/use-cases';
import type { AnalysisSummary } from '../domain/analyses';
import { isSessionId } from '../domain/answer-write';
import { coachProblemMessage } from '../domain/coach';
import type { TestsConsentState, WithdrawState } from '../domain/consent-v2';
import type { InterviewView } from '../domain/interview';
import { DELETE_MESSAGES } from '../domain/my-data';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem, isAiProblem } from '../domain/problems';
import { BRAND_ROUTES, resultsPath, testPath } from '../domain/routes';
import type { StartField } from '../domain/start';
import { requireBrandSession } from './access';
import { brandAi } from './ai';
import {
  createBrandBookWork,
  finishBrandBookWork,
  generateBookSectionWork,
  recordBookExportWork,
  restoreBookVersionWork,
  saveBrandBookWork,
} from './book-actions';
import { brandDataStore } from './brand-data';
import {
  type CloseRoundState,
  type RaterLinksState,
  type RevokeState,
  closeRaterRoundWork,
  makeRaterLinksWork,
  revokeRaterLinkWork,
} from './raters';
import { aiLimiter, brandOnce, coachLimiter, interviewLimiter } from './limits';
import { type NarrativeActionState, writeReportNarrativeWork } from './report-narrative';
import { withdrawConsentWork } from './consents-v2';
import {
  type TestV2ActionState,
  agreeToTestsV2Work,
  continueAdvancedWork,
  finishTestV2Work,
  openSectionV2Work,
  startTestV2Work,
  testsHomePath,
  testsV2Results,
} from './tests-v2';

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

/**
 * The message for `problem`, with the store's detail logged when it is an unexpected failure, and the brand AI's
 * failure kind when it is one of the AI's (never any text the person or the model wrote).
 */
function messageFor(problem: BrandProblem, action: string, detail?: string): string {
  if (problem === 'failed' || isAiProblem(problem)) console.error(`brand: ${action} failed`, detail);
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

/** What an interview or analysis action gets back when it didn't go on: the problem, and a message safe to show. */
export interface BrandActionState {
  readonly error?: string;
  /** Why, for the page to offer the right next step: *Try again* for the brand AI's, *Reload* for `stale`. */
  readonly problem?: BrandProblem;
}

/**
 * The refusal of an action, after the redirects a problem calls for: the start page, the tests (the five while they
 * are on, #635), the interview.
 */
function refusal(problem: BrandProblem, action: string, detail?: string): BrandActionState {
  if (problem === 'consent_required') redirect(BRAND_ROUTES.start);
  if (problem === 'tests_needed') redirect(testsHomePath());
  if (problem === 'interview_needed') redirect(BRAND_ROUTES.interview);
  return { error: messageFor(problem, action, detail), problem };
}

/** The interview's own: the store, the brand AI, the person's limit and one write at a time. */
const interviewDeps = (store: Awaited<ReturnType<typeof requireBrandSession>>['store'], ai: boolean) => ({
  store,
  ai: brandAi,
  allow: ai ? aiLimiter : interviewLimiter,
  once: brandOnce,
});

/**
 * Starts the person's interview once their tests are done (the five while they are on, whose results it reads, #635,
 * or the four): the brand AI's five to eight questions, stored. The interview already open, or a finished one with no
 * test retaken since, comes back as it is with no call; after a retake it is a new interview, the old one kept. Takes
 * nothing from the page.
 */
export async function startInterview(): Promise<BrandActionState & { interview?: InterviewView }> {
  const { viewer, store } = await requireBrandSession(BRAND_ROUTES.interview);
  const deps = { ...interviewDeps(store, true), results: await testsV2Results() };
  const result = await startInterviewCase(deps, viewer.id);
  if (!result.ok) return refusal(result.problem, 'start interview', result.detail);
  return { interview: result.value };
}

/**
 * Saves one answer of the person's latest interview, exactly as given: `{ interview, question, answer }`, the
 * interview's id, the question's place from 0 and the answer, at most 2,000 characters. The page reloads on `stale`.
 */
export async function saveInterviewAnswer(
  input: unknown,
): Promise<BrandActionState & { answered?: number; total?: number }> {
  const { viewer, store } = await requireBrandSession(BRAND_ROUTES.interview);
  const result = await answerInterview(interviewDeps(store, false), viewer.id, input);
  if (!result.ok) return refusal(result.problem, 'save interview answer', result.detail);
  return { answered: result.value.answered, total: result.value.total };
}

/** Finishes the person's latest interview (`interviewId`) once every question is answered, then opens the analyses. */
export async function finishInterview(interviewId: unknown): Promise<BrandActionState> {
  const { viewer, store } = await requireBrandSession(BRAND_ROUTES.interview);
  const result = await finishInterviewCase(interviewDeps(store, false), viewer.id, interviewId);
  if (!result.ok) return refusal(result.problem, 'finish interview', result.detail);
  redirect(BRAND_ROUTES.analyses);
}

/** Makes or updates one analysis, as {@link generateAnalysis} and {@link regenerateAnalysis} say. */
async function analysisAction(
  kind: unknown,
  mode: AnalysisMode,
): Promise<BrandActionState & { analysis?: AnalysisSummary }> {
  const { viewer, store } = await requireBrandSession(BRAND_ROUTES.analyses);
  const deps = {
    store,
    ai: brandAi,
    allow: aiLimiter,
    once: brandOnce,
    now: () => new Date(),
    results: await testsV2Results(),
  };
  const result = await makeAnalysis(deps, viewer.id, kind, mode);
  if (!result.ok) return refusal(result.problem, `${mode === 'first' ? 'make' : 'update'} analysis`, result.detail);
  return { analysis: result.value };
}

/**
 * Makes the person's analysis of `kind` (`archetype`, `personality` or `professional`) when they have none yet: on the
 * analyses page's first visit, and to try one again after it failed. One already there comes back with no call.
 */
export async function generateAnalysis(kind: unknown): Promise<BrandActionState & { analysis?: AnalysisSummary }> {
  return analysisAction(kind, 'first');
}

/**
 * *Update my analyses*: makes a new analysis of `kind` when the latest was built before a test or the interview was
 * retaken, keeping the old one. One already built from the latest takes and interview comes back with no call.
 */
export async function regenerateAnalysis(kind: unknown): Promise<BrandActionState & { analysis?: AnalysisSummary }> {
  return analysisAction(kind, 'update');
}

// ── Xomoni, the brand agent (#748), the brand coach's successor (#546) ──────────────────────────────

/** A coach problem said in the agent's own words, logged for the server when it is a fault, not the person's. */
function coachFailure(what: string, problem: BrandProblem, detail?: string): BrandActionState {
  if (problem === 'failed' || isAiProblem(problem)) console.error(`brand: ${what} failed`, detail);
  return { error: coachProblemMessage(problem), problem };
}

/** What Xomoni's window reads as it opens: whether the person can ask, their chats, the questions left, or a problem. */
export interface XomoniOverviewState extends BrandActionState {
  readonly overview?: CoachOverview;
}

/**
 * Xomoni's window as it opens (#748): whether the person agreed to the current consent (the window says where to start
 * before it), their chats newest first, the questions left today and the journey's next step.
 */
export async function xomoniOverview(): Promise<XomoniOverviewState> {
  const { store } = await requireBrandSession(BRAND_ROUTES.journey);
  const result = await loadXomoni(store, brandAi, await testsV2Results());
  return result.ok ? { overview: result.value } : coachFailure('xomoni overview', result.problem, result.detail);
}

/** One chat opened: the chat and its messages, or a problem. */
export interface XomoniChatState extends BrandActionState {
  readonly view?: CoachChatView;
}

/** Opens one of the person's chats (#748), `chatId` from the browser: its latest messages; `not_found` for anyone else's. */
export async function xomoniChat(chatId: unknown): Promise<XomoniChatState> {
  const { store } = await requireBrandSession(BRAND_ROUTES.journey);
  const result = await loadChat(store, brandAi, chatId);
  return result.ok ? { view: result.value } : coachFailure('xomoni chat', result.problem, result.detail);
}

/** What a question to the agent gets back: the chat, the question and its answer to show, or the problem. */
export interface CoachActionState extends BrandActionState {
  readonly exchange?: CoachExchange;
}

/**
 * Asks Xomoni `question` (#748, the coach's #546), exactly as typed, at most 2,000 characters, in the chat `chatId`
 * (one of the person's; null or left out starts a new chat with it): the gateway classifies it, answers it within the
 * brand domain with that chat's own messages as its memory, and checks the answer. Stored with the guardrail's verdict
 * once answered. Before consent, `consent_required`, which the window turns into the way to the start page. A failure
 * stores nothing and says what to do in the agent's own words, never the model's.
 */
export async function askXomoni(question: unknown, chatId: unknown = null): Promise<CoachActionState> {
  const { viewer, store } = await requireBrandSession(BRAND_ROUTES.journey);
  const deps = { store, ai: brandAi, allow: coachLimiter, once: brandOnce, results: await testsV2Results() };
  const result = await askCoachCase(deps, viewer.id, question, chatId);
  return result.ok ? { exchange: result.value } : coachFailure('ask xomoni', result.problem, result.detail);
}

/** What deleting a chat gets back: the chat's id, gone, or the problem. */
export interface XomoniDeleteState extends BrandActionState {
  readonly deleted?: string;
}

/** Deletes one of the person's chats and its messages (#748); `not_found` for anyone else's, or a chat already gone. */
export async function deleteXomoniChat(chatId: unknown): Promise<XomoniDeleteState> {
  const { store } = await requireBrandSession(BRAND_ROUTES.journey);
  const result = await deleteChat(store, chatId);
  return result.ok ? { deleted: result.value.id } : coachFailure('delete xomoni chat', result.problem, result.detail);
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

// ── Other people's view (#619) ───────────────────────────────────────────────────────────────

export type { CloseRoundState, RaterLinksState, RevokeState } from './raters';

/**
 * *Make links*: makes the person's links for raters from the form (`count`, `shownName`, `label-N`), each valid for 14
 * days, and hands back their tokens, the only time they leave the database. Before consent, the start page.
 */
export async function makeRaterLinks(form: FormData): Promise<RaterLinksState> {
  return makeRaterLinksWork(form);
}

/** *Revoke*: closes one of the person's links not answered (`linkId`), so it never takes an answer. */
export async function revokeRaterLink(linkId: unknown): Promise<RevokeState> {
  return revokeRaterLinkWork(linkId);
}

/**
 * *Close the round* (#637): ends every link of the person's open round still waiting, so the round takes no answer
 * again and its view, pooled, goes into the perception report once, with three answers or more.
 */
export async function closeRaterRound(): Promise<CloseRoundState> {
  return closeRaterRoundWork();
}

// ── The brand book (#543) ────────────────────────────────────────────────────────────────────

export type { BookActionState } from './book-actions';

/**
 * *Create my brand book*: starts the person's book and queues its twenty sections, once their analyses are made. The
 * book they already have comes back as it is, so a double click or a second tab never starts two. Takes nothing from
 * the page. Before the analyses, the step the person is on.
 */
export async function createBrandBook(): ReturnType<typeof createBrandBookWork> {
  return createBrandBookWork();
}

/**
 * Makes one section of the person's book with the brand AI, `{ book, section }`: the book's id and the section's key.
 * A done section comes back with no call, so a reload or a second tab never makes it twice; one being made elsewhere
 * is `busy`. A failure is kept on the section and comes back as a calm message.
 */
export async function generateBookSection(input: unknown): ReturnType<typeof generateBookSectionWork> {
  return generateBookSectionWork(input);
}

/** Puts the person's twenty sections together as their book's first version, once all are made; its id. */
export async function finishBrandBook(bookId: unknown): ReturnType<typeof finishBrandBookWork> {
  return finishBrandBookWork(bookId);
}

/**
 * Saves the person's edit: `{ book, base, title?, sections? }`, the book, the version the edit started from, the title
 * and the sections that changed, each checked by the blocks' rules (plain text, the limits). The sections make a new
 * version; an edit over a version saved meanwhile in another tab is refused as stale.
 */
export async function saveBrandBook(input: unknown): ReturnType<typeof saveBrandBookWork> {
  return saveBrandBookWork(input);
}

/** Restores one of the person's earlier versions as a new version, so nothing is lost; the version shown after it. */
export async function restoreBookVersion(versionId: unknown): ReturnType<typeof restoreBookVersionWork> {
  return restoreBookVersionWork(versionId);
}

/** Records that the person printed or saved their book as a PDF, which moves them to `book_edited`. */
export async function recordBookExport(bookId: unknown): ReturnType<typeof recordBookExportWork> {
  return recordBookExportWork(bookId);
}

// ── The five tests (#617) ─────────────────────────────────────────────────────────────────────────
// Their work is in `tests-v2.ts`, behind their own switch (`BRAND_TESTS_V2`) as well as the brand book's.

/** Starts one of the five tests (`key`) at basic, or picks up its take; then its page. */
export async function startTestV2(key: unknown): ReturnType<typeof startTestV2Work> {
  return startTestV2Work(key);
}

/** Finishes the level the take is at, once every question of it is answered; then the test's page, done. */
export async function finishTestV2(key: unknown, sessionId: unknown): ReturnType<typeof finishTestV2Work> {
  return finishTestV2Work(key, sessionId);
}

/** Continues a finished basic take to advanced, only with the paid level (#620); then the test's page. */
export async function continueTestV2Advanced(
  key: unknown,
  sessionId: unknown,
): ReturnType<typeof continueAdvancedWork> {
  return continueAdvancedWork(key, sessionId);
}

// ── The five tests' reports in the brand AI's words (#636) ───────────────────────────────────────
// Behind the five tests' switch and the session, like the results page that calls it when it opens.

/**
 * Writes the words of the person's report of the five test `key` at the level they finished, from its facts, or gives
 * back the kept ones that still fit; on a problem, the page keeps the report as it is.
 */
export async function writeReportNarrative(key: unknown): Promise<NarrativeActionState> {
  return writeReportNarrativeWork(key);
}

// ── The five tests' consents (#622) ──────────────────────────────────────────────────────────
// Agreeing to the five tests and opening an opt-in section are behind the five tests' switch; withdrawing, from the
// account page, needs only the session, so a consent can always be withdrawn.

/** Agrees to the five tests from their consent form (18 or over, and the consent), then their overview. */
export async function agreeToTestsV2(_state: TestsConsentState, form: FormData): Promise<TestsConsentState> {
  return agreeToTestsV2Work({ adult: form.get('adult'), agree: form.get('agree') });
}

/** Gives the mood checks' consent (when `moodAgreed`) and the opt-in section's, before the page opens it. */
export async function openSectionV2(
  testKey: unknown,
  sectionKey: unknown,
  moodAgreed: unknown,
): Promise<TestV2ActionState> {
  return openSectionV2Work(testKey, sectionKey, moodAgreed);
}

/** Withdraws one consent of the five tests, deleting what it covered. */
export async function withdrawConsent(scope: unknown): Promise<WithdrawState> {
  return withdrawConsentWork(scope);
}
