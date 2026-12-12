// Other people's view, invited by link (#619, ADR-0061), as use cases: the person's (their links at a glance, making
// links, revoking one, closing the round, #637) on a `RaterStore` bound to their session, and the rater's (opening a link, answering it once,
// withdrawing) on a `RaterLinkStore` that needs no account and knows nothing but the token. Each returns its value or
// the problem to show; a store's failure becomes a problem here, never thrown at a page. The database checks every rule
// again.
import { type RaterAnswerProblem, raterAnswerProblems } from '../domain/rater-form';
import {
  type ClosedRound,
  type InviteField,
  type MadeLink,
  type RaterLinkView,
  type RaterOverview,
  RaterError,
  type RaterProblem,
  isRaterToken,
  readInviteRequest,
} from '../domain/raters';
import type { RateLimiter } from './ports';

/**
 * The person's links, as the signed-in person (`brand_rater_overview`, `brand_rater_invite`, `brand_rater_revoke`,
 * `brand_rater_close_round`).
 */
export interface RaterStore {
  /** Their links at a glance. */
  overview(): Promise<RaterOverview>;
  /** Makes `count` links with the name raters see and a label each; the only time their tokens are returned. */
  invite(count: number, shownName: string, labels: readonly (string | null)[]): Promise<MadeLink[]>;
  /** Revokes one of their links not answered. */
  revoke(linkId: string): Promise<void>;
  /** Closes their open round: every link still waiting ends, and its answers are read once, pooled. */
  closeRound(): Promise<ClosedRound>;
}

/** A link, by its token alone, as anyone holding it (`brand_rater_open`, `brand_rater_submit`, `brand_rater_withdraw`). */
export interface RaterLinkStore {
  /** What the link opens, or null when it names no link. */
  open(token: string): Promise<RaterLinkView | null>;
  /** Sends the answers, once; `adult` is the 18+ confirmation. */
  submit(token: string, answers: unknown, adult: boolean): Promise<void>;
  /** Withdraws the answer, or declines; false when the token names no link. */
  withdraw(token: string): Promise<boolean>;
}

/** Why a rater use case didn't do its work. */
export interface RaterFailure {
  readonly ok: false;
  readonly problem: RaterProblem;
  /** The store's own words, for the server's logs only. */
  readonly detail?: string;
  /** The form's wrong fields, with their messages. */
  readonly fields?: Partial<Record<InviteField, string>>;
  /** Answers that don't fit their question, by question key. */
  readonly answers?: Readonly<Record<string, RaterAnswerProblem>>;
  /** After too many requests: how long to wait, in milliseconds. */
  readonly retryAfterMs?: number;
}

/** What a rater use case did. */
export type RaterResult<T = null> = { readonly ok: true; readonly value: T } | RaterFailure;

const ok = <T>(value: T): RaterResult<T> => ({ ok: true, value });
const refused = (problem: RaterProblem, more: Omit<RaterFailure, 'ok' | 'problem'> = {}): RaterFailure => ({
  ok: false,
  problem,
  ...more,
});

async function guard<T>(work: () => Promise<RaterResult<T>>): Promise<RaterResult<T>> {
  try {
    return await work();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return refused(error instanceof RaterError ? error.problem : 'failed', { detail });
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The person's links at a glance. */
export function loadRaters(store: RaterStore): Promise<RaterResult<RaterOverview>> {
  return guard(async () => ok(await store.overview()));
}

/**
 * Makes links from the form's fields (`fields`, untrusted): the person's limit first (`allow`, by their id), then the
 * fields (`bad_input` with each wrong one), then the database, which checks the consent, the ten live links and the
 * thirty a day again.
 */
export async function makeRaterLinks(
  deps: { readonly store: RaterStore; readonly allow: RateLimiter },
  userId: string,
  fields: Readonly<Record<string, unknown>>,
): Promise<RaterResult<MadeLink[]>> {
  const limit = deps.allow(userId);
  if (!limit.ok) return refused('rate_limited', { retryAfterMs: limit.retryAfterMs });
  const read = readInviteRequest(fields);
  if (!read.ok) return refused('bad_input', { fields: read.fields });
  const { count, shownName, labels } = read.request;
  return guard(async () => ok(await deps.store.invite(count, shownName, labels)));
}

/** Revokes the person's link `linkId` (untrusted: an id that isn't a uuid is none of theirs). */
export async function revokeRaterLink(
  deps: { readonly store: RaterStore; readonly allow: RateLimiter },
  userId: string,
  linkId: unknown,
): Promise<RaterResult> {
  const limit = deps.allow(userId);
  if (!limit.ok) return refused('rate_limited', { retryAfterMs: limit.retryAfterMs });
  if (typeof linkId !== 'string' || !UUID.test(linkId)) return refused('not_found');
  return guard(async () => {
    await deps.store.revoke(linkId);
    return ok(null);
  });
}

/**
 * Closes the person's open round (#637): their limit first (`allow`, by their id, shared with making and revoking
 * links), then the database, which closes only the caller's own round and refuses with none open (`no_round`).
 */
export async function closeRaterRound(
  deps: { readonly store: RaterStore; readonly allow: RateLimiter },
  userId: string,
): Promise<RaterResult<ClosedRound>> {
  const limit = deps.allow(userId);
  if (!limit.ok) return refused('rate_limited', { retryAfterMs: limit.retryAfterMs });
  return guard(async () => ok(await deps.store.closeRound()));
}

/** What a token opens; a token of the wrong shape names no link and asks nothing of the database. */
export async function openRaterLink(store: RaterLinkStore, token: unknown): Promise<RaterResult<RaterLinkView>> {
  if (!isRaterToken(token)) return refused('no_link');
  return guard(async () => {
    const view = await store.open(token);
    return view ? ok(view) : refused('no_link');
  });
}

/** What the rater page sends: the token, the answers, and the 18+ confirmation. */
export interface RaterSubmission {
  readonly token: unknown;
  readonly answers: unknown;
  readonly adult: unknown;
}

/**
 * Answers a link once: the token's shape, the 18+ confirmation, the link still waiting (its form read again, never
 * taken from the page), and every answer against its question (`invalid_answers`, by question), then the database,
 * which checks all of it again in one transaction.
 */
export async function answerRaterLink(store: RaterLinkStore, submission: RaterSubmission): Promise<RaterResult> {
  const { token, answers, adult } = submission;
  if (!isRaterToken(token)) return refused('no_link');
  if (adult !== true) return refused('adult_required');
  return guard(async () => {
    const view = await store.open(token);
    if (!view) return refused('no_link');
    if (view.state !== 'open') return refused(view.state === 'answered' ? 'already_answered' : 'closed');
    const problems = raterAnswerProblems(view.form, answers);
    if (Object.keys(problems).length > 0) return refused('invalid_answers', { answers: problems });
    await store.submit(token, answers, true);
    return ok(null);
  });
}

/** Withdraws a rater's answer, or declines, by the link; a token that names no link is `no_link`. */
export async function withdrawRaterLink(store: RaterLinkStore, token: unknown): Promise<RaterResult> {
  if (!isRaterToken(token)) return refused('no_link');
  return guard(async () => ((await store.withdraw(token)) ? ok(null) : refused('no_link')));
}
