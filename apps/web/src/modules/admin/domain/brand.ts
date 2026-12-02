// The brand book's journey as the console words it (#545, ADR-0050): the stages, the timeline's events, the tests,
// analyses and book versions in plain words. The stage list and its labels are the brand module's own
// (`brand/domain/stages.ts`), which the console may not import (modules talk through their public surface): `brand.test.ts`
// pins these to them. Pure.
import { asNullableNumber, asNullableString, type JsonObject } from './json';

/** The eight stages of the journey, in order, as `brand_profiles.stage` stores them. */
export const BRAND_STAGES = [
  'signed_up',
  'started',
  'testing',
  'tested',
  'interviewed',
  'analysed',
  'book_ready',
  'book_edited',
] as const;

/** One stage of the journey. */
export type BrandStage = (typeof BRAND_STAGES)[number];

/** What each stage means, as the super-admin reads it. */
export const STAGE_LABELS: Readonly<Record<BrandStage, string>> = {
  signed_up: 'Signed up',
  started: 'Started (goal and consent)',
  testing: 'Testing',
  tested: 'All four tests done',
  interviewed: 'Interviewed',
  analysed: 'Analysed',
  book_ready: 'Brand book ready',
  book_edited: 'Brand book edited or exported',
};

/** The last stage's number: a stage is "3 of 7". */
export const LAST_STAGE = BRAND_STAGES.length - 1;

/** Whether `value` names a stage. */
export function isBrandStage(value: unknown): value is BrandStage {
  return typeof value === 'string' && (BRAND_STAGES as readonly string[]).includes(value);
}

/** A stage's number, 0 to 7, or null for a name the console doesn't know. */
export function stageNumber(stage: string): number | null {
  return isBrandStage(stage) ? BRAND_STAGES.indexOf(stage) : null;
}

/** A name from the database as words: `book_queued` → "Book queued", `big-five` → "Big five". */
export function humanize(name: string): string {
  const words = name.replace(/[_.-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : '—';
}

/** A stage in words; a stage the console doesn't know yet in the database's own words. */
export function stageLabel(stage: string): string {
  return isBrandStage(stage) ? STAGE_LABELS[stage] : humanize(stage);
}

/** The four tests by their instrument's key, in the order a person takes them. */
const TEST_NAMES: Readonly<Record<string, string>> = {
  archetypes: 'Archetypes',
  'big-five': 'Personality (Big Five)',
  values: 'Values',
  professional: 'Professional questionnaire',
};

/** A test's name from its instrument's key: one of the four, or the key in words. */
export function testName(key: string): string {
  return TEST_NAMES[key] ?? humanize(key);
}

/** The three analyses' names, by `brand_analyses.kind`. */
const ANALYSIS_NAMES: Readonly<Record<string, string>> = {
  archetype: 'Archetype analysis',
  personality: 'Personality analysis',
  professional: 'Professional analysis',
};

/** An analysis's name from its kind. */
export function analysisName(kind: string): string {
  return ANALYSIS_NAMES[kind] ?? `${humanize(kind)} analysis`;
}

/** How a version of a book came to be (`brand_book_versions.source`), in words. */
export function bookSourceLabel(source: string): string {
  if (source === 'generated') return 'Written by Xomoni';
  if (source === 'edited') return 'Edited';
  if (source === 'restored') return 'Restored from an earlier version';
  return humanize(source);
}

/** Who wrote a message of the interview or the coach (`role`): the brand AI or the person. */
export function speakerLabel(role: string): string {
  if (role === 'assistant') return 'Brand AI';
  if (role === 'user') return 'Person';
  return humanize(role);
}

/** A test's state (`brand_test_sessions.status`) in words. */
export function testStatusLabel(status: string): string {
  if (status === 'completed') return 'Finished';
  if (status === 'in_progress') return 'In progress';
  return humanize(status);
}

/** A book section's job state (`brand_book_sections_jobs.status`) in words. */
export function jobStatusLabel(status: string): string {
  if (status === 'done') return 'Done';
  if (status === 'running') return 'Being written';
  if (status === 'queued') return 'Waiting';
  if (status === 'failed') return 'Failed';
  return humanize(status);
}

/** A test named from an event's detail (`instrument`), or "a test" without one. */
function testIn(detail: JsonObject): string {
  const key = asNullableString(detail.instrument);
  return key ? `the ${testName(key)} test` : 'a test';
}

/**
 * What an event of the timeline (`brand_events`) says happened, in plain words, from its kind and detail: "Started the
 * Values test again (a retake)". A kind the console doesn't know yet reads in the database's own words.
 */
export function describeBrandEvent(event: { readonly kind: string; readonly detail: JsonObject }): string {
  const { detail } = event;
  switch (event.kind) {
    case 'signed_up':
      return 'Signed up';
    case 'started': {
      const consent = asNullableString(detail.consent_version);
      return consent ? `Gave a goal and consented (consent ${consent})` : 'Gave a goal and consented';
    }
    case 'test_started':
      return detail.retake === true ? `Started ${testIn(detail)} again (a retake)` : `Started ${testIn(detail)}`;
    case 'test_completed':
      return `Finished ${testIn(detail)}`;
    case 'tests_completed':
      return 'Finished all four tests';
    case 'interview_done':
      return 'Finished the interview';
    case 'analysis_saved': {
      const kind = asNullableString(detail.kind);
      return kind ? `Got the ${analysisName(kind).toLowerCase()}` : 'Got an analysis';
    }
    case 'analysed':
      return 'Got all three analyses';
    case 'book_queued':
      return 'The brand book was queued to be written';
    case 'book_ready':
      return 'The brand book was ready';
    case 'book_edited':
      return 'Edited the brand book';
    case 'book_restored':
      return 'Restored an earlier version of the brand book';
    case 'book_exported': {
      const format = asNullableString(detail.format);
      return format ? `Exported the brand book (${format.toUpperCase()})` : 'Exported the brand book';
    }
    default:
      return humanize(event.kind);
  }
}

/** A test's version as words, "version 2", or nothing when the database didn't say. */
export function versionLabel(version: unknown): string {
  const n = asNullableNumber(version);
  return n === null ? '' : `version ${n}`;
}
