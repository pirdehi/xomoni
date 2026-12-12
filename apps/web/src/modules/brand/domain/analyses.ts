// The three analyses (#542): the archetype, personality and professional analyses, each one to two pages of the brand
// book's blocks, made by the brand AI once the interview is done. Every analysis is kept (`brand_analyses`): updating
// one after a retake adds a new one. Each names what it was built from (`inputs`): the finished take of each test and
// the interview, so the page can tell when a newer take or interview makes it out of date. Since the five tests (#635),
// the takes are the four first tests' a person took and the five's finished levels. Pure.
import { z } from 'zod';
import { BLOCK_LIMITS, type Block, blockSchema } from './blocks';
import { INSTRUMENT_KEYS, type InstrumentKey } from './instrument';
import { LEVELS, type Level, TEST_KEYS, type TestKey } from './instrument-v2';
import { plainText } from './text';

/** The three analyses, in the order the page shows and makes them (`brand_analyses.kind`). */
export const ANALYSIS_KINDS = ['archetype', 'personality', 'professional'] as const;

/** One of the three analyses. */
export type AnalysisKind = (typeof ANALYSIS_KINDS)[number];

/** Whether `value` names one of the three analyses. */
export function isAnalysisKind(value: unknown): value is AnalysisKind {
  return typeof value === 'string' && (ANALYSIS_KINDS as readonly string[]).includes(value);
}

/** Each analysis's name, as the page lists it. */
export const ANALYSIS_NAMES: Readonly<Record<AnalysisKind, string>> = {
  archetype: 'Archetype analysis',
  personality: 'Personality analysis',
  professional: 'Professional analysis',
};

/** What each analysis says it is about, under its name. */
export const ANALYSIS_ABOUT: Readonly<Record<AnalysisKind, string>> = {
  archetype: 'The story and motivation your brand can lead with, from your archetype inventory.',
  personality: 'How you tend to work and come across, from your trait inventory, and what it means for your voice.',
  professional: 'What you offer, to whom and with what proof, and what your brand must do for you next.',
};

/** The longest analysis title, as long as a book section's. */
const TITLE_LENGTH = BLOCK_LIMITS.titleLength;

/**
 * One analysis as the brand AI writes it and `brand_analyses.content` keeps it: its kind as `key`, a title, and one to
 * 40 of the brand book's blocks, all plain text.
 */
export const analysisContentSchema = z.strictObject({
  key: z.enum(ANALYSIS_KINDS),
  title: plainText(TITLE_LENGTH),
  blocks: z.array(blockSchema).min(1).max(BLOCK_LIMITS.blocksPerSection),
});

/** One analysis's content. */
export interface AnalysisContent {
  readonly key: AnalysisKind;
  readonly title: string;
  readonly blocks: readonly Block[];
}

/** Checks an analysis's content, such as the AI's answer, for `kind`: null when it isn't one, or isn't that kind. */
export function parseAnalysisContent(value: unknown, kind: AnalysisKind): AnalysisContent | null {
  const result = analysisContentSchema.safeParse(value);
  return result.success && result.data.key === kind ? result.data : null;
}

/** One of the five tests' takes an analysis was built from (#635): the take, and the level of it that was finished. */
export interface TakeLevel {
  readonly session: string;
  readonly level: Level;
}

/**
 * What an analysis was built from: the finished take of each of the four first tests the person took (a test's result
 * is kept under its session's id), each of the five tests' finished take with its level (#635), and the interview (its
 * first question's id).
 */
export interface AnalysisBasis {
  readonly sessions: Readonly<Partial<Record<InstrumentKey, string>>>;
  readonly testsV2: Readonly<Partial<Record<TestKey, TakeLevel>>>;
  readonly interview: string;
}

/**
 * The version of {@link inputsOf}'s shape, kept with it so a later shape can still be read: 1, the four tests (#542);
 * 2, the four tests taken and the five's levels (#635).
 */
export const INPUTS_VERSION = 2;

/**
 * An analysis's inputs as `brand_save_analysis` stores them: the takes by test, the five's with their level. A type,
 * not an interface, so it is a JSON object the store takes as it is.
 */
export type AnalysisInputs = {
  readonly version: number;
  readonly sessions: Partial<Record<InstrumentKey, string>>;
  readonly tests_v2: Partial<Record<TestKey, TakeLevel>>;
  readonly interview: string;
};

/**
 * An analysis's inputs as `brand_save_analysis` stores them: `{ version: 2, sessions: { <test>: <session id> },
 * tests_v2: { <test>: { session, level } }, interview }`.
 */
export function inputsOf(basis: AnalysisBasis): AnalysisInputs {
  return {
    version: INPUTS_VERSION,
    sessions: { ...basis.sessions },
    tests_v2: { ...basis.testsV2 },
    interview: basis.interview,
  };
}

