import { handleRaterPost } from '@/modules/brand/server/rater-route';

/** A rater's answers or withdrawal, by their link's token, with no account (#619, ADR-0060). */
export function POST(request: Request) {
  return handleRaterPost(request);
}
