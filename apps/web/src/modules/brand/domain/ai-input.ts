// What the brand AI is told about a person (#542): only what the task needs, in the envelope its prompts read (#538's
// prompt input). The interview gets the person's goal, role and career stage from the start page, the latest score of
// each dimension of each Likert test, and the professional questionnaire's answers; each analysis gets the same and the
// interview. The coach (#546) gets what the person has so far of the same, with the latest analysis of each kind and
// the brand book's current version. The brand book's sections and the coach also get the five tests' readings (#621,
// `results-ai-v2.ts`) for the tests the person finished, and, while the five tests are on, the interview and the
// analyses too (#635). Never the person's name, email or anything of their account,
// and nothing of X.
// Built field by field, so a field added to a profile or a session later never reaches the AI by accident. Pure.
import { ANALYSIS_KINDS, type AnalysisKind, parseAnalysisContent } from './analyses';
import type { Answers, AnswerValue } from './answers';
import type { Block } from './blocks';
import { readBook } from './display';
import { type TestRecord, displayScore } from './history';
import { INSTRUMENT_KEYS, type InstrumentKey } from './instrument';
import { type Interview, interviewPairs } from './interview';
import type { TestsV2Input } from './results-ai-v2';
import { isLikertScores } from './session';
import type { BrandProfile } from './start';

/** The person's data as the brand AI's prompts read it: the fields of #538's envelope this task uses. */
export interface PromptInput {
  /** From the start page: what they want from their brand, what they do, and where they are in their career. */
  readonly profile: { readonly goal?: string; readonly role?: string; readonly career_stage?: string };
  /** The latest scores, by test, then dimension, each a whole number from 0 to 100 as the person's results show it. */
  readonly scores: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** The professional questionnaire's answers, by question key, as given. */
  readonly answers: { readonly professional: Readonly<Record<string, AnswerValue>> };
  /** The interview's questions and answers, for the analyses. */
  readonly interview?: readonly { readonly question: string; readonly answer: string }[];
  /**
   * The five tests' readings (#621), by test, for the tests the person finished a level of: where the brand book's
   * sections and the coach read the new results beside the four tests' scores.
   */
  readonly tests_v2?: TestsV2Input;
}

/** The latest finished take of each of the four tests that has one. */
export type LatestTakes = Partial<Record<InstrumentKey, TestRecord>>;

/** The newest of two finished takes. */
const newer = (a: TestRecord, b: TestRecord) => ((b.completedAt ?? '') > (a.completedAt ?? '') ? b : a);

/** The latest finished take of each test, from every take of every test (one in progress doesn't count). */
export function latestTakes(records: readonly TestRecord[]): LatestTakes {
  const latest: LatestTakes = {};
  for (const record of records) {
    if (record.status !== 'completed' || !(INSTRUMENT_KEYS as readonly string[]).includes(record.key)) continue;
    const key = record.key as InstrumentKey;
    const held = latest[key];
    latest[key] = held ? newer(held, record) : record;
  }
  return latest;
}

/** Whether each of the four tests has a finished take. */
export function allFourTaken(takes: LatestTakes): takes is Record<InstrumentKey, TestRecord> {
  return INSTRUMENT_KEYS.every((key) => takes[key] !== undefined);
}

/** When each of the latest takes was finished, for a retake's check. */
export function takenAt(takes: LatestTakes): (string | null)[] {
  return INSTRUMENT_KEYS.map((key) => takes[key]?.completedAt ?? null);
}

/** The session of each of the latest takes, by test: what an analysis is built from (all four, or those taken). */
export function sessionsOf(takes: LatestTakes): Partial<Record<InstrumentKey, string>> {
  const sessions: Partial<Record<InstrumentKey, string>> = {};
  for (const key of INSTRUMENT_KEYS) {
    const take = takes[key];
    if (take) sessions[key] = take.id;
  }
  return sessions;
}

/** A text worth sending: one with something in it. */
const filled = (text: string | null): text is string => text !== null && text.trim() !== '';

/** The start page's three answers, and nothing else of the profile. */
function profileOf(profile: BrandProfile): PromptInput['profile'] {
  return {
    ...(filled(profile.goal) ? { goal: profile.goal } : {}),
    ...(filled(profile.role) ? { role: profile.role } : {}),
    ...(filled(profile.careerStage) ? { career_stage: profile.careerStage } : {}),
  };
}

/** Each Likert test's latest scores as whole numbers; a questionnaire, or a test not taken yet, is left out. */
function scoresOf(takes: LatestTakes): PromptInput['scores'] {
  const scores: Record<string, Record<string, number>> = {};
  for (const key of INSTRUMENT_KEYS) {
    const take = takes[key];
    if (!take || !isLikertScores(take.scores)) continue;
    scores[key] = Object.fromEntries(
      Object.entries(take.scores.dimensions).map(([dimension, score]) => [dimension, displayScore(score)]),
    );
  }
  return scores;
}

