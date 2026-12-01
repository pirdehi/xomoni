import 'server-only';
// The eval harness's composition root (#540): an eval set through the domain guardrail, with the prompts it is given
// (from the private seed directory) and the fake AI or the real model, no database and no session. Run by
// `tooling/brand-ai-eval.mjs`, which bundles this file, and by its tests against the fake. Nothing here reads the
// process's environment: the harness passes what it needs.
import { randomUUID } from 'node:crypto';
import { EVAL_USER, evaluateGuardrail } from '../application/eval';
import type { ModelClient, Prompt } from '../application/ports';
import { type EvalReport, type EvalResult, parseEvalSet } from '../domain/eval';
import { type BrandAiEnv, FAKE_MODEL_NAME, brandAiSettings } from '../domain/settings';
import { GUARDRAIL_PROMPTS } from '../domain/tasks';
import { fakeModelClient } from '../infrastructure/fake-model';
import { memoryBudget, memoryKnowledge, memoryPrompts, memoryUsageLog } from '../infrastructure/memory';
import { zaiClient } from '../infrastructure/zai-client';
import { BRAND_OUTPUT_VALIDATORS } from './validators';

export { EVAL_GATES, gateProblems, percent } from '../domain/eval';
export type { EvalReport, EvalResult } from '../domain/eval';

/** What a run needs: the set's JSONL, the model (`fake`, or `real` from `env`), the prompts, and a listener. */
export interface GuardrailEvalOptions {
  jsonl: string;
  model: 'fake' | 'real';
  env?: BrandAiEnv;
  prompts?: Prompt[];
  onResult?: (result: EvalResult) => void;
}

/** A run's outcome: the report, each result and what it cost (calls, tokens, milliseconds), or why it couldn't run. */
export type GuardrailEvalRun =
  | {
      ok: true;
      model: string;
      report: EvalReport;
      results: EvalResult[];
      usage: { calls: number; tokensIn: number; tokensOut: number; ms: number };
    }
  | { ok: false; problems: string[] };

/** A stand-in classification prompt for the fake AI, which answers by the words whatever the prompt says. */
const FAKE_PROMPT: Prompt = {
  key: GUARDRAIL_PROMPTS.classify,
  version: 0,
  body: 'A stand-in prompt for the fake AI: classify the text in the data.',
};

/** Runs the set through the guardrail's classification, one text at a time. */
export async function runGuardrailEval({
  jsonl,
  model,
  env = {},
  prompts = [],
  onResult,
}: GuardrailEvalOptions): Promise<GuardrailEvalRun> {
  const set = parseEvalSet(jsonl);
  if (set.problems.length) return { ok: false, problems: set.problems };
  if (!set.cases.length) return { ok: false, problems: ['the set has no case'] };

  let modelClient: ModelClient;
  let name: string;
  if (model === 'fake') {
    modelClient = fakeModelClient();
    name = FAKE_MODEL_NAME;
  } else {
    const settings = brandAiSettings({ ...env, BRAND_AI_FAKE: undefined });
    if (settings.mode !== 'real')
      return {
        ok: false,
        problems: ['the real model needs ZAI_API_KEY (and a valid BRAND_AI_BASE_URL and BRAND_AI_MODEL, if set)'],
      };
    modelClient = zaiClient({ baseUrl: settings.baseUrl, apiKey: settings.apiKey, model: settings.model });
    name = settings.model;
  }

  const given = prompts.some((prompt) => prompt.key === GUARDRAIL_PROMPTS.classify);
  if (!given && model === 'real')
    return { ok: false, problems: [`the prompt ${GUARDRAIL_PROMPTS.classify} is missing: pass the seed directory`] };

  const usage = memoryUsageLog();
  const started = Date.now();
  const { report, results } = await evaluateGuardrail(
    {
      prompts: memoryPrompts(given ? prompts : [...prompts, FAKE_PROMPT]),
      knowledge: memoryKnowledge([]),
      usage,
      // Each case may take a retry: the budget never stops a run.
      budget: memoryBudget(set.cases.length * 2 + 1, usage),
      model: modelClient,
      validators: BRAND_OUTPUT_VALIDATORS,
      dailyCalls: set.cases.length * 2 + 1,
      now: Date.now,
      nonce: () => randomUUID().replace(/-/g, ''),
    },
    set.cases,
    onResult,
  );
  const rows = usage.rows.filter((row) => row.userId === EVAL_USER);
  return {
    ok: true,
    model: name,
    report,
    results,
    usage: {
      calls: rows.length,
      tokensIn: rows.reduce((sum, row) => sum + row.tokensIn, 0),
      tokensOut: rows.reduce((sum, row) => sum + row.tokensOut, 0),
      ms: Date.now() - started,
    },
  };
}
