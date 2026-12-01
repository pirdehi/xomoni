// Retry with exponential backoff and jitter (#540, ADR-0015 §3), for the model client: Z.ai's free tier allows about
// one request at a time, so a 429 is expected, and several servers backing off by the same steps would collide again.
// Pure: the random draw and the clock are the caller's.

/** How the model client retries: at most `maxAttempts` tries, waiting about `baseMs`, then twice that, up to `capMs`. */
export interface BackoffPolicy {
  /** Tries in all, the first included. */
  maxAttempts: number;
  /** The wait before the second try, before jitter. */
  baseMs: number;
  /** The longest wait between two tries, before jitter and without a `Retry-After`. */
  capMs: number;
}

/** Four tries, about 1, 2 and 4 seconds apart: within the gateway's deadlines, and kind to a free tier. */
export const DEFAULT_BACKOFF: BackoffPolicy = { maxAttempts: 4, baseMs: 1_000, capMs: 8_000 };

/**
 * The wait before try `attempt + 1`, after `attempt` tries failed (1-based), with "equal jitter": half the exponential
 * step for sure, the other half drawn from `random()` (in [0, 1)). So two servers that failed together spread apart,
 * and none retries at once. A server's `Retry-After` (`retryAfterMs`) is a floor, never shortened.
 */
export function backoffDelay(
  attempt: number,
  policy: BackoffPolicy,
  random: () => number,
  retryAfterMs: number | null = null,
): number {
  const step = Math.min(policy.capMs, policy.baseMs * 2 ** Math.max(0, attempt - 1));
  const jittered = Math.round(step / 2 + random() * (step / 2));
  return Math.max(jittered, retryAfterMs ?? 0);
}

/**
 * A `Retry-After` header in milliseconds: whole seconds (`"3"`), or an HTTP date relative to `now`. Null when absent,
 * unreadable or in the past. Capped at a minute, so a strange header can't hold a request.
 */
export function retryAfterMs(header: string | null, now: number): number | null {
  if (header === null) return null;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Math.min(Number(value) * 1_000, 60_000);
  const at = Date.parse(value);
  if (Number.isNaN(at) || at <= now) return null;
  return Math.min(at - now, 60_000);
}
