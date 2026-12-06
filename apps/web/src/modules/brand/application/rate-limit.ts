// A sliding-window rate limiter (#541): at most `limit` writes in any `windowMs` for each key, the clock injected so a
// test can move it. It keeps each key's recent times in memory, so it is per server instance: enough to stop a stuck
// page, a script or a held-down key from flooding the database, with the database's own checks standing behind it.
import type { RateLimiter } from './ports';

/** How a limiter counts. */
export interface SlidingWindow {
  /** The most writes allowed in any window. */
  readonly limit: number;
  /** The window, in milliseconds. */
  readonly windowMs: number;
  /** The clock, in milliseconds. */
  readonly now?: () => number;
  /** At most this many keys are remembered; the one written to longest ago goes first. */
  readonly remembered?: number;
}

/** A {@link RateLimiter} that allows `limit` writes per key in any `windowMs`, and says how long to wait after that. */
export function slidingWindowLimiter({
  limit,
  windowMs,
  now = Date.now,
  remembered = 10_000,
}: SlidingWindow): RateLimiter {
  const times = new Map<string, number[]>();
  return (key) => {
    const at = now();
    const recent = (times.get(key) ?? []).filter((time) => at - time < windowMs);
    if (recent.length >= limit) {
      times.set(key, recent);
      return { ok: false, retryAfterMs: Math.max(1, windowMs - (at - (recent[0] ?? at))) };
    }
    recent.push(at);
    // Re-inserted, so the map's order is the order of the last write: the oldest key is the first.
    times.delete(key);
    times.set(key, recent);
    if (times.size > remembered) times.delete(times.keys().next().value as string);
    return { ok: true };
  };
}
