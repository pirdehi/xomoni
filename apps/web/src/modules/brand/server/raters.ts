import 'server-only';
// Other people's view, invited by link (#619, ADR-0061), on the server: what the person's page reads and the work of
// its three Server Actions (making links, revoking one, closing the round, #637), which `actions.ts` exposes; and what the rater's page reads by
// the token alone. The person's side is the brand book's, behind its switch and its session check; the rater's needs
// no account, is on while the brand book is on or in preview (`raterLinksOpen`), and is limited per address.
import { headers } from 'next/headers';
import { connection } from 'next/server';
import { notFound, redirect } from 'next/navigation';
import { createServerSupabase } from '@/shared/supabase/server';
import type { RateLimiter } from '../application/ports';
import { slidingWindowLimiter } from '../application/rate-limit';
import {
  type RaterLinkStore,
  type RaterStore,
  closeRaterRound,
  loadRaters,
  makeRaterLinks,
  openRaterLink,
  revokeRaterLink,
} from '../application/raters';
import { loadProfile } from '../application/use-cases';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import {
  type ClosedRound,
  type InviteField,
  type MadeLink,
  RATER_PROBLEM_MESSAGES,
  type RaterLinkView,
  type RaterOverview,
  type RaterProblem,
} from '../domain/raters';
import { BRAND_ROUTES } from '../domain/routes';
import { hasCurrentConsent } from '../domain/start';
import { supabaseRaterLinkStore, supabaseRaterStore } from '../infrastructure/supabase-rater-store';
import { type BrandDeps, brandDeps, requireBrandSession } from './access';
import { raterLinksOpen } from './flag';
import { raterLinkLimiter } from './limits';
import type { PageData } from './pages';

/** What the person's side needs; tests replace them. */
export interface RaterDeps {
  /** The brand book's access check's own. */
  readonly brand: BrandDeps;
  /** The person's links, as them. */
  readonly raters: () => Promise<RaterStore>;
  /** The person's limit on making and revoking links. */
  readonly allow: RateLimiter;
}

/** The request's own. */
export const raterDeps: RaterDeps = {
  // Read when used, not when this file loads: `actions.ts` imports it, and so does every test of the other actions.
  /** The brand book's own. */
  get brand() {
    return brandDeps;
  },
  /** The person's links on the request's Supabase session. */
  raters: async () => supabaseRaterStore(await createServerSupabase()),
  /** The person's limit on making and revoking links. */
  get allow() {
    return raterLinkLimiter;
  },
};

/** The message for `problem`, with the store's detail logged when it is an unexpected failure. */
function messageFor(problem: RaterProblem, action: string, detail?: string): string {
  if (problem === 'failed') console.error(`brand: ${action} failed`, detail);
  return RATER_PROBLEM_MESSAGES[problem];
}

/** The person's page's data: their links, and the time it was read, for which links are worth a reminder. */
export interface RatersPage {
  readonly overview: RaterOverview;
  /** When the page was read, in milliseconds. */
  readonly now: number;
}

/**
 * `/brand/raters`: the person's links and how many are in each state. The brand book's access check first (its 404
 * while off, sign-in, the two-step code); before the current consent, the start page.
 */
export async function ratersPageData(deps: RaterDeps = raterDeps): Promise<PageData<RatersPage>> {
  const { store } = await requireBrandSession(BRAND_ROUTES.raters, deps.brand);
  const profile = await loadProfile(store);
  if (!profile.ok) {
    console.error('brand: raters could not load', profile.problem, profile.detail);
    return { ok: false, message: LOAD_FAILED_MESSAGE };
  }
  if (!hasCurrentConsent(profile.value)) redirect(BRAND_ROUTES.start);
  const result = await loadRaters(await deps.raters());
  if (!result.ok) {
    console.error('brand: raters could not load', result.problem, result.detail);
    return { ok: false, message: LOAD_FAILED_MESSAGE };
  }
  return { ok: true, data: { overview: result.value, now: Date.now() } };
}

/** What making links hands back to the page: the new links, once, or why not. */
export interface RaterLinksState {
  /** The links just made, with their tokens: shown once, never again. */
  readonly made?: readonly MadeLink[];
  /** A message for the whole form. */
  readonly error?: string;
  /** The wrong fields, with their messages. */
  readonly fields?: Partial<Record<InviteField, string>>;
}

/** Makes links from the page's form (`count`, `shownName`, `label-N`). Before consent, the start page. */
export async function makeRaterLinksWork(form: unknown, deps: RaterDeps = raterDeps): Promise<RaterLinksState> {
  const { viewer } = await requireBrandSession(BRAND_ROUTES.raters, deps.brand);
  const fields = form instanceof FormData ? Object.fromEntries(form.entries()) : {};
  const result = await makeRaterLinks({ store: await deps.raters(), allow: deps.allow }, viewer.id, fields);
  if (result.ok) return { made: result.value };
  if (result.problem === 'consent_required') redirect(BRAND_ROUTES.start);
  if (result.fields) return { fields: result.fields };
  return { error: messageFor(result.problem, 'make rater links', result.detail) };
}

