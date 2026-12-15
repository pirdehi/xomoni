// The brand AI's tasks (#540), as a table: for each kind, the prompt it runs (keys fixed by the PRD's contract), the
// user message it sends, how many calls it needs at least, and how each call is made. Strategy, table-driven
// (ADR-0015 §3): a new task is a row, not a branch. Pure.
import type { BrandAiFailure } from './failures';
import type { Json, KnowledgeNote } from './prompt';

/**
 * The person's data, in the envelope the brand AI's prompts read (#538): their start-page profile, their scores by
 * instrument key and dimension, their professional answers and a few strongly rated test items, the interview, and
 * for book sections the analyses and the sections written so far, and the five tests' readings by test (`tests_v2`,
 * #621), for the tests the person finished a level of while they are on. Every field may be missing; the gateway adds
 * the knowledge notes (`knowledge`) itself.
 */
export type PersonData = {
  profile?: { [key: string]: Json };
  scores?: { [instrument: string]: { [dimension: string]: number } };
  tests_v2?: { [test: string]: Json };
  answers?: { professional?: { [key: string]: Json }; items?: { [key: string]: Json } };
  interview?: { question: string; answer: string }[];
  analyses?: { [kind: string]: Json };
  book?: Json[];
  /**
   * For a report's narrative (#636): the report's facts, each with its id, by section (`modules/brand`'s
   * `narrativeInput`). Nothing else of the person.
   */
  report?: Json;
};

/** One earlier turn of the coach's conversation, for context. */
export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** The three analyses (`brand_analyses.kind`). */
export const ANALYSIS_KINDS = ['archetype', 'personality', 'professional'] as const;

/** One of the three analyses. */
export type AnalysisKind = (typeof ANALYSIS_KINDS)[number];

/** The two levels of the five tests' reports, each with its own prompt (`report.basic`, `report.advanced`, #636). */
export const REPORT_LEVELS = ['basic', 'advanced'] as const;

/** A report's level. */
export type ReportLevel = (typeof REPORT_LEVELS)[number];

/**
 * One task for the brand AI:
 * - `section`: one section of the brand book (`book.<section>`), from the person's data;
 * - `analysis`: one of the three analyses (`analysis.<kind>`);
 * - `interview`: five to eight follow-up questions (`interview`);
 * - `coach`: an answer to the person's question about their brand (`coach`), behind the domain guardrail, with the
 *   conversation so far;
 * - `classify`: whether a free text is within the brand domain (`guardrail.classify`), for a page to check an
 *   interview answer or any other free text before it is kept;
 * - `report`: the narrative of one of the five tests' reports at its level (`report.<level>`, #636), from the report's
 *   facts in `data.report`; `test` names the test, for the knowledge it reads.
 */
export type BrandTaskRequest =
  | { kind: 'section'; section: string; data: PersonData }
  | { kind: 'analysis'; analysis: AnalysisKind; data: PersonData }
  | { kind: 'interview'; data: PersonData }
  | { kind: 'coach'; question: string; history?: ChatTurn[]; data: PersonData }
  | { kind: 'classify'; text: string; history?: ChatTurn[] }
  | { kind: 'report'; test: string; level: ReportLevel; data: PersonData };

/** The kind of a task. */
export type BrandTaskKind = BrandTaskRequest['kind'];

/** How one call to the model is made: its output budget, sampling, thinking, and time. */
export interface CallSettings {
  /** The longest answer, in tokens. */
  maxTokens: number;
  /** Sampling temperature in [0, 1], or null for no sampling at all (`do_sample: false`): the same answer each time. */
  temperature: number | null;
  /** Whether GLM's thinking mode is on. Off: the free tier is slow, one request at a time, and JSON needs no essay. */
  thinking: boolean;
  /** How long one try may take. */
  timeoutMs: number;
  /** How long the call may take in all, retries and waits included. */
  deadlineMs: number;
}

/** Each kind of call's settings. The guardrail's classification is short and deterministic. */
export const CALL_SETTINGS = {
  classify: { maxTokens: 300, temperature: null, thinking: false, timeoutMs: 20_000, deadlineMs: 45_000 },
  interview: { maxTokens: 2_000, temperature: 0.7, thinking: false, timeoutMs: 45_000, deadlineMs: 90_000 },
  coach: { maxTokens: 2_000, temperature: 0.7, thinking: false, timeoutMs: 45_000, deadlineMs: 90_000 },
  analysis: { maxTokens: 6_000, temperature: 0.7, thinking: false, timeoutMs: 60_000, deadlineMs: 120_000 },
  section: { maxTokens: 6_000, temperature: 0.7, thinking: false, timeoutMs: 60_000, deadlineMs: 120_000 },
  // A report's narrative keeps close to its facts: less sampling than the brand book's own writing.
  report: { maxTokens: 4_000, temperature: 0.4, thinking: false, timeoutMs: 60_000, deadlineMs: 120_000 },
} as const satisfies Record<BrandTaskKind, CallSettings>;

/**
 * The request size cap, checked before any call. The person's data as JSON (with the coach's history), in characters:
 * room for four tests, the interview, the analyses and the book's sections written so far, well inside the model's
 * context. A coach question, a text to classify, and the coach's history: at most 20 turns of at most 4,000 characters.
 */
export const REQUEST_LIMITS = {
  dataChars: 150_000,
  questionChars: 2_000,
  textChars: 4_000,
  historyTurns: 20,
  turnChars: 4_000,
} as const;

/** The default per-person daily budget of AI calls, unless `BRAND_AI_DAILY_CALLS` says otherwise. */
export const DEFAULT_DAILY_CALLS = 60;

