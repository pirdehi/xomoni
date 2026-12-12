// The brand coach (#546): a conversation in which a person asks Xomoni's brand AI about their own brand, and only that
// (ADR-0051). Each question and its answer are kept in `brand_coach_messages`, insert-only, with the guardrail's verdict
// (`in_domain`): an answer outside the domain is the fixed refusal, never the model's words, and an answer that made a
// clinical statement is the gateway's safe fallback. This file holds the conversation's rules: the question's limit,
// how stored messages are shown, which of them go back to the brand AI as context (the history window), how the
// request is kept within the gateway's size cap, and how many questions are left today. Pure.
import { FOUR_TESTS, type JourneyTests, testsStepDone } from './journey';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem } from './problems';
import { isBrandStage, stageRank } from './stages';
import { charCount } from './text';

/** The coach's limits. */
export const COACH_LIMITS = {
  /** The longest question, in characters: the gateway's own cap on a coach question (`REQUEST_LIMITS.questionChars`). */
  questionChars: 2000,
  /**
   * The most earlier turns sent with a question as its context: the latest five questions with their answers. The
   * gateway takes 20; fewer keeps each request quick on the free model, and a person rarely refers further back.
   */
  historyTurns: 10,
  /** The longest turn the gateway takes in a history (`REQUEST_LIMITS.turnChars`); a longer one is cut. */
  turnChars: 4000,
  /** The gateway's cap on the person's data, history and question as JSON (`REQUEST_LIMITS.dataChars`). */
  dataChars: 150_000,
  /** The most messages a page shows: the latest hundred questions with their answers. */
  shownMessages: 200,
  /** What one question costs of the person's daily brand AI calls: the guardrail's classification, then the answer. */
  callsPerQuestion: 2,
} as const;

/** Who wrote a message: the person's question, or the coach's answer. */
export type CoachRole = 'user' | 'assistant';

/** One stored message, as `brand_coach_messages` keeps it. */
export interface CoachMessage {
  readonly id: string;
  readonly role: CoachRole;
  readonly content: string;
  /** The guardrail's verdict on the exchange: false for a question outside the brand domain; null where none was asked. */
  readonly inDomain: boolean | null;
  /** When it was stored, as the database gives it. */
  readonly createdAt: string;
}

/**
 * What a message is on the page: the person's question, the coach's answer, the fixed refusal for a question outside
 * the domain, or the safe fallback for an answer that made a clinical statement.
 */
export type CoachEntryKind = 'question' | 'answer' | 'refusal' | 'safety';

/** One message as the page shows it: plain text, never HTML. */
export interface CoachEntry {
  readonly id: string;
  readonly kind: CoachEntryKind;
  readonly text: string;
  /** When it was stored. */
  readonly at: string;
}

