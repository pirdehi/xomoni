import 'server-only';
// `POST /api/rate` (#619, ADR-0061): a rater's answers, or their withdrawal, by the link's token, with no account. In
// order: rater links on (404 otherwise), a request from the site's own pages (403), the body's size (413), the
// address's limit (429 with `Retry-After`), the body's shape (400), the token's limit (429), then the use case: a token
// that names no link (404), a link answered (409) or closed (410), no 18+ confirmation (422), answers that don't fit
// (422, with each question's problem), the person's own link (403). Nothing of the rater is read or kept but the
// answers: no cookie is set, and the address is only a key in this instance's memory for its limit.
import { crossSiteRefused, isSameOriginRequest } from '@/shared/http/same-origin';
import { createServerSupabase } from '@/shared/supabase/server';
import type { RateLimiter } from '../application/ports';
import { slidingWindowLimiter } from '../application/rate-limit';
import { type RaterLinkStore, answerRaterLink, withdrawRaterLink } from '../application/raters';
import { MAX_RATER_ANSWERS_BYTES } from '../domain/rater-form';
import { RATER_PROBLEM_MESSAGES, type RaterProblem } from '../domain/raters';
import { supabaseRaterLinkStore } from '../infrastructure/supabase-rater-store';
import { raterLinksOpen } from './flag';
import { clientAddress } from './raters';

/** The largest body the route reads: the answers' cap and room for the token and the confirmation. */
export const MAX_RATER_BODY_BYTES = MAX_RATER_ANSWERS_BYTES + 1_000;

/** The most requests one address sends in a minute: a rater sends one or two; 20 leaves room for a shared address. */
export const RATER_POSTS_PER_MINUTE = 20;

/** The most requests for one link in ten minutes: an answer, a retry or two, a withdrawal. */
export const RATER_POSTS_PER_LINK = 10;

/** What the route needs; tests replace them. */
export interface RaterRouteDeps {
  readonly open: () => Promise<boolean>;
  readonly links: () => Promise<RaterLinkStore>;
  readonly byAddress: RateLimiter;
  readonly byLink: RateLimiter;
}

const deps: RaterRouteDeps = {
  open: () => raterLinksOpen(),
  links: async () => supabaseRaterLinkStore(await createServerSupabase()),
  byAddress: slidingWindowLimiter({ limit: RATER_POSTS_PER_MINUTE, windowMs: 60_000 }),
  byLink: slidingWindowLimiter({ limit: RATER_POSTS_PER_LINK, windowMs: 600_000 }),
};

/** The HTTP status for each problem a rater can meet. */
const STATUS: Readonly<Record<RaterProblem, number>> = {
  no_link: 404,
  closed: 410,
  already_answered: 409,
  adult_required: 422,
  invalid_answers: 422,
  own_link: 403,
  too_large: 413,
  too_many_requests: 429,
  bad_input: 400,
  failed: 503,
  // The person's, never this route's own answer, but every problem has a status.
  consent_required: 403,
  no_form: 503,
  too_many_links: 409,
  rate_limited: 429,
  answered: 409,
  no_round: 409,
  not_found: 404,
  signed_out: 401,
};

const NO_STORE = { 'Cache-Control': 'no-store' };

function answer(
  problem: RaterProblem,
  more: { answers?: Readonly<Record<string, string>>; retryAfterMs?: number } = {},
): Response {
  const headers: Record<string, string> = { ...NO_STORE };
  if (more.retryAfterMs !== undefined) headers['Retry-After'] = String(Math.ceil(more.retryAfterMs / 1000));
  return Response.json(
    { ok: false, problem, error: RATER_PROBLEM_MESSAGES[problem], ...(more.answers ? { answers: more.answers } : {}) },
    { status: STATUS[problem], headers },
  );
}

const bytesOf = (text: string) => new TextEncoder().encode(text).length;

/** The body read: what to do, with the token and, for an answer, the answers and the confirmation. */
type Body =
  | { readonly action: 'submit'; readonly token: string; readonly answers: unknown; readonly adult: unknown }
  | { readonly action: 'withdraw'; readonly token: string };

function readBody(value: unknown): Body | null {
  if (typeof value !== 'object' || value === null) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.token !== 'string') return null;
  if (body.action === 'withdraw') return { action: 'withdraw', token: body.token };
  if (body.action === 'submit')
    return { action: 'submit', token: body.token, answers: body.answers, adult: body.adult };
  return null;
}

/** Handles one rater request; see the file's comment for the order of its checks. */
export async function handleRaterPost(request: Request, given: RaterRouteDeps = deps): Promise<Response> {
  if (!(await given.open())) return new Response('Not found.', { status: 404, headers: NO_STORE });
  if (!isSameOriginRequest(request, new URL(request.url).origin)) return crossSiteRefused();
  if (Number(request.headers.get('content-length') ?? 0) > MAX_RATER_BODY_BYTES) return answer('too_large');
  const address = given.byAddress(clientAddress((name) => request.headers.get(name)));
  if (!address.ok) return answer('too_many_requests', { retryAfterMs: address.retryAfterMs });

  const text = await request.text().catch(() => null);
  if (text === null) return answer('bad_input');
  if (bytesOf(text) > MAX_RATER_BODY_BYTES) return answer('too_large');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return answer('bad_input');
  }
  const body = readBody(parsed);
  if (!body) return answer('bad_input');
  const link = given.byLink(body.token);
  if (!link.ok) return answer('too_many_requests', { retryAfterMs: link.retryAfterMs });

  const store = await given.links();
  const result =
    body.action === 'withdraw'
      ? await withdrawRaterLink(store, body.token)
      : await answerRaterLink(store, { token: body.token, answers: body.answers, adult: body.adult });
  if (result.ok) return Response.json({ ok: true }, { headers: NO_STORE });
  if (result.problem === 'failed') console.error('brand: a rater request failed', result.detail);
  return answer(result.problem, { answers: result.answers });
}
