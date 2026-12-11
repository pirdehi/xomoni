import 'server-only';
// `POST /api/brand/answers` (#541): saves answers to one of the person's tests in progress, as each is given, and the
// page's last answers as it closes (`keepalive`). In order: the brand book's switch (404), a request from the site's own
// pages (403), the body's size (413), the session (401), at most ANSWER_WRITES_PER_MINUTE writes a minute per person
// (429, with `Retry-After`), the write's shape (400), the session being theirs (404, the same as one that doesn't exist)
// and in progress (409), and each answer against its question (422). Answers only: a score is never accepted.
import { crossSiteRefused, isSameOriginRequest } from '@/shared/http/same-origin';
import type { RateLimiter } from '../application/ports';
import { slidingWindowLimiter } from '../application/rate-limit';
import { saveAnswers } from '../application/use-cases';
import { MAX_ANSWER_WRITE_BYTES } from '../domain/answer-write';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem } from '../domain/problems';
import { type BrandDeps, brandDeps } from './access';

/**
 * The most answer writes a person makes in a minute. A person answers a question every two seconds or more, and the
 * page sends one write per Likert answer and one per pause in typing; 120 leaves room for quick clicking and a second
 * tab, and stops a stuck page or a script. Kept in each server instance's memory; the database's checks stand behind it.
 */
export const ANSWER_WRITES_PER_MINUTE = 120;

/** What the route needs; tests replace them. */
export interface AnswersRouteDeps extends Pick<BrandDeps, 'active' | 'currentViewer' | 'store'> {
  /** The per-person limit on writes. */
  readonly allow: RateLimiter;
}

/** The per-person limit on answer writes, shared by the five tests' route (#617), so a person has one budget. */
export const answerLimiter = slidingWindowLimiter({ limit: ANSWER_WRITES_PER_MINUTE, windowMs: 60_000 });

/** The HTTP status for each problem. */
const STATUS: Readonly<Record<BrandProblem, number>> = {
  signed_out: 401,
  consent_required: 403,
  no_such_test: 404,
  not_found: 404,
  finished: 409,
  incomplete: 409,
  invalid_answer: 422,
  bad_input: 400,
  too_large: 413,
  rate_limited: 429,
  failed: 503,
  // The interview's and the analyses' (#542): never this route's own answer, but every problem has a status.
  tests_needed: 409,
  interview_needed: 409,
  no_interview: 404,
  stale: 409,
  unanswered: 409,
  blank_answer: 400,
  busy: 409,
  ai_busy: 503,
  ai_tomorrow: 429,
  ai_unavailable: 503,
  ai_retry: 503,
  // The brand book's (#543), likewise.
  analyses_needed: 409,
  no_book: 404,
  book_stale: 409,
  invalid_book: 422,
  book_too_large: 413,
  sections_pending: 409,
};

const NO_STORE = { 'Cache-Control': 'no-store' };

function refusal(
  problem: BrandProblem,
  more: { items?: Readonly<Record<string, string>>; retryAfterMs?: number } = {},
): Response {
  const headers: Record<string, string> = { ...NO_STORE };
  if (more.retryAfterMs !== undefined) headers['Retry-After'] = String(Math.ceil(more.retryAfterMs / 1000));
  return Response.json(
    { ok: false, error: BRAND_PROBLEM_MESSAGES[problem], ...(more.items ? { problems: more.items } : {}) },
    { status: STATUS[problem], headers },
  );
}

/** The body's size in bytes, as UTF-8. */
const bytesOf = (text: string) => new TextEncoder().encode(text).length;

/** Handles one write of answers; see the file's comment for the order of its checks. */
export async function handleSaveAnswers(
  request: Request,
  deps: AnswersRouteDeps = { ...brandDeps, allow: answerLimiter },
): Promise<Response> {
  if (!(await deps.active())) return new Response('Not found.', { status: 404, headers: NO_STORE });
  if (!isSameOriginRequest(request, new URL(request.url).origin)) return crossSiteRefused();
  if (Number(request.headers.get('content-length') ?? 0) > MAX_ANSWER_WRITE_BYTES) return refusal('too_large');
  const viewer = await deps.currentViewer();
  if (!viewer) return refusal('signed_out');

  const text = await request.text().catch(() => null);
  if (text !== null && bytesOf(text) > MAX_ANSWER_WRITE_BYTES) return refusal('too_large');
  let body: unknown;
  try {
    body = text === null ? undefined : JSON.parse(text);
  } catch {
    body = undefined;
  }

  const result = await saveAnswers({ store: await deps.store(), allow: deps.allow }, viewer.id, body);
  if (result.ok) return Response.json({ ok: true, saved: result.value.saved }, { headers: NO_STORE });
  if (result.problem === 'failed') console.error('brand: saving answers failed', result.detail);
  return refusal(result.problem, { items: result.items, retryAfterMs: result.retryAfterMs });
}