/**
 * The fewest calls a task needs: one, except the coach, which classifies the question, then answers. A retry on an
 * unusable answer is one more, made only while the budget allows.
 */
export function callsNeeded(kind: BrandTaskKind): number {
  return kind === 'coach' ? 2 : 1;
}

/** A section key of the contract's form: lowercase words joined by hyphens (`plan-90`), at most 40 characters. */
export const SECTION_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A test's key of the same form (`values-why`), at most 40 characters: what a report's task names. */
export const TEST_KEY = SECTION_KEY;

/** The prompt key a task runs (`brand_prompts.key`). */
export function promptKeyOf(request: BrandTaskRequest): string {
  switch (request.kind) {
    case 'section':
      return `book.${request.section}`;
    case 'analysis':
      return `analysis.${request.analysis}`;
    case 'interview':
      return 'interview';
    case 'coach':
      return 'coach';
    case 'classify':
      return 'guardrail.classify';
    case 'report':
      return `report.${request.level}`;
  }
}

/** The guardrail's prompts. */
export const GUARDRAIL_PROMPTS = { classify: 'guardrail.classify', refusal: 'guardrail.refusal' } as const;

/**
 * The user message's object without the knowledge: the person's data, with the coach's history and question; for
 * the classifier, the text as `message` with the history, as its prompt reads them.
 */
function envelopeOf(request: BrandTaskRequest): { [key: string]: unknown } {
  switch (request.kind) {
    case 'coach':
      return { ...request.data, history: request.history ?? [], question: request.question };
    case 'classify':
      return { message: request.text, history: request.history ?? [] };
    case 'section':
    case 'analysis':
    case 'interview':
    case 'report':
      return { ...request.data };
  }
}

/**
 * The user message's one JSON object (#538's prompt input): the envelope, and the knowledge notes the gateway
 * retrieved as `knowledge` (none for the classifier). A `knowledge` field the caller sent is replaced.
 */
export function messageOf(request: BrandTaskRequest, knowledge: readonly KnowledgeNote[]): { [key: string]: unknown } {
  const envelope = envelopeOf(request);
  return request.kind === 'classify' ? envelope : { ...envelope, knowledge };
}

/** Characters of a string, as a person counts them (code points). */
const length = (text: string) => Array.from(text).length;

/** Why a coach's history can't be sent, or null when it can. */
function checkHistory(history: readonly ChatTurn[] | undefined): BrandAiFailure | null {
  const turns: unknown = history;
  if (turns === undefined) return null;
  if (!Array.isArray(turns)) return { kind: 'bad_request', problem: 'history is not a list' };
  if (turns.length > REQUEST_LIMITS.historyTurns)
    return { kind: 'too_large', size: turns.length, limit: REQUEST_LIMITS.historyTurns };
  for (const turn of turns as unknown[]) {
    const value: unknown = turn;
    const entry = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    if ((entry.role !== 'user' && entry.role !== 'assistant') || typeof entry.content !== 'string')
      return { kind: 'bad_request', problem: 'a history turn is not one' };
    if (length(entry.content) > REQUEST_LIMITS.turnChars)
      return { kind: 'too_large', size: length(entry.content), limit: REQUEST_LIMITS.turnChars };
  }
  return null;
}

/**
 * Whether a task may run, before any call: a section key of the contract's form or a known analysis, text that isn't
 * empty, data that is a JSON object, a history of turns, and everything within the size cap. Null when it may. The
 * types say most of this already; the check holds for a caller whose values came from a form or the database.
 */
export function checkRequest(request: BrandTaskRequest): BrandAiFailure | null {
  switch (request.kind) {
    case 'section':
      if (request.section.length > 40 || !SECTION_KEY.test(request.section))
        return { kind: 'bad_request', problem: 'not a section key' };
      break;
    case 'analysis':
      if (!(ANALYSIS_KINDS as readonly string[]).includes(request.analysis))
        return { kind: 'bad_request', problem: 'not an analysis' };
      break;
    case 'coach': {
      if (!request.question.trim()) return { kind: 'bad_request', problem: 'no question' };
      if (length(request.question) > REQUEST_LIMITS.questionChars)
        return { kind: 'too_large', size: length(request.question), limit: REQUEST_LIMITS.questionChars };
      const history = checkHistory(request.history);
      if (history) return history;
      break;
    }
    case 'classify': {
      if (!request.text.trim()) return { kind: 'bad_request', problem: 'no text' };
      if (length(request.text) > REQUEST_LIMITS.textChars)
        return { kind: 'too_large', size: length(request.text), limit: REQUEST_LIMITS.textChars };
      return checkHistory(request.history);
    }
    case 'report':
      if (request.test.length > 40 || !TEST_KEY.test(request.test))
        return { kind: 'bad_request', problem: 'not a test key' };
      if (!(REPORT_LEVELS as readonly string[]).includes(request.level))
        return { kind: 'bad_request', problem: 'not a level' };
      break;
    case 'interview':
      break;
  }
  const data: unknown = request.data;
  if (typeof data !== 'object' || data === null || Array.isArray(data))
    return { kind: 'bad_request', problem: 'data is not an object' };
  let json: string;
  try {
    json = JSON.stringify(envelopeOf(request));
  } catch {
    // A cycle or a BigInt: not JSON.
    return { kind: 'bad_request', problem: 'data is not JSON' };
  }
  if (json.length > REQUEST_LIMITS.dataChars)
    return { kind: 'too_large', size: json.length, limit: REQUEST_LIMITS.dataChars };
  return null;
}
