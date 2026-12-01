// The three analyses (#542): the archetype, personality and professional analyses, each one to two pages of the brand
// book's blocks, made by the brand AI once the interview is done. Every analysis is kept (`brand_analyses`): updating
// one after a retake adds a new one. Each names what it was built from (`inputs`): the finished take of each test and
// the interview, so the page can tell when a newer take or interview makes it out of date. Pure.
import { z } from 'zod';
import { BLOCK_LIMITS, type Block, blockSchema } from './blocks';
import { INSTRUMENT_KEYS, type InstrumentKey } from './instrument';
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

/**
 * What an analysis was built from: the finished take of each of the four tests (a test's result is kept under its
 * session's id) and the interview (its first question's id).
 */
export interface AnalysisBasis {
  readonly sessions: Readonly<Record<InstrumentKey, string>>;
  readonly interview: string;
}

/** The version of {@link inputsOf}'s shape, kept with it so a later shape can still be read. */
export const INPUTS_VERSION = 1;

/** An analysis's inputs as `brand_save_analysis` stores them: `{ version, sessions: { <test>: <session id> }, interview }`. */
export function inputsOf(basis: AnalysisBasis): {
  version: number;
  sessions: Record<InstrumentKey, string>;
  interview: string;
} {
  return { version: INPUTS_VERSION, sessions: { ...basis.sessions }, interview: basis.interview };
}

const basisSchema = z.object({
  version: z.literal(INPUTS_VERSION),
  sessions: z.object(Object.fromEntries(INSTRUMENT_KEYS.map((key) => [key, z.string().min(1)]))),
  interview: z.string().min(1),
});

/** The basis an analysis's stored inputs name, or null when they are in a shape this version doesn't read. */
export function readBasis(inputs: unknown): AnalysisBasis | null {
  const result = basisSchema.safeParse(inputs);
  if (!result.success) return null;
  const sessions = result.data.sessions as Record<InstrumentKey, string>;
  return { sessions, interview: result.data.interview };
}

/** Whether two bases name the same takes and the same interview. */
export function sameBasis(a: AnalysisBasis, b: AnalysisBasis): boolean {
  return a.interview === b.interview && INSTRUMENT_KEYS.every((key) => a.sessions[key] === b.sessions[key]);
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
