// Readers for the super-admin's brand functions (#545, ADR-0050): `admin_brand_user` (one person's journey),
// `admin_brand_answers` (one test's answers, on demand) and `admin_brand_funnel`. Like every reader of the console, they
// never throw: a missing or odd field reads as empty. What the brand AI made (an analysis, a book's sections) stays as
// stored, for the brand module's renderer to read. Pure.
import { isBrandStage, type BrandStage, BRAND_STAGES } from './brand';
import { asArray, asNullableNumber, asNullableString, asNumber, asObject, asString, type JsonObject } from './json';

/** What a person said when they started: their goal, role and career stage, and their consent. */
export interface BrandProfile {
  /** What they want from their brand. */
  readonly goal: string | null;
  /** What they do. */
  readonly role: string | null;
  /** Where they are in their career. */
  readonly careerStage: string | null;
  /** When they consented, or null before. */
  readonly consentAt: string | null;
  /** The version of the consent text they agreed to. */
  readonly consentVersion: string | null;
  /** When the profile last changed. */
  readonly updatedAt: string | null;
}

/** One event of the timeline (`brand_events`). */
export interface BrandEvent {
  /** The event's id. */
  readonly id: string;
  /** Its kind, such as `test_completed`. */
  readonly kind: string;
  /** What the database recorded with it, such as the test's key. */
  readonly detail: JsonObject;
  /** When it happened. */
  readonly createdAt: string;
}

/** One dimension's score, 0 to 100. */
export interface DimensionScore {
  /** The dimension's key in the instrument, such as `sage`. */
  readonly key: string;
  /** Its score, 0 to 100. */
  readonly score: number;
}

/** A finished test's scores (`brand_test_results.scores`). */
export interface TestScores {
  /** Each dimension's score, highest first (Postgres keeps no order in a JSON object). */
  readonly dimensions: readonly DimensionScore[];
  /** The archetypes' primary, or null. */
  readonly primary: string | null;
  /** The archetypes' secondary, or null. */
  readonly secondary: string | null;
}

/** One test a person took: one session of an instrument, so a retake is another. */
export interface BrandTest {
  /** The session's id, which `admin_brand_answers` takes. */
  readonly id: string;
  /** The instrument's key, such as `big-five`. */
  readonly instrumentKey: string;
  /** The instrument's version, or null. */
  readonly instrumentVersion: number | null;
  /** `likert` or `questionnaire`. */
  readonly kind: string;
  /** The instrument's own title, or null. */
  readonly title: string | null;
  /** `in_progress` or `completed`. */
  readonly status: string;
  /** When it started. */
  readonly startedAt: string | null;
  /** When it was finished, or null. */
  readonly completedAt: string | null;
  /** How many questions were answered. */
  readonly answers: number;
  /** Its scores once finished; a questionnaire's are empty. Null before. */
  readonly scores: TestScores | null;
  /** For one of the five tests (#617), the level the take is at; null for one of the four first tests. */
  readonly level: 'basic' | 'advanced' | null;
}

/** One consent the person gave to the five tests (#622), active or ended, as the super-admin sees it. */
export interface JourneyConsent {
  /** `tests`, `mood` or `section:<test>:<section>`. */
  readonly scope: string;
  /** The version of the words agreed to. */
  readonly version: string;
  /** Whether they confirmed they are 18 or over. */
  readonly adult: boolean;
  readonly givenAt: string;
  /** When it ended, or null while active. */
  readonly endedAt: string | null;
  /** `withdrawn` or `renewed`, or null while active. */
  readonly endReason: string | null;
}

/** One message of the interview or the coach: who wrote it, what, and when. */
export interface BrandMessage {
  /** The message's id. */
  readonly id: string;
  /** `assistant` (the brand AI) or `user` (the person). */
  readonly role: string;
  /** What was written, as plain text. */
  readonly content: string;
  /** When. */
  readonly createdAt: string;
}

/** A coach message, with the guardrail's answer: in the brand domain, outside it, or not asked (null). */
export interface CoachMessage extends BrandMessage {
  /** Whether the guardrail found the message within the brand domain; null when it wasn't asked. */
  readonly inDomain: boolean | null;
}

/** One analysis the brand AI made; every one is kept. */
export interface BrandAnalysis {
  /** Its id. */
  readonly id: string;
  /** `archetype`, `personality` or `professional`. */
  readonly kind: string;
  /** What it says, as stored: blocks, for the brand module's renderer. */
  readonly content: unknown;
  /** The model that wrote it. */
  readonly model: string | null;
  /** The version of the prompt it was written with. */
  readonly promptVersion: number | null;
  /** When. */
  readonly createdAt: string;
}