/** The questionnaire's answers, as given; an empty text or no option chosen is left out. */
function professionalOf(answers: Answers): Record<string, AnswerValue> {
  return Object.fromEntries(
    Object.entries(answers).filter(([, value]) =>
      typeof value === 'string' ? value.trim() !== '' : Array.isArray(value) ? value.length > 0 : true,
    ),
  );
}

/**
 * The prompt input for the interview (no `interview`) or an analysis (with the finished interview): the profile's
 * three answers, the latest scores of each Likert test taken, the professional questionnaire's answers
 * (`professional`, the answers of its latest finished take, none before one), the five tests' readings (`testsV2`, for
 * the tests finished while they are on, #635), and the interview's questions with their answers.
 */
export function promptInput(parts: {
  readonly profile: BrandProfile;
  readonly takes: LatestTakes;
  readonly professional: Answers;
  readonly interview?: Interview;
  readonly testsV2?: TestsV2Input;
}): PromptInput {
  const input: PromptInput = {
    profile: profileOf(parts.profile),
    scores: scoresOf(parts.takes),
    answers: { professional: professionalOf(parts.professional) },
    ...(parts.testsV2 ? { tests_v2: parts.testsV2 } : {}),
  };
  return parts.interview ? { ...input, interview: interviewPairs(parts.interview) } : input;
}

/** An analysis or a book's section as the coach reads it: its key, its title and its blocks, all plain text. */
export interface ContentInput {
  readonly key: string;
  readonly title: string;
  readonly blocks: readonly Block[];
}

/**
 * The coach's prompt input (#546): {@link PromptInput}'s fields from what the person has so far, with the analyses
 * (`analyses`, by kind) and the brand book's current sections (`book`) when they exist.
 */
export interface CoachInput {
  readonly profile: PromptInput['profile'];
  readonly scores: PromptInput['scores'];
  readonly answers: PromptInput['answers'];
  readonly interview?: PromptInput['interview'];
  readonly analyses?: Readonly<Partial<Record<AnalysisKind, ContentInput>>>;
  readonly book?: readonly ContentInput[];
  readonly tests_v2?: TestsV2Input;
}

/** The latest stored analysis of each kind, checked against the analyses' schema; one that isn't is left out. */
function analysesOf(analyses: Readonly<Partial<Record<AnalysisKind, unknown>>>): CoachInput['analyses'] {
  const read: Partial<Record<AnalysisKind, ContentInput>> = {};
  for (const kind of ANALYSIS_KINDS) {
    const content = parseAnalysisContent(analyses[kind], kind);
    if (content) read[kind] = { key: content.key, title: content.title, blocks: content.blocks };
  }
  return Object.keys(read).length > 0 ? read : undefined;
}

/**
 * The sections of the book the coach never reads: the cover, where the person may put their name and their book's
 * title, which never go to the AI (#543).
 */
export const SECTIONS_KEPT_FROM_AI: readonly string[] = ['cover'];

/**
 * The book's current sections as far as they can be read: each section with a key, its title and its blocks, without
 * the cover (`SECTIONS_KEPT_FROM_AI`).
 */
function bookOf(sections: unknown): ContentInput[] | undefined {
  if (sections === null || sections === undefined) return undefined;
  const book = readBook(sections).sections.flatMap((section) =>
    section.key !== null && !SECTIONS_KEPT_FROM_AI.includes(section.key) && section.blocks.length > 0
      ? [{ key: section.key, title: section.title, blocks: section.blocks }]
      : [],
  );
  return book.length > 0 ? book : undefined;
}

/**
 * The coach's prompt input from whatever the person has: the start page's three answers, the latest scores of each
 * Likert test taken, the professional questionnaire's answers once taken (`professional`, its latest finished take's),
 * the latest finished interview, the latest analysis of each kind, the book's current version (`book`, its stored
 * sections) and the five tests' readings (`tests_v2`). Each part the person hasn't reached yet is left out; none of it
 * is required.
 */
export function coachInput(parts: {
  readonly profile: BrandProfile;
  readonly takes: LatestTakes;
  readonly professional: Answers;
  readonly interview?: Interview | null;
  readonly analyses?: Readonly<Partial<Record<AnalysisKind, unknown>>>;
  readonly book?: unknown;
  readonly testsV2?: TestsV2Input;
}): CoachInput {
  const interview = parts.interview ? interviewPairs(parts.interview) : [];
  const analyses = analysesOf(parts.analyses ?? {});
  const book = bookOf(parts.book);
  return {
    profile: profileOf(parts.profile),
    scores: scoresOf(parts.takes),
    answers: { professional: professionalOf(parts.professional) },
    ...(interview.length > 0 ? { interview } : {}),
    ...(analyses ? { analyses } : {}),
    ...(book ? { book } : {}),
    ...(parts.testsV2 ? { tests_v2: parts.testsV2 } : {}),
  };
}
