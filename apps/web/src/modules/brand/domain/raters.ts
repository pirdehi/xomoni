// Other people's view of a person, invited by link (#619, ADR-0061): the links' rules, their states as the person sees
// them, the request to make links, the pooled view's shape, a rater link's address and token, the reminders' rule and
// words, and why something didn't happen. The database holds the same numbers (`brand_rater_*` in
// supabase/migrations/*_brand_raters.sql) and enforces them; these are for the pages. Pure.
import { z } from 'zod';
import { type RaterForm, raterFormSchema } from './rater-form';
import { charCount } from './text';

/** The links' numbers, as the database enforces them. */
export const RATER_LIMITS = {
  /** Nothing of the raters' answers is shown to the person under this many; a group or an option needs it too. */
  release: 3,
  /** The fewest links the page suggests making: the release's number. */
  suggested: 3,
  /** The most links waiting or answered at a time (revoked, withdrawn and expired ones don't count). */
  live: 10,
  /** The most links made in any 24 hours, revoked ones counted. */
  perDay: 30,
  /** How long a link works, in days. */
  days: 14,
  /** After how many days a waiting link is worth a reminder: the soft deadline. */
  remindAfterDays: 7,
  /** The longest name the raters see, and the longest label of a link. */
  nameLength: 60,
} as const;

/** A rater link's token: 32 random bytes as base64url, 43 characters. */
export const RATER_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Whether `value` has a rater token's shape; a token of any other shape names no link. */
export function isRaterToken(value: unknown): value is string {
  return typeof value === 'string' && RATER_TOKEN.test(value);
}

/** Where a rater link leads: the rater's page, outside the brand book's signed-in pages. */
export const RATER_PAGE_PREFIX = '/rate';

/** The path of the rater page for `token`. */
export function raterLinkPath(token: string): string {
  return `${RATER_PAGE_PREFIX}/${encodeURIComponent(token)}`;
}

/** The whole link to give a rater: the site's origin and {@link raterLinkPath}. */
export function raterLinkUrl(origin: string, token: string): string {
  return new URL(raterLinkPath(token), origin).toString();
}

/** The route the rater page sends answers and withdrawals to. */
export const RATER_API_PATH = '/api/rate';

/**
 * A link's state as the person sees it: `waiting` for an answer, `answered`, `expired` (never answered, past its date)
 * or `closed` (revoked, or withdrawn by the rater: one word, so a withdrawal isn't singled out).
 */
export type RaterLinkState = 'waiting' | 'answered' | 'expired' | 'closed';

const linkSchema = z.object({
  id: z.string(),
  label: z.string().nullable(),
  shown_name: z.string(),
  state: z.enum(['waiting', 'answered', 'expired', 'closed']),
  created_at: z.string(),
  expires_at: z.string(),
});

const overviewSchema = z.object({
  minimum: z.number().int(),
  live_limit: z.number().int(),
  form_ready: z.boolean(),
  round: z.object({
    status: z.enum(['none', 'open', 'closed']),
    opened_at: z.string().nullable(),
    closed_at: z.string().nullable(),
  }),
  counts: z.object({
    waiting: z.number().int(),
    answered: z.number().int(),
    expired: z.number().int(),
    closed: z.number().int(),
  }),
  released: z.boolean(),
  links: z.array(linkSchema),
});

/** One of the person's links, as their page shows it: never its token, which only its making returns. */
export interface RaterLink {
  readonly id: string;
  /** The person's own note of whom it is for; the rater never sees it. */
  readonly label: string | null;
  /** The name the rater sees the person called. */
  readonly shownName: string;
  readonly state: RaterLinkState;
  readonly createdAt: string;
  readonly expiresAt: string;
}

/**
 * The person's current round of links (#637): `none` before any link, `open` while it takes answers, `closed` once
 * the person closed it, which ended every link still waiting. Links made after closing open a new round.
 */
export interface RaterRoundState {
  readonly status: 'none' | 'open' | 'closed';
  readonly openedAt: string | null;
  readonly closedAt: string | null;
}