/** One version of a brand book, without its sections. */
export interface BookVersion {
  /** Its id. */
  readonly id: string;
  /** `generated`, `edited` or `restored`. */
  readonly source: string;
  /** When it was saved. */
  readonly createdAt: string;
}

/** One section's generation job. */
export interface SectionJob {
  /** The section's key. */
  readonly sectionKey: string;
  /** `queued`, `running`, `done` or `failed`. */
  readonly status: string;
  /** How many times it was tried. */
  readonly attempts: number;
  /** Why it last failed, or null. */
  readonly error: string | null;
}

/** A person's brand book: its current version whole, every version's date, and the sections' jobs. */
export interface BrandBook {
  /** Its id. */
  readonly id: string;
  /** Its title. */
  readonly title: string;
  /** When it was made. */
  readonly createdAt: string | null;
  /** When it last changed. */
  readonly updatedAt: string | null;
  /** The version shown, with its sections as stored; null before the first is ready. */
  readonly current: (BookVersion & { readonly sections: unknown }) | null;
  /** Every version, newest first. */
  readonly versions: readonly BookVersion[];
  /** The sections' jobs, in the book's order. */
  readonly jobs: readonly SectionJob[];
}

/** A person's calls to the brand AI, summed (never a prompt or an answer). */
export interface AiUsage {
  /** Calls in all. */
  readonly calls: number;
  /** Calls that failed. */
  readonly failed: number;
  /** Calls today, in UTC. */
  readonly today: number;
  /** Tokens sent. */
  readonly tokensIn: number;
  /** Tokens received. */
  readonly tokensOut: number;
  /** The last call, or null. */
  readonly lastAt: string | null;
}

/** One person's brand journey, whole, as the super-admin sees it. */
export interface BrandJourney {
  /** The account's id. */
  readonly id: string;
  /** Its email. */
  readonly email: string;
  /** Its stage; a person who never started is at `signed_up`. */
  readonly stage: string;
  /** What they gave when they started, or null before. */
  readonly profile: BrandProfile | null;
  /** Every consent to the five tests, newest first (#622). */
  readonly consents: readonly JourneyConsent[];
  /** The timeline, newest first (the newest 500). */
  readonly events: readonly BrandEvent[];
  /** Every test taken, newest first. */
  readonly tests: readonly BrandTest[];
  /** The interview, in order. */
  readonly interview: readonly BrandMessage[];
  /** Every analysis, newest first. */
  readonly analyses: readonly BrandAnalysis[];
  /** The coach's conversation, in order. */
  readonly coach: readonly CoachMessage[];
  /** Their books, newest first. */
  readonly books: readonly BrandBook[];
  /** Their calls to the brand AI. */
  readonly aiUsage: AiUsage;
}

/** Reads `brand_test_results.scores`: `{ dimensions: { key: score }, primary?, secondary? }`; null for none. */
export function parseScores(value: unknown): TestScores | null {
  if (value === null || value === undefined) return null;
  const scores = asObject(value);
  const dimensions = Object.entries(asObject(scores.dimensions))
    .map(([key, raw]) => ({ key, score: asNullableNumber(raw) }))
    .filter((d): d is DimensionScore => d.score !== null)
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return { dimensions, primary: asNullableString(scores.primary), secondary: asNullableString(scores.secondary) };
}

const id = (value: unknown, index: number, prefix: string) =>
  asNullableString(value) ?? (asNullableNumber(value) !== null ? String(value) : `${prefix}-${index}`);

function parseMessage(raw: unknown, index: number): BrandMessage {
  const m = asObject(raw);
  return {
    id: id(m.id, index, 'message'),
    role: asString(m.role),
    content: asString(m.content),
    createdAt: asString(m.created_at),
  };
}

function parseVersion(raw: unknown, index: number): BookVersion {
  const v = asObject(raw);
  return { id: id(v.id, index, 'version'), source: asString(v.source), createdAt: asString(v.created_at) };
}

function parseBook(raw: unknown, index: number): BrandBook {
  const b = asObject(raw);
  const current = b.current === null || b.current === undefined ? null : asObject(b.current);
  return {
    id: id(b.id, index, 'book'),
    title: asString(b.title, 'Brand book'),
    createdAt: asNullableString(b.created_at),
    updatedAt: asNullableString(b.updated_at),
    current: current ? { ...parseVersion(current, 0), sections: current.sections } : null,
    versions: asArray(b.versions).map(parseVersion),
    jobs: asArray(b.jobs).map((raw) => {
      const j = asObject(raw);
      return {
        sectionKey: asString(j.section_key),
        status: asString(j.status),
        attempts: asNumber(j.attempts),
        error: asNullableString(j.error),
      };
    }),
  };
}

