// Where a person is on the brand book's journey (#539), as `brand_profiles.stage` stores it and the super-admin sees
// it. The stage only moves forward, and only through events: the database's `brand_log_event` records each event and
// moves the stage to the event's, never back (a retake doesn't undo "tested"). The lists here are the database's own,
// which `stages.test.ts` and `brand_tests.test.sql` pin to the same values. Pure.

/** The stages in order, from a new account (0) to a brand book edited or exported at least once (7). */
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

/** Whether `value` names a stage. */
export function isBrandStage(value: unknown): value is BrandStage {
  return typeof value === 'string' && (BRAND_STAGES as readonly string[]).includes(value);
}

/** A stage's number, 0 to 7. */
export function stageRank(stage: BrandStage): number {
  return BRAND_STAGES.indexOf(stage);
}

/** The events of the journey, as `brand_events.kind` stores them. */
export const BRAND_EVENT_KINDS = [
  'signed_up',
  'started',
  'test_started',
  'test_completed',
  'tests_completed',
  'interview_done',
  'analysis_saved',
  'analysed',
  'book_queued',
  'book_ready',
  'book_edited',
  'book_restored',
  'book_exported',
] as const;

/** One kind of event. */
export type BrandEventKind = (typeof BRAND_EVENT_KINDS)[number];

/** Whether `value` names a kind of event. */
export function isBrandEventKind(value: unknown): value is BrandEventKind {
  return typeof value === 'string' && (BRAND_EVENT_KINDS as readonly string[]).includes(value);
}

/**
 * The stage each event moves a person to, or null for an event that only goes on the timeline. A test completed
 * keeps the person at `testing`; `tests_completed`, once all four are done, moves them to `tested`.
 */
export const EVENT_STAGE: Readonly<Record<BrandEventKind, BrandStage | null>> = {
  signed_up: 'signed_up',
  started: 'started',
  test_started: 'testing',
  test_completed: 'testing',
  tests_completed: 'tested',
  interview_done: 'interviewed',
  analysis_saved: null,
  analysed: 'analysed',
  book_queued: null,
  book_ready: 'book_ready',
  book_edited: 'book_edited',
  book_restored: 'book_edited',
  book_exported: 'book_edited',
};

/**
 * The events the website reports itself, through `brand_record_event`. Every other event is recorded by the database
 * function that does the work it names (starting, a test, an analysis, the book), where the work proves it happened.
 */
export const REPORTED_EVENT_KINDS: readonly BrandEventKind[] = ['signed_up', 'interview_done', 'book_exported'];

/** The stage after `event`: the event's own stage when it is further on, else `current`. Never backwards. */
export function advanceStage(current: BrandStage, event: BrandEventKind): BrandStage {
  const next = EVENT_STAGE[event];
  return next !== null && stageRank(next) > stageRank(current) ? next : current;
}
