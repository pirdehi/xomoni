import 'server-only';
// `POST /api/brand/v2/answers` (#617): saves answers to the person's take of one of the five tests, as each is given,
// and the page's last answers as it closes (`keepalive`). In order: the switches (404: the brand book's, then
// `BRAND_TESTS_V2`), a request from the site's own pages (403), the body's size (413), the session (401), the person's
// limit, shared with the four tests' route (429, with `Retry-After`), the write's shape (400), the take being theirs
// and their latest of that test (404, the same as one that doesn't exist) and in progress (409), and each answer
// against its question (422, naming each), and an opt-in section's answer against its consents (403, naming it: the
// mood checks' and the section's, #622). Answers only: a score is never accepted.
import { crossSiteRefused, isSameOriginRequest } from '@/shared/http/same-origin';
import type { RateLimiter } from '../application/ports';
import { type TestsV2Problem, saveAnswersV2 } from '../application/tests-v2';
import { MAX_ANSWER_WRITE_BYTES } from '../domain/answer-write';
import { answerLimiter } from './answers-route';
import { type TestsV2Deps, testsV2Deps, testsV2Message } from './tests-v2';

/** What the route needs; tests replace them. */
export interface AnswersV2RouteDeps extends Pick<TestsV2Deps, 'active' | 'on' | 'currentViewer' | 'store'> {
  /** The per-person limit on writes. */
  readonly allow: RateLimiter;
}

/** The HTTP status for each problem this route answers; anything else is 503. */
const STATUS: Partial<Record<TestsV2Problem, number>> = {
  signed_out: 401,
  not_found: 404,
  no_such_test: 404,
  finished: 409,
  invalid_answer: 422,
  bad_input: 400,
  too_large: 413,
  rate_limited: 429,
  consent_required: 403,
  advanced_locked: 403,
  tests_consent_required: 403,
  mood_consent_required: 403,
  section_consent_required: 403,
};

const NO_STORE = { 'Cache-Control': 'no-store' };

function refusal(
  problem: TestsV2Problem,
  more: { items?: Readonly<Record<string, string>>; retryAfterMs?: number } = {},
): Response {
  const headers: Record<string, string> = { ...NO_STORE };
  if (more.retryAfterMs !== undefined) headers['Retry-After'] = String(Math.ceil(more.retryAfterMs / 1000));
  return Response.json(
    { ok: false, error: testsV2Message(problem), ...(more.items ? { problems: more.items } : {}) },
    { status: STATUS[problem] ?? 503, headers },
  );
}

const bytesOf = (text: string) => new TextEncoder().encode(text).length;

/** Handles one write of answers to a v2 take; see the file's comment for the order of its checks. */
export async function handleSaveAnswersV2(
  request: Request,
  deps: AnswersV2RouteDeps = { ...testsV2Deps, allow: answerLimiter },
): Promise<Response> {
  if (!deps.on() || !(await deps.active())) return new Response('Not found.', { status: 404, headers: NO_STORE });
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

  const result = await saveAnswersV2({ store: await deps.store(), allow: deps.allow }, viewer.id, body);
  if (result.ok) return Response.json({ ok: true, saved: result.value.saved }, { headers: NO_STORE });
  if (result.problem === 'failed') console.error('brand: saving v2 answers failed', result.detail);
  return refusal(result.problem, { items: result.items, retryAfterMs: result.retryAfterMs });
}
