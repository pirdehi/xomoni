import 'server-only';
// The interview's, the analyses' (#542) and the coach's (#546) limits per person, as the answers route keeps its own
// (#541): sliding windows in each server instance's memory, enough to stop a stuck page, a reload loop or a script,
// with the brand AI's daily budget (`BRAND_AI_DAILY_CALLS`) and the database's rules standing behind them. And one
// piece of work at a time per person and task, so a double click or a second tab never makes the same AI call twice.
import { oneAtATime } from '../application/one-at-a-time';
import { slidingWindowLimiter } from '../application/rate-limit';

/**
 * The most interview answers and finishes a person sends in a minute. An answer takes a person ten seconds or more to
 * write; 30 leaves room for quick ones and a retry, and stops a script.
 */
export const INTERVIEW_WRITES_PER_MINUTE = 30;

/**
 * The most requests for the brand AI a person sends in a minute: starting the interview, making or updating an
 * analysis, and their retries. The analyses' page asks for three at once, and an update three more; 12 leaves room for
 * a few retries and stops a reload loop. Each request that reaches the model also counts against the daily budget.
 */
export const AI_REQUESTS_PER_MINUTE = 12;

/** The per-person limit on interview answers and finishes. */
export const interviewLimiter = slidingWindowLimiter({ limit: INTERVIEW_WRITES_PER_MINUTE, windowMs: 60_000 });

/** The per-person limit on requests for the brand AI. */
export const aiLimiter = slidingWindowLimiter({ limit: AI_REQUESTS_PER_MINUTE, windowMs: 60_000 });

/**
 * The most questions a person asks the coach in a minute (#546). A question takes a few seconds to write and the
 * answer a few more to come; 10 leaves room for quick follow-ups and a retry, and stops a script. Each question also
 * costs two of the day's brand AI calls.
 */
export const COACH_QUESTIONS_PER_MINUTE = 10;

/** The per-person limit on coach questions. */
export const coachLimiter = slidingWindowLimiter({ limit: COACH_QUESTIONS_PER_MINUTE, windowMs: 60_000 });

/**
 * The most links a person makes or revokes in a minute (#619): a batch of links and a few revocations take a few
 * clicks; 20 stops a script, with the database's ten live links and thirty a day behind it.
 */
export const RATER_LINK_WRITES_PER_MINUTE = 20;

/** The per-person limit on making and revoking rater links. */
export const raterLinkLimiter = slidingWindowLimiter({ limit: RATER_LINK_WRITES_PER_MINUTE, windowMs: 60_000 });

/** One interview write, one making of each analysis, and one coach question, at a time per person, in this instance. */
export const brandOnce = oneAtATime();
