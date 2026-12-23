// Where a sign-in lands (#544, #565). With the brand book on, the brand roadmap is home: an email sign-up's
// confirmation, a Google sign-in and a password sign-in that asked for no page all go through `/auth/landing`, which
// sends every account to the roadmap, new or not, whatever its stage, unless it asked for another page (such as
// /connect or /welcome, from the extension), which wins. A new account is also recorded as signed up, once (#544): the
// 30-minute window below decides only that, no longer where it lands. Pure.
import { BRAND_ROUTES } from './routes';
import type { BrandProfile } from './start';

/** Where a sign-in lands when it asked for no page: auth's `/dashboard`. A `next` of it is no choice of page. */
export const DEFAULT_LANDING = '/dashboard';

/**
 * How long after its email is confirmed an account counts as new, to record it as signed up (#544): the landing follows
 * the confirmation or Google's first sign-in within seconds, and half an hour leaves room for a slow network while no
 * returning account fits in it. Where an account lands no longer depends on it (#565).
 */
export const NEW_ACCOUNT_WINDOW_MS = 30 * 60 * 1000;

/** How far ahead of this server's clock an account's dates may be and still count: Supabase Auth's clock and ours differ a little. */
export const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** When an account was made, and when its email was confirmed (null before), as Supabase Auth keeps them (ISO 8601). */
export interface AccountDates {
  readonly createdAt: string;
  readonly confirmedAt: string | null;
}

/**
 * Whether an account is new (#544): it has no brand profile yet, and its email was confirmed (or, without that date, the
 * account made) within the last {@link NEW_ACCOUNT_WINDOW_MS} at `now` (milliseconds since 1970). An email sign-up's
 * confirmation and Google's first sign-in both confirm the email, so an account signing up now is new, and one that
 * signed up earlier, or already has a brand profile (the landing records `signed_up`, which makes one), is not. A date
 * that can't be read is not new.
 */
export function isNewAccount(account: AccountDates, profile: BrandProfile | null, now: number): boolean {
  if (profile !== null) return false;
  const since = Date.parse(account.confirmedAt ?? account.createdAt);
  if (!Number.isFinite(since)) return false;
  const age = now - since;
  return age >= -CLOCK_SKEW_MS && age <= NEW_ACCOUNT_WINDOW_MS;
}

/**
 * Where a sign-in lands with the brand book on (#565), from `next`, a same-site path already checked: home, the brand
 * roadmap, when it asked for no page ({@link DEFAULT_LANDING}); the page it asked for otherwise. The same for every
 * account, new or not, at any stage: the roadmap shows the steps until the book is ready, and the brand after it.
 */
export function landingFor(next: string): string {
  return next === DEFAULT_LANDING ? BRAND_ROUTES.journey : next;
}
