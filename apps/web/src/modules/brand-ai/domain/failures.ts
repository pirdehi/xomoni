// Why a brand AI task didn't give an answer (#540). Each failure is a value the caller can switch on, never a thrown
// error and never the model's or Z.ai's own words: a page says what happened in its own words, and logs keep the kind.
// Pure.

/**
 * The failures the model client can report (`ModelClient`), after its own retries:
 * - `rate_limited`: Z.ai answered 429 (codes 1302 or 1305, or none) on every try; `retryAfterMs` is its last hint.
 * - `quota_exhausted`: a 429 no retry fixes (a balance, a daily or weekly limit, a plan: codes 1113, 1308 to 1321).
 * - `timeout`: no answer within the call's time, on every try.
 * - `upstream`: a 5xx, a network error, or a refusal of the request itself (401, 403, an unknown model); `status` and
 *   `code` are Z.ai's, for the logs.
 * - `content_filtered`: Z.ai's own safety filter stopped the input or the answer (code 1301, `finish_reason`
 *   `sensitive`).
 * - `invalid_output`: an answer that couldn't be read: not Z.ai's shape, no content, or content the task can't use.
 */
export type ModelFailure =
  | { kind: 'rate_limited'; retryAfterMs: number | null }
  | { kind: 'quota_exhausted'; code: string | null }
  | { kind: 'timeout' }
  | { kind: 'upstream'; status: number | null; code: string | null }
  | { kind: 'content_filtered' }
  | { kind: 'invalid_output'; problem: string };

/** Why the gateway couldn't run a task at all: no key, the fake refused in production, a prompt or a reader missing. */
export type UnavailableReason =
  | 'not_configured'
  | 'fake_refused'
  | 'prompt_missing'
  | 'prompt_unreadable'
  | 'knowledge_unreadable'
  | 'budget_unreadable';

/**
 * Every way a brand AI task can fail, the model's failures included:
 * - `unauthenticated`: nobody is signed in;
 * - `bad_request`: the task named something the gateway doesn't know (a section key of the wrong form, an analysis
 *   that doesn't exist, empty text);
 * - `too_large`: the person's data, or the text, is over the request size cap (characters, before any call);
 * - `budget_exhausted`: the person has fewer AI calls left today than the task needs (before any call);
 * - `unsafe_output`: the answer still made a clinical, diagnostic or medical statement after the one retry;
 * - `unavailable`: the gateway can't run (see `UnavailableReason`).
 */
export type BrandAiFailure =
  | ModelFailure
  | { kind: 'unauthenticated' }
  | { kind: 'bad_request'; problem: string }
  | { kind: 'too_large'; size: number; limit: number }
  | { kind: 'budget_exhausted'; limit: number }
  | { kind: 'unsafe_output' }
  | { kind: 'unavailable'; reason: UnavailableReason };

/** Every kind of failure, for exhaustive tests and for the logs' allow-list. */
export const FAILURE_KINDS = [
  'rate_limited',
  'quota_exhausted',
  'timeout',
  'upstream',
  'content_filtered',
  'invalid_output',
  'unauthenticated',
  'bad_request',
  'too_large',
  'budget_exhausted',
  'unsafe_output',
  'unavailable',
] as const satisfies readonly BrandAiFailure['kind'][];

/**
 * Whether trying the same task again later may succeed: the model was busy, slow or briefly down, or its answer was
 * unusable this time. A full quota, a filtered or oversized request, an exhausted budget, a bad request or a missing
 * configuration won't change by trying again today.
 */
export function isTransient(failure: BrandAiFailure): boolean {
  switch (failure.kind) {
    case 'rate_limited':
    case 'timeout':
    case 'invalid_output':
    case 'unsafe_output':
      return true;
    case 'upstream':
      return failure.status === null || failure.status >= 500;
    case 'quota_exhausted':
    case 'content_filtered':
    case 'unauthenticated':
    case 'bad_request':
    case 'too_large':
    case 'budget_exhausted':
    case 'unavailable':
      return false;
  }
}
