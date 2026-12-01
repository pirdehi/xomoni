import { handleSaveAnswers } from '@/modules/brand/server/answers-route';

/** Saves answers to one of the person's brand tests in progress (#541), as each is given and as the page closes. */
export function POST(request: Request) {
  return handleSaveAnswers(request);
}
