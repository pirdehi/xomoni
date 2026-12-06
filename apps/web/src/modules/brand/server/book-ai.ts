import 'server-only';
// The brand AI as the brand book uses it (#543): an adapter of the `BookAi` port on the gateway (`modules/brand-ai`,
// #540), like the interview's and the analyses' (`ai.ts`). One section per call, from the prompt input the domain
// built (`domain/book-generation.ts`): the person's data, their analyses and the sections written so far, never their
// name, email, the book's title or the cover. A failure comes back as the gateway's kind only.
import { runBrandTask } from '@/modules/brand-ai/server/gateway';
import type { BookAi } from '../application/book-ports';
import { type RunBrandTask, personData } from './ai';

/** The brand book's AI on `run` (the gateway's `runBrandTask`): a section as the gateway checked it, or the failure. */
export function bookAiOn(run: RunBrandTask = runBrandTask): BookAi {
  return {
    async section(key, input) {
      const outcome = await run({ kind: 'section', section: key, data: personData(input) });
      if (!outcome.ok) return { ok: false, failure: outcome.failure.kind };
      const { model, promptVersion } = outcome.meta;
      return { ok: true, value: outcome.value, model, promptVersion };
    },
  };
}

/** The brand book's AI on the gateway, for its Server Actions. */
export const bookAi: BookAi = bookAiOn();
