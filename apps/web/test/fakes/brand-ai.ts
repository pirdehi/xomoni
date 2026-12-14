// The brand AI on its fake model (#540), for the brand module's tests (#542): the gateway's own task runner with the
// deterministic fake AI and the in-memory prompts, knowledge, usage log and budget, so a test goes through the real
// checks (the request's size, the output's shape, the clinical rules, the one retry) without a database or a network.
// A failure is played with a marker in the person's data (`[[fake-ai:429]]`, `[[fake-ai:timeout]]`, …).
import { runBrandTask } from '@/modules/brand-ai/application/run-task';
import type { Prompt } from '@/modules/brand-ai/application/ports';
import { fakeModelClient } from '@/modules/brand-ai/infrastructure/fake-model';
import { memoryBudget, memoryKnowledge, memoryPrompts, memoryUsageLog } from '@/modules/brand-ai/infrastructure/memory';
import { BRAND_OUTPUT_VALIDATORS } from '@/modules/brand-ai/server/validators';
import type { RunBrandTask } from '@/modules/brand/server/ai';
import { ADA_ID } from './brand';

export { FAKE_MARKERS } from '@/modules/brand-ai/infrastructure/fake-model';

/** The fixed refusal the fake runner's database holds (`guardrail.refusal`), as the coach shows it (#546). */
export const FAKE_REFUSAL = 'I help only with your personal brand. Ask me about your positioning, story or audience.';

/**
 * The prompts the interview, the analyses, the coach (#546) and the reports' narrative (#636) run, made up; the refusal
 * is the database's copy.
 */
const PROMPTS: Prompt[] = [
  ...[
    'interview',
    'analysis.archetype',
    'analysis.personality',
    'analysis.professional',
    'coach',
    'guardrail.classify',
    'report.basic',
    'report.advanced',
  ].map((key) => ({ key, version: 3, body: `Made-up prompt ${key}.` })),
  { key: 'guardrail.refusal', version: 2, body: FAKE_REFUSAL },
];

/** The gateway's runner on the fake AI, as Ada, with `dailyCalls` AI calls a day; its model and usage log to read. */
export function fakeRunner({ dailyCalls = 60 }: { dailyCalls?: number } = {}) {
  const model = fakeModelClient();
  const usage = memoryUsageLog();
  const deps = {
    prompts: memoryPrompts(PROMPTS),
    knowledge: memoryKnowledge([]),
    usage,
    budget: memoryBudget(dailyCalls, usage),
    model,
    validators: BRAND_OUTPUT_VALIDATORS,
    dailyCalls,
    now: () => 0,
  };
  const run = ((request) => runBrandTask(deps, ADA_ID, request)) as RunBrandTask;
  return { run, model, usage };
}