/** Reads `admin_brand_user()`'s JSON; null when the database found no such account. */
export function parseBrandJourney(json: unknown): BrandJourney | null {
  const root = asObject(json);
  const userId = asNullableString(root.id);
  if (!userId) return null;
  const profile = root.profile === null || root.profile === undefined ? null : asObject(root.profile);
  const usage = asObject(root.ai_usage);
  return {
    id: userId,
    email: asString(root.email),
    stage: asNullableString(root.stage) ?? 'signed_up',
    profile: profile
      ? {
          goal: asNullableString(profile.goal),
          role: asNullableString(profile.role),
          careerStage: asNullableString(profile.career_stage),
          consentAt: asNullableString(profile.consent_at),
          consentVersion: asNullableString(profile.consent_version),
          updatedAt: asNullableString(profile.updated_at),
        }
      : null,
    consents: asArray(root.consents).map((raw) => {
      const c = asObject(raw);
      return {
        scope: asString(c.scope),
        version: asString(c.version),
        adult: c.adult === true,
        givenAt: asString(c.given_at),
        endedAt: asNullableString(c.ended_at),
        endReason: asNullableString(c.end_reason),
      };
    }),
    events: asArray(root.events).map((raw, index) => {
      const e = asObject(raw);
      return {
        id: id(e.id, index, 'event'),
        kind: asString(e.kind, 'unknown'),
        detail: asObject(e.detail),
        createdAt: asString(e.created_at),
      };
    }),
    tests: asArray(root.tests).map((raw, index) => {
      const t = asObject(raw);
      const instrument = asObject(t.instrument);
      return {
        id: id(t.id, index, 'test'),
        instrumentKey: asString(instrument.key),
        instrumentVersion: asNullableNumber(instrument.version),
        kind: asString(instrument.kind),
        title: asNullableString(instrument.title),
        status: asString(t.status),
        startedAt: asNullableString(t.started_at),
        completedAt: asNullableString(t.completed_at),
        answers: asNumber(t.answers),
        scores: parseScores(t.scores),
        level: t.level === 'basic' || t.level === 'advanced' ? t.level : null,
      };
    }),
    interview: asArray(root.interview).map(parseMessage),
    analyses: asArray(root.analyses).map((raw, index) => {
      const a = asObject(raw);
      return {
        id: id(a.id, index, 'analysis'),
        kind: asString(a.kind),
        content: a.content ?? null,
        model: asNullableString(a.model),
        promptVersion: asNullableNumber(a.prompt_version),
        createdAt: asString(a.created_at),
      };
    }),
    coach: asArray(root.coach).map((raw, index) => {
      const m = asObject(raw);
      return { ...parseMessage(raw, index), inDomain: typeof m.in_domain === 'boolean' ? m.in_domain : null };
    }),
    books: asArray(root.books).map(parseBook),
    aiUsage: {
      calls: asNumber(usage.calls),
      failed: asNumber(usage.failed),
      today: asNumber(usage.today),
      tokensIn: asNumber(usage.tokens_in),
      tokensOut: asNumber(usage.tokens_out),
      lastAt: asNullableString(usage.last_at),
    },
  };
}

/** Whether a journey has anything at all past signing up: a profile, an event, a test, a message, an analysis, a book. */
export function hasBrandActivity(journey: BrandJourney): boolean {
  return (
    journey.profile !== null ||
    journey.events.length > 0 ||
    journey.tests.length > 0 ||
    journey.interview.length > 0 ||
    journey.analyses.length > 0 ||
    journey.coach.length > 0 ||
    journey.books.length > 0
  );
}

/** How a book's sections stand: how many are done, failed, being written or waiting, out of how many jobs. */
export function jobCounts(jobs: readonly SectionJob[]): {
  done: number;
  failed: number;
  running: number;
  queued: number;
  total: number;
} {
  const count = (status: string) => jobs.filter((j) => j.status === status).length;
  return {
    done: count('done'),
    failed: count('failed'),
    running: count('running'),
    queued: count('queued'),
    total: jobs.length,
  };
}

// ── One test's answers, on demand ────────────────────────────────────────────────────────────────

/** One answer, with its question's words and, on a Likert test, the dimension it scores and whether it is reversed. */
export interface TestAnswer {
  /** The question's key. */
  readonly itemKey: string;
  /** The question's words, or null when the instrument no longer has it. */
  readonly text: string | null;
  /** The dimension it scores (Likert), or null. */
  readonly dimension: string | null;
  /** Whether it is scored in reverse (Likert), or null. */
  readonly reverse: boolean | null;
  /** The answer, as stored: a point of the scale, text, a choice or several, or a number; null when withheld. */
  readonly value: unknown;
  /**
   * Why the database didn't show it (one of the five tests, #622): a mood check, anything inside an opt-in section, or
   * a private written answer; null when shown.
   */
  readonly withheld: Withheld | null;
  /** When it was answered. */
  readonly answeredAt: string | null;
}

