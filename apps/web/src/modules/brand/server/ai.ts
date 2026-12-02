import 'server-only';
// The brand AI as the interview and the analyses use it (#542): an adapter of the brand module's `BrandAi` port on the
// gateway (`modules/brand-ai`, #540), which checks the session, the person's daily budget, the request's size, the
// output's shape and the clinical rules itself, and answers a failure rather than throwing. What reaches it is the
// prompt input the domain built (`domain/ai-input.ts`): only what the task needs, never the person's name or email.
import { runBrandTask } from '@/modules/brand-ai/server/gateway';
import type { PersonData } from '@/modules/brand-ai/server/gateway';
import type { BrandAi } from '../application/ports';
import type { PromptInput } from '../domain/ai-input';

/** The gateway's one function, as this adapter calls it; a test hands in one on the fake AI. */
export type RunBrandTask = typeof runBrandTask;

/** The prompt input as the gateway's envelope: the same fields, as plain JSON (the brand book's sections too, #543). */
export const personData = (input: PromptInput): PersonData => JSON.parse(JSON.stringify(input)) as PersonData;

/**
 * The brand AI on `run` (the gateway's `runBrandTask`): the interview's questions as their words, an analysis as the
 * gateway checked it, each with the model and the prompt's version; a failure as the gateway's kind only, never the
 * model's words.
 */
export function brandAiOn(run: RunBrandTask = runBrandTask): BrandAi {
  return {
    async interview(input) {
      const outcome = await run({ kind: 'interview', data: personData(input) });
      if (!outcome.ok) return { ok: false, failure: outcome.failure.kind };
      const { model, promptVersion } = outcome.meta;
      return { ok: true, value: outcome.value.questions.map((question) => question.text), model, promptVersion };
    },
    async analysis(kind, input) {
      const outcome = await run({ kind: 'analysis', analysis: kind, data: personData(input) });
      if (!outcome.ok) return { ok: false, failure: outcome.failure.kind };
      const { model, promptVersion } = outcome.meta;
      return { ok: true, value: outcome.value, model, promptVersion };
    },
  };
}

/** The brand AI on the gateway, for the brand book's Server Actions. */
export const brandAi: BrandAi = brandAiOn();