/** The person's raters at a glance (`brand_rater_overview`): their current round, the open one or the last closed. */
export interface RaterOverview {
  /** Whether the form is seeded, so links can be made. */
  readonly formReady: boolean;
  /** The current round. */
  readonly round: RaterRoundState;
  /** How many of the round's links are in each state. */
  readonly counts: Readonly<Record<RaterLinkState, number>>;
  /**
   * Whether the last closed round has at least {@link RATER_LIMITS.release} answers, so its pooled view is in the
   * perception report. Never true for an open round's answers.
   */
  readonly released: boolean;
  /** The round's links, in the order made: oldest first, a batch in the order of its labels. */
  readonly links: readonly RaterLink[];
}

/** The database's overview read with zod, or null when it isn't one. */
export function parseRaterOverview(value: unknown): RaterOverview | null {
  const result = overviewSchema.safeParse(value);
  if (!result.success) return null;
  const o = result.data;
  return {
    formReady: o.form_ready,
    round: { status: o.round.status, openedAt: o.round.opened_at, closedAt: o.round.closed_at },
    counts: o.counts,
    released: o.released,
    links: o.links.map((l) => ({
      id: l.id,
      label: l.label,
      shownName: l.shown_name,
      state: l.state,
      createdAt: l.created_at,
      expiresAt: l.expires_at,
    })),
  };
}

/**
 * How many more links the person may make now, within {@link RATER_LIMITS.live} for the open round: all of them when
 * no round is open, since the next link opens a new one.
 */
export function linksLeft(overview: Pick<RaterOverview, 'counts' | 'round'>): number {
  if (overview.round.status !== 'open') return RATER_LIMITS.live;
  return Math.max(0, RATER_LIMITS.live - overview.counts.waiting - overview.counts.answered);
}

/** Whether the person may close their round now: one is open. */
export function canCloseRound(overview: Pick<RaterOverview, 'round'>): boolean {
  return overview.round.status === 'open';
}

/** A round just closed (`brand_rater_close_round`): when, how many answered, and whether that is enough to show. */
export interface ClosedRound {
  readonly closedAt: string;
  readonly answered: number;
  readonly released: boolean;
}

const closedSchema = z.object({ closed_at: z.string(), answered: z.number().int().min(0), released: z.boolean() });

/** What `brand_rater_close_round` returned, or null when that isn't what came back. */
export function parseClosedRound(value: unknown): ClosedRound | null {
  const result = closedSchema.safeParse(value);
  return result.success
    ? { closedAt: result.data.closed_at, answered: result.data.answered, released: result.data.released }
    : null;
}

/**
 * The most recent name the person gave their raters, to fill the form again: the last link's, since the links come
 * oldest first. Empty when they made no link.
 */
export function lastShownName(overview: Pick<RaterOverview, 'links'>): string {
  return overview.links.at(-1)?.shownName ?? '';
}

/** A link just made: the only time its token is known outside the database. */
export interface MadeLink {
  readonly id: string;
  readonly token: string;
  readonly label: string | null;
  readonly expiresAt: string;
}

const madeSchema = z.array(
  z.object({
    id: z.string(),
    token: z.string().regex(RATER_TOKEN),
    label: z.string().nullable(),
    expires_at: z.string(),
  }),
);

/** The links `brand_rater_invite` returned, or null when that isn't what came back. */
export function parseMadeLinks(value: unknown): MadeLink[] | null {
  const result = madeSchema.safeParse(value);
  return result.success
    ? result.data.map((l) => ({ id: l.id, token: l.token, label: l.label, expiresAt: l.expires_at }))
    : null;
}

/** The fields of the form that makes links. */
export type InviteField = 'count' | 'shownName' | 'labels';

/** A request to make links, checked. */
export interface InviteRequest {
  readonly count: number;
  readonly shownName: string;
  /** One label per link, by position; null where none. */
  readonly labels: readonly (string | null)[];
}

/** A request read: the request, or each wrong field's message. */
export type InviteRead =
  | { readonly ok: true; readonly request: InviteRequest }
  | { readonly ok: false; readonly fields: Partial<Record<InviteField, string>> };

