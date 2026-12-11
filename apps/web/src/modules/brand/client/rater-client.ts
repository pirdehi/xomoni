// The rater page's requests from the browser (#619): its answers or its withdrawal, to `POST /api/rate`, with the token
// in the body (never a cookie: a rater has no account). Each refusal comes back as its problem and message, and the
// answers' problems by question; a request that didn't get through is `failed`.
import type { RaterAnswerProblem, RaterAnswers } from '../domain/rater-form';
import { RATER_API_PATH, RATER_PROBLEM_MESSAGES, type RaterProblem } from '../domain/raters';

/** What a request came to. */
export type RaterReply =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly problem: RaterProblem;
      readonly message: string;
      /** Answers that don't fit, by question key. */
      readonly answers?: Readonly<Record<string, RaterAnswerProblem>>;
    };

const PROBLEMS = new Set(Object.keys(RATER_PROBLEM_MESSAGES));

async function post(body: unknown, send: typeof fetch): Promise<RaterReply> {
  let response: Response;
  try {
    response = await send(RATER_API_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    return { ok: false, problem: 'failed', message: RATER_PROBLEM_MESSAGES.failed };
  }
  const reply = (await response.json().catch(() => null)) as {
    ok?: unknown;
    problem?: unknown;
    error?: unknown;
    answers?: unknown;
  } | null;
  if (response.ok && reply?.ok === true) return { ok: true };
  const problem: RaterProblem =
    typeof reply?.problem === 'string' && PROBLEMS.has(reply.problem) ? (reply.problem as RaterProblem) : 'failed';
  const answers =
    typeof reply?.answers === 'object' && reply.answers !== null
      ? (reply.answers as Record<string, RaterAnswerProblem>)
      : undefined;
  return { ok: false, problem, message: RATER_PROBLEM_MESSAGES[problem], ...(answers ? { answers } : {}) };
}

/** Sends a rater's answers for the link `token`, with their 18+ confirmation. */
export function sendRaterAnswers(
  token: string,
  answers: RaterAnswers,
  adult: boolean,
  send: typeof fetch = fetch,
): Promise<RaterReply> {
  return post({ action: 'submit', token, answers, adult }, send);
}

/** Withdraws a rater's answers, or declines, for the link `token`. */
export function withdrawRaterAnswers(token: string, send: typeof fetch = fetch): Promise<RaterReply> {
  return post({ action: 'withdraw', token }, send);
}
