import 'server-only';
// The brand book's limits per person (#543), as the interview's and the analyses' (`limits.ts`): sliding windows in
// each server instance's memory, with the brand AI's daily budget (`BRAND_AI_DAILY_CALLS`) and the database's rules
// standing behind them. One piece of book work runs at a time per person, with the brand module's `brandOnce`.
import { slidingWindowLimiter } from '../application/rate-limit';

/**
 * The most requests to make the book a person sends in a minute: starting it, each section, and putting it together.
 * The page makes the twenty sections one after another; the brand AI takes seconds for each, and the fake AI in the
 * tests answers at once, so 40 leaves room for a whole book and a few retries, and still stops a reload loop. Each
 * section that reaches the model also counts against the daily budget.
 */
export const BOOK_AI_REQUESTS_PER_MINUTE = 40;

/**
 * The most saves, restores and exports a person sends in a minute. Each makes a version or an event; a person makes
 * one every few seconds at most, so 20 leaves room for quick ones and a retry, and stops a script.
 */
export const BOOK_WRITES_PER_MINUTE = 20;

/** The per-person limit on requests to make the book. */
export const bookAiLimiter = slidingWindowLimiter({ limit: BOOK_AI_REQUESTS_PER_MINUTE, windowMs: 60_000 });

/** The per-person limit on saves, restores and exports. */
export const bookWriteLimiter = slidingWindowLimiter({ limit: BOOK_WRITES_PER_MINUTE, windowMs: 60_000 });
