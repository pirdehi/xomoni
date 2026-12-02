// Where a sign-up lands (#544). With the brand book on, a new account starts with it: an email sign-up's confirmation
// and a Google sign-in go through `/auth/landing`, which sends a new account to the brand book's start unless it asked
// for another page (such as /connect or /welcome, from the extension), and everyone else where they were going. A
// password sign-in never asks: an account's first sign-in is its email's confirmation or its first Google sign-in. Pure.
import { BRAND_ROUTES } from './routes';
import type { BrandProfile } from './start';

/** Where a sign-in lands when it asked for no page: auth's `/dashboard`. A `next` of it is no choice of page. */
export const DEFAULT_LANDING = '/dashboard';

/**
 * How long after its email is confirmed an account counts as new: the landing follows the confirmation or Google's
 * first sign-in within seconds, and half an hour leaves room for a slow network while no returning account fits in it.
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
 * Where a sign-up lands, from `next`, a same-site path already checked: a new account that asked for no page goes to the
 * brand book's start; a page it asked for wins, and anyone else goes to `next`.
 */
export function landingFor(next: string, newAccount: boolean): string {
  return newAccount && next === DEFAULT_LANDING ? BRAND_ROUTES.start : next;
}