/** What revoking hands back: done, or why not. */
export interface RevokeState {
  readonly revoked?: boolean;
  readonly error?: string;
}

/** Revokes one of the person's links not answered (`linkId`, untrusted). */
export async function revokeRaterLinkWork(linkId: unknown, deps: RaterDeps = raterDeps): Promise<RevokeState> {
  const { viewer } = await requireBrandSession(BRAND_ROUTES.raters, deps.brand);
  const result = await revokeRaterLink({ store: await deps.raters(), allow: deps.allow }, viewer.id, linkId);
  return result.ok ? { revoked: true } : { error: messageFor(result.problem, 'revoke rater link', result.detail) };
}

/** What closing the round hands back: the round closed, or why not. */
export interface CloseRoundState {
  readonly closed?: ClosedRound;
  readonly error?: string;
}

/** Closes the person's open round (#637); only theirs, since the database closes the caller's own. */
export async function closeRaterRoundWork(deps: RaterDeps = raterDeps): Promise<CloseRoundState> {
  const { viewer } = await requireBrandSession(BRAND_ROUTES.raters, deps.brand);
  const result = await closeRaterRound({ store: await deps.raters(), allow: deps.allow }, viewer.id);
  return result.ok
    ? { closed: result.value }
    : { error: messageFor(result.problem, 'close rater round', result.detail) };
}

// ── The rater's page ──────────────────────────────────────────────────────────────────────────

/**
 * The most rater pages one address opens in a minute: a rater opens their link a few times; 30 leaves room for a
 * shared office address, and stops a script trying tokens (each has 256 random bits, so none would be found anyway).
 */
export const RATER_PAGE_OPENS_PER_MINUTE = 30;

const pageLimiter = slidingWindowLimiter({ limit: RATER_PAGE_OPENS_PER_MINUTE, windowMs: 60_000 });

/**
 * The address a request came from, as Vercel's edge sets it (`x-real-ip`, else the first `x-forwarded-for`); `unknown`
 * when there is none, so every such request shares one limit.
 */
export function clientAddress(get: (name: string) => string | null): string {
  const real = get('x-real-ip')?.trim();
  if (real) return real;
  const first = get('x-forwarded-for')?.split(',')[0]?.trim();
  return first || 'unknown';
}

/** What the rater page needs; tests replace them. */
export interface RaterPageDeps {
  /** Whether rater links work now (`raterLinksOpen`). */
  readonly open: () => Promise<boolean>;
  /** The links, by token, as whoever the request is. */
  readonly links: () => Promise<RaterLinkStore>;
  /** The request's address, the key of its limit. */
  readonly address: () => Promise<string>;
  /** The limit on opens per address. */
  readonly allow: RateLimiter;
}

/** The request's own: the switch, the store with whatever session the request has, the address and its limit. */
export const raterPageDeps: RaterPageDeps = {
  /** The switch, for this request. */
  open: () => raterLinksOpen(),
  /** The links on the request's Supabase session, signed in or not. */
  links: async () => supabaseRaterLinkStore(await createServerSupabase()),
  /** The address Vercel's edge saw; at request time only, never in a prerender (Cache Components). */
  address: async () => {
    await connection();
    const list = await headers();
    return clientAddress((name) => list.get(name));
  },
  allow: pageLimiter,
};

/** What the rater page shows: the link, or why it can't. */
export type RaterPageData =
  | { readonly ok: true; readonly link: RaterLinkView }
  | { readonly ok: false; readonly problem: RaterProblem; readonly message: string };

/**
 * `/rate/<token>`: what the link opens. The site's 404 while rater links are off, and for a token that names no link
 * (so a guess learns nothing, and nobody learns the feature exists); too many opens from one address are told to wait.
 */
export async function raterLinkPageData(token: string, deps: RaterPageDeps = raterPageDeps): Promise<RaterPageData> {
  if (!(await deps.open())) notFound();
  const limit = deps.allow(await deps.address());
  if (!limit.ok) return { ok: false, problem: 'too_many_requests', message: RATER_PROBLEM_MESSAGES.too_many_requests };
  const result = await openRaterLink(await deps.links(), token);
  if (result.ok) return { ok: true, link: result.value };
  if (result.problem === 'no_link') notFound();
  return { ok: false, problem: result.problem, message: messageFor(result.problem, 'open rater link', result.detail) };
}
