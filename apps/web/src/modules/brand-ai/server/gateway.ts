import 'server-only';
// The brand AI gateway's composition root (#540): the one function the Brand Book's tasks call (the analyses, the
// brand book's sections, the interview, the coach, a check of a free text, and a report's narrative, #636) from their own Server Actions and
// route handlers, which check the person, validate their input and rate-limit first. It checks the session again,
// then wires the task runner to the database with the person's own session (prompts, knowledge, usage and budget
// through #539's functions) and to the model the settings name: Z.ai's, or the fake AI in tests.
import { currentViewer } from '@/modules/auth/server/session';
import { createServerSupabase } from '@/shared/supabase/server';
import { type BrandAiDeps, type TaskOutcome, type TaskOutputs, runBrandTask as runTask } from '../application/run-task';
import type { BrandTaskKind, BrandTaskRequest } from '../domain/tasks';
import {
  supabaseBudget,
  supabaseKnowledge,
  supabasePromptSource,
  supabaseUsageLog,
} from '../infrastructure/supabase-brand-ai';
import { currentBrandAiSettings, modelClientFor } from './config';
import { type AnalysisContent, BRAND_OUTPUT_VALIDATORS, type ReportNarrative, type Section } from './validators';

export type { CoachAnswer, TaskMeta, TaskOutcome } from '../application/run-task';
export type { BrandAiFailure } from '../domain/failures';
export { isTransient } from '../domain/failures';
export { SAFE_FALLBACK } from '../domain/guardrail';
export type { InterviewQuestions, Classification } from '../domain/output';
export type { AnalysisKind, BrandTaskKind, BrandTaskRequest, ChatTurn, PersonData, ReportLevel } from '../domain/tasks';
export { REQUEST_LIMITS, callsNeeded } from '../domain/tasks';
export type { AnalysisContent, ReportNarrative, Section } from './validators';

/** What each kind of task answers, with the brand book's own section, analysis and report narrative types. */
export type BrandTaskOutputs = TaskOutputs<Section, AnalysisContent, ReportNarrative>;

/** A usage row that couldn't be written: logged by its error's name and code, never any text. */
function reportUsageError(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'unknown';
  console.error(`brand-ai: a usage row couldn't be written (${code})`);
}

/**
 * Runs one brand AI task for the signed-in person and answers its outcome, never throwing for the model, the budget
 * or the database: `unauthenticated` when nobody is signed in (or a session owes its second factor), `unavailable`
 * when the gateway isn't configured or the fake is refused, else the runner's outcome (`application/run-task.ts`).
 */
export async function runBrandTask<K extends BrandTaskKind>(
  request: Extract<BrandTaskRequest, { kind: K }>,
): Promise<TaskOutcome<BrandTaskOutputs[K]>> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, failure: { kind: 'unauthenticated' } };
  const settings = currentBrandAiSettings();
  if (settings.mode === 'unavailable') return { ok: false, failure: { kind: 'unavailable', reason: settings.reason } };
  const model = modelClientFor(settings);
  if (!model) return { ok: false, failure: { kind: 'unavailable', reason: 'not_configured' } };
  const supabase = await createServerSupabase();
  const deps: BrandAiDeps<Section, AnalysisContent, ReportNarrative> = {
    prompts: supabasePromptSource(supabase),
    knowledge: supabaseKnowledge(supabase),
    usage: supabaseUsageLog(supabase),
    budget: supabaseBudget(supabase, settings.dailyCalls),
    model,
    validators: BRAND_OUTPUT_VALIDATORS,
    dailyCalls: settings.dailyCalls,
    now: () => performance.now(),
    onUsageError: reportUsageError,
  };
  return runTask(deps, viewer.id, request);
}

/**
 * How many brand AI calls the signed-in person has left today (UTC), by the same count the gateway checks before a
 * task (`brand_ai_calls_today()` and `BRAND_AI_DAILY_CALLS`), for a page to say how many coach questions are left (#546).
 * Null when it can't be told: nobody signed in, the gateway unavailable, or the database's count unreadable. Reading it
 * costs no call to the model.
 */
export async function brandAiCallsLeft(): Promise<number | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const settings = currentBrandAiSettings();
  if (settings.mode === 'unavailable') return null;
  try {
    return await supabaseBudget(await createServerSupabase(), settings.dailyCalls).callsLeftToday(viewer.id);
  } catch {
    return null;
  }
}