/**
 * Reads the form that makes links: `count` (1 to {@link RATER_LIMITS.live}), `shownName` (the name raters see, 1 to 60
 * characters, kept as typed but trimmed), and `label-0` … `label-9` (optional, each at most 60). Nothing else is read.
 */
export function readInviteRequest(fields: Readonly<Record<string, unknown>>): InviteRead {
  const problems: Partial<Record<InviteField, string>> = {};
  const count = Number(fields.count);
  if (!Number.isInteger(count) || count < 1 || count > RATER_LIMITS.live)
    problems.count = `Make 1 to ${String(RATER_LIMITS.live)} links.`;
  const name = typeof fields.shownName === 'string' ? fields.shownName.trim() : '';
  if (name === '') problems.shownName = 'Say the name your raters know you by.';
  else if (charCount(name) > RATER_LIMITS.nameLength)
    problems.shownName = `At most ${String(RATER_LIMITS.nameLength)} characters.`;
  const labels: (string | null)[] = [];
  const max = problems.count ? 0 : count;
  for (let i = 0; i < max; i++) {
    const raw = fields[`label-${String(i)}`];
    const label = typeof raw === 'string' ? raw.trim() : '';
    if (charCount(label) > RATER_LIMITS.nameLength)
      problems.labels = `A label has at most ${String(RATER_LIMITS.nameLength)} characters.`;
    labels.push(label === '' ? null : label);
  }
  if (Object.keys(problems).length > 0) return { ok: false, fields: problems };
  return { ok: true, request: { count, shownName: name, labels } };
}

/** What a rater link opens: the form while it waits, or that it was answered or is closed. */
export type RaterLinkView =
  | { readonly state: 'open'; readonly name: string; readonly expiresAt: string; readonly form: RaterForm }
  | { readonly state: 'answered' | 'closed'; readonly name: string };

const openSchema = z.union([
  z.object({ state: z.literal('open'), name: z.string(), expires_at: z.string(), form: raterFormSchema }),
  z.object({ state: z.enum(['answered', 'closed']), name: z.string() }),
]);

/** What `brand_rater_open` returned, read with zod: null when it names no link, or when it isn't one of these. */
export function parseRaterLink(value: unknown): RaterLinkView | null {
  if (value === null || value === undefined) return null;
  const result = openSchema.safeParse(value);
  if (!result.success) return null;
  const v = result.data;
  return v.state === 'open'
    ? { state: 'open', name: v.name, expiresAt: v.expires_at, form: v.form }
    : { state: v.state, name: v.name };
}

/**
 * Why something about raters didn't happen: the person's (`consent_required`, `no_form`, `too_many_links`,
 * `rate_limited`, `answered` for a link that can't be revoked, `not_found`, `no_round` when no round is open to close,
 * `signed_out`, `bad_input`) and the
 * rater's (`no_link`, `closed`, `already_answered`, `adult_required`, `own_link`, `invalid_answers`, `too_large`,
 * `too_many_requests`), and `failed` for anything else.
 */
export type RaterProblem =
  | 'consent_required'
  | 'no_form'
  | 'too_many_links'
  | 'rate_limited'
  | 'answered'
  | 'not_found'
  | 'no_round'
  | 'signed_out'
  | 'bad_input'
  | 'no_link'
  | 'closed'
  | 'already_answered'
  | 'adult_required'
  | 'own_link'
  | 'invalid_answers'
  | 'too_large'
  | 'too_many_requests'
  | 'failed';