const sessionId = z.string().min(1);

/** The first shape (#542): every one of the four tests' sessions. */
const basisV1 = z.object({
  version: z.literal(1),
  sessions: z.object(Object.fromEntries(INSTRUMENT_KEYS.map((key) => [key, sessionId]))),
  interview: sessionId,
});

/** Since #635: the four tests taken, and the five's takes with their levels. */
const basisV2 = z.object({
  version: z.literal(2),
  sessions: z.object(Object.fromEntries(INSTRUMENT_KEYS.map((key) => [key, sessionId.optional()]))),
  tests_v2: z.object(
    Object.fromEntries(
      TEST_KEYS.map((key) => [key, z.object({ session: sessionId, level: z.enum(LEVELS) }).optional()]),
    ),
  ),
  interview: sessionId,
});

/** Only the entries with a value, so an absent test and one left undefined read the same. */
function present<T>(record: Readonly<Record<string, T | undefined>>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter((entry): entry is [string, T] => entry[1] !== undefined));
}

/** The basis an analysis's stored inputs name, or null when they are in a shape this version doesn't read. */
export function readBasis(inputs: unknown): AnalysisBasis | null {
  const first = basisV1.safeParse(inputs);
  if (first.success)
    return {
      sessions: first.data.sessions,
      testsV2: {},
      interview: first.data.interview,
    };
  const second = basisV2.safeParse(inputs);
  if (!second.success) return null;
  return {
    sessions: present(second.data.sessions),
    testsV2: present(second.data.tests_v2),
    interview: second.data.interview,
  };
}

/** Whether two bases name the same takes (the five's at the same level) and the same interview. */
export function sameBasis(a: AnalysisBasis, b: AnalysisBasis): boolean {
  return (
    a.interview === b.interview &&
    INSTRUMENT_KEYS.every((key) => a.sessions[key] === b.sessions[key]) &&
    TEST_KEYS.every((key) => {
      const one = a.testsV2[key];
      const other = b.testsV2[key];
      return one === undefined || other === undefined
        ? one === other
        : one.session === other.session && one.level === other.level;
    })
  );
}

/** One stored analysis, as the list reads it: without its content. */
export interface AnalysisSummary {
  readonly id: string;
  readonly kind: AnalysisKind;
  /** Its title, or the kind's name when it has none that can be shown. */
  readonly title: string;
  readonly createdAt: string;
  /** What it was built from, or null when its inputs can't be read. */
  readonly basis: AnalysisBasis | null;
}

/** One stored analysis, whole, as its own page shows it. */
export interface AnalysisRecord extends AnalysisSummary {
  /** Its content as stored: shown by the shared renderer, which reads it leniently. */
  readonly content: unknown;
  /** The model that wrote it, and its prompt's version. */
  readonly model: string;
  readonly promptVersion: number;
}

/** A stored title when it is plain text that can be shown, else the kind's name. */
export function titleOf(kind: AnalysisKind, title: unknown): string {
  return plainText(TITLE_LENGTH).safeParse(title).success ? (title as string) : ANALYSIS_NAMES[kind];
}

/** One analysis on the page: the latest, whether it was built from the person's latest takes and interview, and all. */
export interface AnalysisCard {
  readonly kind: AnalysisKind;
  /** The newest, or null before the first. */
  readonly latest: AnalysisSummary | null;
  /**
   * Whether a newer take or interview than the latest was built from exists, so *Update my analyses* applies. False
   * with no latest, and when its inputs can't be read.
   */
  readonly outdated: boolean;
  /** Every one of this kind, newest first. */
  readonly history: readonly AnalysisSummary[];
}

/** Newest first; one of the same time by id, so the order is stable. */
const newestFirst = (a: AnalysisSummary, b: AnalysisSummary) =>
  b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

/** The page's three cards, in {@link ANALYSIS_KINDS}'s order, given the basis the person's data has now (if any). */
export function analysisCards(summaries: readonly AnalysisSummary[], current: AnalysisBasis | null): AnalysisCard[] {
  return ANALYSIS_KINDS.map((kind) => {
    const history = summaries.filter((summary) => summary.kind === kind).sort(newestFirst);
    const latest = history[0] ?? null;
    const outdated = latest?.basis != null && current !== null && !sameBasis(latest.basis, current);
    return { kind, latest, outdated, history };
  });
}

/** Whether any of the three is missing, so the page makes it. */
export function anyMissing(cards: readonly AnalysisCard[]): boolean {
  return cards.some((card) => card.latest === null);
}

/** Whether any of the three is out of date, so the page offers to update. */
export function anyOutdated(cards: readonly AnalysisCard[]): boolean {
  return cards.some((card) => card.outdated);
}