/** Messages in the order they were stored: by time, then by id, so two of the same time keep one order. */
export function inOrder(messages: readonly CoachMessage[]): CoachMessage[] {
  return [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** What a stored message is on the page, given the gateway's safe fallback (an answer stored as exactly that text). */
export function entryKindOf(message: CoachMessage, safeFallback: string): CoachEntryKind {
  if (message.role === 'user') return 'question';
  if (message.inDomain === false) return 'refusal';
  return message.content === safeFallback ? 'safety' : 'answer';
}

/** The person's messages as the page shows them, oldest first. */
export function coachEntries(messages: readonly CoachMessage[], safeFallback: string): CoachEntry[] {
  return inOrder(messages).map((message) => ({
    id: message.id,
    kind: entryKindOf(message, safeFallback),
    text: message.content,
    at: message.createdAt,
  }));
}

/** One earlier turn as the brand AI reads it (the gateway's `ChatTurn`). */
export interface CoachTurn {
  readonly role: CoachRole;
  readonly content: string;
}

/** `text` cut to at most `max` characters (code points), so a cut never splits an emoji. */
function cut(text: string, max: number): string {
  return charCount(text) <= max ? text : Array.from(text).slice(0, max).join('');
}

/**
 * The context a new question carries: the latest exchanges, each a question followed by its answer, at most
 * {@link COACH_LIMITS.historyTurns} turns, oldest first, each cut to {@link COACH_LIMITS.turnChars}. Left out:
 * - a question with no answer stored after it;
 * - every refused exchange (`in_domain` false), so a question outside the domain, or an attempt to change the coach's
 *   rules, never reaches the brand AI again as context;
 * - every exchange answered with the safe fallback, so a clinical thread isn't carried on.
 */
export function coachHistory(
  messages: readonly CoachMessage[],
  safeFallback: string,
  limit: number = COACH_LIMITS.historyTurns,
): CoachTurn[] {
  const exchanges: [CoachMessage, CoachMessage][] = [];
  let question: CoachMessage | null = null;
  for (const message of inOrder(messages)) {
    if (message.role === 'user') {
      question = message;
      continue;
    }
    if (question === null) continue;
    const kept =
      question.inDomain !== false && entryKindOf(message, safeFallback) === 'answer' && message.content.trim() !== '';
    if (kept) exchanges.push([question, message]);
    question = null;
  }
  const count = Math.max(0, Math.floor(limit / 2));
  return (count === 0 ? [] : exchanges.slice(-count)).flatMap(([asked, answered]) => [
    { role: 'user' as const, content: cut(asked.content, COACH_LIMITS.turnChars) },
    { role: 'assistant' as const, content: cut(answered.content, COACH_LIMITS.turnChars) },
  ]);
}

/** Why a question can't be asked: nothing written, too long, or not text at all. */
export type QuestionProblem = 'blank' | 'too_long' | 'not_text';

/**
 * Checks a question as the person typed it: text, not blank, at most {@link COACH_LIMITS.questionChars} characters.
 * It is kept exactly as given, never trimmed or cleaned: HTML in it is text, stored and shown as typed.
 */
export function checkQuestion(value: unknown): { ok: true; text: string } | { ok: false; problem: QuestionProblem } {
  if (typeof value !== 'string') return { ok: false, problem: 'not_text' };
  if (value.trim() === '') return { ok: false, problem: 'blank' };
  if (charCount(value) > COACH_LIMITS.questionChars) return { ok: false, problem: 'too_long' };
  return { ok: true, text: value };
}

/** How many questions `callsLeft` brand AI calls still pay for today; null when the calls left aren't known. */
export function questionsLeft(callsLeft: number | null): number | null {
  if (callsLeft === null || !Number.isFinite(callsLeft)) return null;
  return Math.max(0, Math.floor(callsLeft / COACH_LIMITS.callsPerQuestion));
}

/**
 * Where the person's journey goes next for better answers, by their stage: the tests before they are all done, the
 * interview before it is finished, the analyses before they are made; null once the analyses are there. The coach
 * answers at every stage; this only says that answers improve.
 */
export type CoachNextStep = 'tests' | 'interview' | 'analyses' | null;

/**
 * The {@link CoachNextStep} for a profile's stage (an unknown stage counts as the start), on the journey's tests
 * (`tests`, #680): the tests until the journey's rule says they are done (`testsStepDone`: the four first tests, or each
 * of the five with a finished level while they are on).
 */
export function coachNextStep(stage: string, tests: JourneyTests = FOUR_TESTS): CoachNextStep {
  const rank = isBrandStage(stage) ? stageRank(stage) : 0;
  if (!testsStepDone(stage, tests)) return 'tests';
  if (rank < stageRank('interviewed')) return 'interview';
  if (rank < stageRank('analysed')) return 'analyses';
  return null;
}

/** The parts of the person's data that may be shortened to fit: the book, the analyses, the interview. */
export interface TrimmableData {
  readonly book?: readonly unknown[];
  readonly analyses?: Readonly<Record<string, unknown>>;
  readonly interview?: readonly unknown[];
}

/** How long the request is as the gateway measures it: its envelope as JSON, in UTF-16 code units. */
function sizeOf(data: object, history: readonly CoachTurn[], question: string): number {
  return JSON.stringify({ ...data, history, question }).length;
}

/**
 * The person's data and the history, shortened until the request fits the gateway's cap ({@link
 * COACH_LIMITS.dataChars}), least needed first: the book's sections from the last, then the oldest exchanges, then the
 * analyses from the last, then the interview. The profile, the scores and the questionnaire's answers are always kept;
 * they are small. A request that fits is returned as it was.
 */
export function fitCoachRequest<D extends TrimmableData>(
  data: D,
  history: readonly CoachTurn[],
  question: string,
  max: number = COACH_LIMITS.dataChars,
): { data: D; history: CoachTurn[] } {
  let fitted: D = data;
  let turns = [...history];
  const fits = () => sizeOf(fitted, turns, question) <= max;

  while (!fits() && fitted.book !== undefined) {
    const { book, ...rest } = fitted;
    const shorter = book.slice(0, -1);
    fitted = (shorter.length > 0 ? { ...rest, book: shorter } : rest) as D;
  }
  while (!fits() && turns.length > 0) turns = turns.slice(2);
  while (!fits() && fitted.analyses !== undefined) {
    const { analyses, ...rest } = fitted;
    const kinds = Object.keys(analyses);
    const shorter = Object.fromEntries(kinds.slice(0, -1).map((kind) => [kind, analyses[kind]]));
    fitted = (kinds.length > 1 ? { ...rest, analyses: shorter } : rest) as D;
  }
  if (!fits() && fitted.interview !== undefined) {
    const { interview: _dropped, ...rest } = fitted;
    fitted = rest as D;
  }
  return { data: fitted, history: turns };
}

/**
 * The coach's own words for the problems a question can meet, where the brand book's general words would talk about
 * answers or saving: a blank or long question, a question asked while the last is being answered, asking too fast,
 * today's questions used, and a request that didn't get through.
 */
export const COACH_PROBLEM_MESSAGES: Readonly<Partial<Record<BrandProblem, string>>> = {
  blank_answer: 'Write your question first.',
  too_large: `Keep your question to ${COACH_LIMITS.questionChars.toLocaleString('en')} characters.`,
  bad_input: 'That question didn’t come through. Reload the page and ask again.',
  busy: 'The coach is still answering your last question. Wait a moment, then ask again.',
  rate_limited: 'You’re asking faster than the coach can answer. Wait a few seconds, then ask again.',
  ai_tomorrow: 'You’ve used today’s questions. Come back tomorrow; your conversation is kept.',
  failed: 'Your question didn’t get an answer just now. Try again in a moment; your question is still here.',
};

/** What the coach's page says for `problem`: the coach's own words, else the brand book's. */
export function coachProblemMessage(problem: BrandProblem): string {
  return COACH_PROBLEM_MESSAGES[problem] ?? BRAND_PROBLEM_MESSAGES[problem];
}
