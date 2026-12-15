import 'server-only';
// The brand AI as the five tests' reports use it (#636): an adapter of the `ReportAi` port on the gateway
// (`modules/brand-ai`, #540), like the brand book's (`book-ai.ts`). One call per report and level, from the report's
// facts only (`domain/report-narrative-v2.ts`): never the person's name, email, answers or anything else. The gateway
// checks the budget first and the answer against the facts (the brand module's own grounding checks), with one retry;
// a failure comes back as the gateway's kind only.
import { runBrandTask } from '@/modules/brand-ai/server/gateway';
import type { ReportAi } from '../application/report-narrative-v2';
import type { RunBrandTask } from './ai';

/** The reports' AI on `run` (the gateway's `runBrandTask`): the narrative as the gateway checked it, or the failure. */
export function reportAiOn(run: RunBrandTask = runBrandTask): ReportAi {
  return {
    async narrative(test, level, input) {
      const outcome = await run({ kind: 'report', test, level, data: { report: input } });
      if (!outcome.ok) return { ok: false, failure: outcome.failure.kind };
      const { model, promptVersion } = outcome.meta;
      return { ok: true, value: outcome.value, model, promptVersion };
    },
  };
}

/** The reports' AI on the gateway, for their Server Action. */
export const reportAi: ReportAi = reportAiOn();
