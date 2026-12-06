import 'server-only';
// The brand AI as the interview, the analyses (#542) and the coach (#546) use it: an adapter of the brand module's
// `BrandAi` port on the gateway (`modules/brand-ai`, #540), which checks the session, the person's daily budget, the
// request's size, the output's shape, the domain guardrail and the clinical rules itself, and answers a failure rather
// than throwing. What reaches it is the prompt input the domain built (`domain/ai-input.ts`): only what the task needs,
// never the person's name or email.
import { SAFE_FALLBACK, brandAiCallsLeft, runBrandTask } from '@/modules/brand-ai/server/gateway';
import type { PersonData } from '@/modules/brand-ai/server/gateway';
import type { BrandAi } from '../application/ports';
import type { CoachInput, PromptInput } from '../domain/ai-input';

/** The gateway's one function, as this adapter calls it; a test hands in one on the fake AI. */
export type RunBrandTask = typeof runBrandTask;

/** The gateway's count of the person's calls left today, as this adapter reads it; a test hands in its own. */
export type CallsLeft = typeof brandAiCallsLeft;

/** The prompt input as the gateway's envelope: the same fields, as plain JSON (the brand book's sections too, #543). */
export const personData = (input: PromptInput | CoachInput): PersonData =>
  JSON.parse(JSON.stringify(input)) as PersonData;

/**
 * The brand AI on `run` (the gateway's `runBrandTask`) and `callsLeft`: the interview's questions as their words, an
 * analysis as the gateway checked it, each with the model and the prompt's version; the coach's answer, refusal or
 * safe fallback; the calls left today. A failure is the gateway's kind only, never the model's words.
 */
export function brandAiOn(run: RunBrandTask = runBrandTask, callsLeft: CallsLeft = brandAiCallsLeft): BrandAi {
  return {
    safeFallback: SAFE_FALLBACK,
    async coach(question, history, input) {
      const outcome = await run({
        kind: 'coach',
        question,
        history: history.map(({ role, content }) => ({ role, content })),
        data: personData(input),
      });
      if (!outcome.ok) return { ok: false, failure: outcome.failure.kind };
      const { model, promptVersion } = outcome.meta;
      const { answer, inDomain, guarded } = outcome.value;
      return { ok: true, value: { answer, inDomain, guarded }, model, promptVersion };
    },
    callsLeftToday: () => callsLeft(),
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
