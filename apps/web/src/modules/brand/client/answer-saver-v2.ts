// Saving the five tests' answers from the browser (#617): the four tests' saver (`answer-saver.ts`: one request at a
// time, the latest value of each key, a failed write sent again ahead of newer answers, *Try again* after a failure,
// `keepalive` as the page closes), posting to the five tests' route with the test's key beside the take's id. An answer
// inside a gated section refused only because its opt-in or mood check isn't saved yet ("Open this section first.")
// came too early, and goes again after the rest (`tooEarlyV2`), never dropped.
import { ANSWER_V2_PROBLEMS, type JsonValue } from '../domain/answers-v2';
import { ANSWERS_V2_API_PATH } from '../domain/answer-write-v2';
import { type SendAnswers, postAnswers } from './answer-saver';

/** Sends a v2 take's answers for the test `test` to the site's route, with the page's own cookies. */
export function sendAnswersV2(test: string, fetcher: typeof fetch = fetch): SendAnswers<JsonValue> {
  return (sessionId, answers, { keepalive }) =>
    postAnswers(ANSWERS_V2_API_PATH, { test, sessionId, answers }, keepalive, fetcher);
}

/**
 * Whether the server refused an answer only for coming before what it needs (its section's opt-in, or the mood check
 * before): the saver's `retryable`. Every other refusal is the answer's own.
 */
export function tooEarlyV2(_itemKey: string, message: string): boolean {
  return message === ANSWER_V2_PROBLEMS.gate_closed;
}
