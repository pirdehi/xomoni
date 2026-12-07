// Saving the five tests' answers from the browser (#617): the four tests' saver (`answer-saver.ts`: one request at a
// time, the latest value of each key, *Try again* after a failure, `keepalive` as the page closes), posting to the five
// tests' route with the test's key beside the take's id.
import type { JsonValue } from '../domain/answers-v2';
import { ANSWERS_V2_API_PATH } from '../domain/answer-write-v2';
import { type SendAnswers, postAnswers } from './answer-saver';

/** Sends a v2 take's answers for the test `test` to the site's route, with the page's own cookies. */
export function sendAnswersV2(test: string, fetcher: typeof fetch = fetch): SendAnswers<JsonValue> {
  return (sessionId, answers, { keepalive }) =>
    postAnswers(ANSWERS_V2_API_PATH, { test, sessionId, answers }, keepalive, fetcher);
}
