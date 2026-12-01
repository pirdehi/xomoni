import 'server-only';
// The brand data download's limit (#547): at most `max` downloads in any `windowMs` per person, a sliding window. Kept
// in this server instance's memory, as billing's *Refresh* is (#421): enough to stop a stuck button or a script from
// reading every row again and again; each download is still the person's own, with their own session.
import type { Allowance } from '../application/my-data';
import { BRAND_EXPORT_LIMIT } from '../domain/my-data';

/** At most this many people are remembered; the one heard from longest ago goes first. */
const REMEMBERED = 10_000;

/**
 * A limiter of `max` attempts in any `windowMs` for each key, with the clock `now`: it answers whether this attempt
 * may go ahead, and counts it if so, or how long until the oldest attempt leaves the window. A refused attempt isn't
 * counted, so waiting is always enough.
 */
export function windowLimiter(
  max: number = BRAND_EXPORT_LIMIT.max,
  windowMs: number = BRAND_EXPORT_LIMIT.minutes * 60_000,
  now: () => number = Date.now,
) {
  const seen = new Map<string, number[]>();
  return (key: string): Allowance => {
    const at = now();
    const recent = (seen.get(key) ?? []).filter((time) => at - time < windowMs);
    seen.delete(key);
    if (recent.length >= max) {
      seen.set(key, recent);
      return { allowed: false, retryAfterMs: windowMs - (at - (recent[0] ?? at)) };
    }
    seen.set(key, [...recent, at]);
    if (seen.size > REMEMBERED) seen.delete(seen.keys().next().value as string);
    return { allowed: true };
  };
}