/** Why an answer of the five tests isn't shown to the super-admin (ADR-0063). */
export type Withheld = 'mood' | 'section' | 'private';

/** What the console says in place of a withheld answer. */
export const WITHHELD_WORDS: Readonly<Record<Withheld, string>> = {
  mood: 'Withheld: a mood check',
  section: 'Withheld: inside an opt-in section',
  private: 'Withheld: private writing',
};

/** One test's answers, as `admin_brand_answers` gives them: the test, its instrument and each answer in order. */
export interface TestAnswers {
  /** The session's id. */
  readonly sessionId: string;
  /** Whose test it is. */
  readonly userId: string | null;
  /** `in_progress` or `completed`. */
  readonly status: string;
  /** For one of the five tests, the level the take is at; null otherwise. */
  readonly level: 'basic' | 'advanced' | null;
  /** The instrument's key. */
  readonly instrumentKey: string;
  /** The instrument's own title, or null. */
  readonly title: string | null;
  /** `likert` or `questionnaire`. */
  readonly kind: string;
  /** The answers, in the instrument's order. */
  readonly answers: readonly TestAnswer[];
}

/** A question's words: its text, or a block's statements joined (the five tests), else null. */
function wordsOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) return value.join(' / ') || null;
  return null;
}

/** Reads `admin_brand_answers()`'s JSON; null when there is no such test. */
export function parseTestAnswers(json: unknown): TestAnswers | null {
  const root = asObject(json);
  const session = asObject(root.session);
  const sessionId = asNullableString(session.id);
  if (!sessionId) return null;
  const instrument = asObject(root.instrument);
  return {
    sessionId,
    userId: asNullableString(session.user_id),
    status: asString(session.status),
    level: session.level === 'basic' || session.level === 'advanced' ? session.level : null,
    instrumentKey: asString(instrument.key),
    title: asNullableString(instrument.title),
    kind: asString(instrument.kind),
    answers: asArray(root.answers).map((raw, index) => {
      const a = asObject(raw);
      return {
        itemKey: asString(a.item_key, String(index + 1)),
        text: wordsOf(a.text),
        dimension: asNullableString(a.dimension),
        reverse: typeof a.reverse === 'boolean' ? a.reverse : null,
        value: a.value ?? null,
        withheld: a.withheld === 'mood' || a.withheld === 'section' || a.withheld === 'private' ? a.withheld : null,
        answeredAt: asNullableString(a.answered_at),
      };
    }),
  };
}

/** An answer as words: a number or text as it is, several choices joined, nothing as a dash. */
export function answerText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(answerText).join(', ') || '—';
  return JSON.stringify(value);
}

// ── The funnel ───────────────────────────────────────────────────────────────────────────────────

/** One stage of the funnel: how many accounts are at it now, and how many reached it (are at it or further on). */
export interface FunnelStage {
  /** The stage. */
  readonly stage: BrandStage;
  /** Accounts at this stage now. */
  readonly accounts: number;
  /** Accounts at this stage or further on. */
  readonly reached: number;
}

/** The journey as a funnel: every account, and each of the eight stages in order. */
export interface BrandFunnel {
  /** Every account. */
  readonly total: number;
  /** The eight stages, in order, each once. */
  readonly stages: readonly FunnelStage[];
}

/**
 * Reads `admin_brand_funnel()`'s JSON: always the eight stages in order, a stage the database didn't list at 0, a stage
 * it doesn't know dropped.
 */
export function parseFunnel(json: unknown): BrandFunnel {
  const root = asObject(json);
  const listed = new Map<BrandStage, { accounts: number; reached: number }>();
  for (const raw of asArray(root.stages)) {
    const s = asObject(raw);
    if (isBrandStage(s.stage) && !listed.has(s.stage))
      listed.set(s.stage, { accounts: asNumber(s.accounts), reached: asNumber(s.reached) });
  }
  const stages = BRAND_STAGES.map((stage) => ({ stage, accounts: 0, reached: 0, ...listed.get(stage) }));
  const total = Math.max(asNumber(root.total), stages[0]?.reached ?? 0);
  return { total, stages };
}

/** `part` as a whole percentage of `whole`: "42%"; "0%" of nothing. */
export function percentOf(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '0%';
}

/** A consent's scope in words: the five tests, the mood checks, or `Opt-in section: <test> / <section>`. */
export function consentLabel(scope: string): string {
  if (scope === 'tests') return 'The five tests';
  if (scope === 'mood') return 'The mood checks';
  const [kind, test, section] = scope.split(':');
  return kind === 'section' && test && section ? `Opt-in section: ${test} / ${section}` : scope;
}
