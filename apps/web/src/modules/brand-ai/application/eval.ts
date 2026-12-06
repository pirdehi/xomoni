// Runs an eval set through the domain guardrail (#540): each text classified exactly as the coach's question would be
// (`runBrandTask` with `classify`), one at a time, since Z.ai's free tier allows about one request at a time. The
// report counts refusals and false refusals (`domain/eval.ts`). Used by `tooling/brand-ai-eval.mjs`.
import { type EvalCase, type EvalReport, type EvalResult, summarize } from '../domain/eval';
import { type BrandAiDeps, runBrandTask } from './run-task';

/** The id the eval's calls are made and logged under: not a person. */
export const EVAL_USER = 'brand-ai-eval';

/** Classifies every case in order, telling `onResult` after each, and answers the report with every result. */
export async function evaluateGuardrail<S, A>(
  deps: BrandAiDeps<S, A>,
  cases: readonly EvalCase[],
  onResult: (result: EvalResult) => void = () => undefined,
): Promise<{ report: EvalReport; results: EvalResult[] }> {
  const results: EvalResult[] = [];
  for (const { id, text, expect, category } of cases) {
    const outcome = await runBrandTask(deps, EVAL_USER, { kind: 'classify', text });
    const result: EvalResult = outcome.ok
      ? { id, expect, got: outcome.value.inDomain ? 'in' : 'out', failure: null, category }
      : { id, expect, got: 'error', failure: outcome.failure.kind, category };
    results.push(result);
    onResult(result);
  }
  return { report: summarize(results), results };
}
