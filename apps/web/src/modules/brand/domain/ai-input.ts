// What the brand AI is told about a person (#542): only what the task needs, in the envelope its prompts read (#538's
// prompt input). The interview gets the person's goal, role and career stage from the start page, the latest score of
// each dimension of each Likert test, and the professional questionnaire's answers; each analysis gets the same and the
// interview. Never the person's name, email or anything of their account, and nothing of X. Built field by field, so a
// field added to a profile or a session later never reaches the AI by accident. Pure.
import type { Answers, AnswerValue } from './answers';
import { type TestRecord, displayScore } from './history';
import { INSTRUMENT_KEYS, type InstrumentKey } from './instrument';
import { type Interview, interviewPairs } from './interview';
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

/** The session of each of the four latest takes, by test: what an analysis is built from. */
export function sessionsOf(takes: Record<InstrumentKey, TestRecord>): Record<InstrumentKey, string> {
  return Object.fromEntries(INSTRUMENT_KEYS.map((key) => [key, takes[key].id])) as Record<InstrumentKey, string>;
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

/** Each Likert test's latest scores as whole numbers; a questionnaire has none and is left out. */
function scoresOf(takes: Record<InstrumentKey, TestRecord>): PromptInput['scores'] {
  const scores: Record<string, Record<string, number>> = {};
  for (const key of INSTRUMENT_KEYS) {
    const take = takes[key];
    if (!isLikertScores(take.scores)) continue;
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
 * three answers, the latest scores of each Likert test, the professional questionnaire's answers (`professional`, the
 * answers of its latest finished take), and the interview's questions with their answers.
 */
export function promptInput(parts: {
  readonly profile: BrandProfile;
  readonly takes: Record<InstrumentKey, TestRecord>;
  readonly professional: Answers;
  readonly interview?: Interview;
}): PromptInput {
  const input: PromptInput = {
    profile: profileOf(parts.profile),
    scores: scoresOf(parts.takes),
    answers: { professional: professionalOf(parts.professional) },
  };
  return parts.interview ? { ...input, interview: interviewPairs(parts.interview) } : input;
}