/** What each problem says, calmly, to whoever met it. */
export const RATER_PROBLEM_MESSAGES: Readonly<Record<RaterProblem, string>> = {
  consent_required: 'Start your brand book and agree to how your answers are used first.',
  no_form: 'Inviting others isn’t open yet. Come back a little later.',
  too_many_links: `You can have at most ${String(RATER_LIMITS.live)} links waiting or answered.`,
  rate_limited: 'You made many links today. Try again tomorrow.',
  answered: 'This link was answered. Only the person who answered can withdraw it.',
  not_found: 'This link isn’t one of yours any more. Reload the page.',
  no_round: 'There is no open round to close. Reload the page.',
  signed_out: 'Sign in again to go on.',
  bad_input: 'Check the form and try again.',
  no_link: 'This link doesn’t work. Ask the person who sent it for a new one.',
  closed: 'This link is closed: it expired, or was withdrawn or revoked.',
  already_answered: 'This link was answered already. Each link takes one answer.',
  adult_required: 'Confirm you are 18 or older and agree to take part.',
  own_link: 'This link is for other people’s view of you, so you can’t answer it yourself.',
  invalid_answers: 'Some answers need another look.',
  too_large: 'Your answers are too long. Shorten them and send again.',
  too_many_requests: 'Too many tries from here. Wait a minute and try again.',
  failed: 'Something went wrong on our side. Try again in a moment.',
};

/** A store's failure: its problem, with the database's words for the logs only. */
export class RaterError extends Error {
  constructor(
    /** What to tell the person or the rater. */
    readonly problem: RaterProblem,
    detail: string,
  ) {
    super(detail);
    this.name = 'RaterError';
  }
}

/** The database's error, as Supabase gives it. */
export interface RaterDbError {
  readonly code?: string;
  readonly message?: string;
  readonly hint?: string | null;
}

const HINTS: Readonly<Record<string, RaterProblem>> = {
  consent_required: 'consent_required',
  no_form: 'no_form',
  too_many_links: 'too_many_links',
  rate_limited: 'rate_limited',
  answered: 'answered',
  no_round: 'no_round',
  closed: 'closed',
  adult_required: 'adult_required',
  own_link: 'own_link',
  invalid_answers: 'invalid_answers',
  bad_input: 'bad_input',
  second_factor_required: 'signed_out',
};

/**
 * The problem a database error stands for: its hint first, then a missing link or row (P0002, or 22P02 for an id that
 * isn't a uuid) as `notFound`, a refused caller (42501) as `signed_out`, and anything else `failed`.
 */
export function raterProblemOf(error: RaterDbError, notFound: RaterProblem = 'not_found'): RaterProblem {
  const hinted = error.hint ? HINTS[error.hint] : undefined;
  if (hinted) return hinted;
  if (error.code === 'P0002' || error.code === '22P02') return notFound;
  if (error.code === '42501') return 'signed_out';
  return 'failed';
}

const DAY_MS = 86_400_000;

/**
 * Whether a link is worth a reminder at `now`: still waiting, and either a week old ({@link RATER_LIMITS.remindAfterDays},
 * the soft deadline) or within two days of expiring (the hard one).
 */
export function needsReminder(link: Pick<RaterLink, 'state' | 'createdAt' | 'expiresAt'>, now: number): boolean {
  if (link.state !== 'waiting') return false;
  const age = now - Date.parse(link.createdAt);
  const left = Date.parse(link.expiresAt) - now;
  return age >= RATER_LIMITS.remindAfterDays * DAY_MS || left <= 2 * DAY_MS;
}

/** A day as the pages write it, in UTC so the server and the browser agree: `14 December 2026`. */
export function linkDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * A reminder the person sends themselves, in their own words and their own app: Xomoni keeps no rater's address and
 * no link, so the reminder points to the link they already sent.
 */
export function reminderText(expiresAt: string): string {
  return (
    'A gentle reminder: I’d value your honest view of how I come across. The link I sent you takes about ten ' +
    `minutes and works until ${linkDay(expiresAt)}. If you’d rather not, that’s fine too: the same link lets you decline.`
  );
}

/** The invitation the person sends with each link, in their own words and their own app. */
export function invitationText(url: string, expiresAt: string): string {
  return (
    'I’m working on my professional brand and would value your honest view of how I come across. It takes about ' +
    `ten minutes on your phone, needs no account, and I only ever see answers pooled with at least two others: ${url} ` +
    `(it works until ${linkDay(expiresAt)}).`
  );
}
