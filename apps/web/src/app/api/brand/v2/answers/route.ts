import { handleSaveAnswersV2 } from '@/modules/brand/server/answers-v2-route';

/** Saves answers to the person's take of one of the five brand tests (#617), as each is given and as the page closes. */
export function POST(request: Request) {
  return handleSaveAnswersV2(request);
}
