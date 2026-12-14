// The brand AI's task runner (#540): one function for every task, so each one gets the same limits, prompt assembly,
// structured output, guardrail and usage log. In order, before any call: the request is checked and size-capped, and
// the person's budget for today must cover the task. Then the task's prompt and knowledge are read and the messages
// put together: the prompt in the system message, and the person's data with the knowledge notes as one JSON object
// in the user message, never in the system message. The model is asked for JSON; the answer is parsed, checked
// against the task's schema and for clinical statements, and on a problem asked for once more with the problem fed
// back; after that the task fails cleanly. The coach runs behind the domain guardrail: its question is classified
// first, and out of the domain gets the fixed refusal with no call for an answer; an answer the coach itself marks out
// of the domain gets the refusal too, and one that makes a clinical statement the safe fallback. A report's narrative
// (#636) is checked against the facts it was asked from by the brand module's own grounding checks, injected like the
// sections' and analyses' schemas. Every call is logged with no text.
import type { BrandAiFailure, UnavailableReason } from '../domain/failures';
import { DEFAULT_REFUSAL, SAFE_FALLBACK, clinicalFinding, clinicalFindingIn } from '../domain/guardrail';
import {
  type Classification,
  type CoachAnswerOutput,
  type InterviewQuestions,
  type Validator,
  classificationSchema,
  coachAnswerSchema,
  interviewSchema,
  parseModelJson,
  textsOf,
  validatorOf,
} from '../domain/output';
import { type ChatMessage, type KnowledgeNote, assembleMessages, retryMessages } from '../domain/prompt';
import { mergeNotes, retrievalOf } from '../domain/retrieval';
import {
  type AnalysisKind,
  type BrandTaskKind,
  type BrandTaskRequest,
  CALL_SETTINGS,
  type CallSettings,
  type ChatTurn,
  GUARDRAIL_PROMPTS,
  type PersonData,
  callsNeeded,
  checkRequest,
  messageOf,
  promptKeyOf,
} from '../domain/tasks';
import type { Budget, KnowledgeSource, ModelClient, ModelResult, Prompt, PromptSource, UsageLog } from './ports';

/**
 * The schemas of the brand book's sections and analyses, and its section keys, chosen by the composition root: the
 * brand module's own (#539), so the gateway never keeps a second copy. A section's or analysis's `key` is set to the
 * one asked for before it is checked.
 */
export interface OutputValidators<Section, Analysis, Report = unknown> {
  section(key: string): Validator<Section>;
  analysis(kind: AnalysisKind): Validator<Analysis>;
  /**
   * A report's narrative (#636), checked against the facts it was asked from (`data.report`): the brand module's own
   * grounding checks, so a sentence that cites no fact, names nothing of its facts, holds a number they don't, or says
   * anything clinical, about hiring, violent or generic is asked for again with what was wrong.
   */
  report(data: PersonData): Validator<Report>;
  /** Whether `key` is one of the brand book's sections, for the sections an interview question names. */
  isSectionKey(key: string): boolean;
}

/** What the runner needs: the five ports, the output schemas, the daily budget's size and a clock. */
export interface BrandAiDeps<Section, Analysis, Report = unknown> {
  prompts: PromptSource;
  knowledge: KnowledgeSource;
  usage: UsageLog;
  budget: Budget;
  model: ModelClient;
  validators: OutputValidators<Section, Analysis, Report>;
  /** The daily budget's size, said in a `budget_exhausted` failure. */
  dailyCalls: number;
  /** Milliseconds, for each call's duration. */
  now(): number;
  /** Hears a usage row that couldn't be written (the task still answers); gets the error, never any text. */
  onUsageError?(error: unknown): void;
}

/**
 * The coach's answer as the person sees it: the model's answer, the fixed refusal (`refused`: the question, or the
 * coach itself, found it out of the domain), or the safe fallback (`unsafe`, a clinical statement caught). `inDomain`
 * is what `brand_coach_messages.in_domain` keeps; `notes` are the slugs of the knowledge notes the answer relied on,
 * only among those it was given.
 */
export interface CoachAnswer {
  answer: string;
  inDomain: boolean;
  guarded: 'none' | 'refused' | 'unsafe';
  notes: string[];
}

/** What each kind of task answers. */
export interface TaskOutputs<Section, Analysis, Report = unknown> {
  section: Section;
  analysis: Analysis;
  interview: InterviewQuestions;
  coach: CoachAnswer;
  classify: Classification;
  report: Report;
}

/**
 * What made the answer, for the caller to keep with it (`brand_analyses.model`, `.prompt_version`): the model, the
 * task's prompt and its version (0 for the built-in refusal), and how many calls it took.
 */
export interface TaskMeta {
  model: string;
  promptKey: string;
  promptVersion: number;
  calls: number;
}

/** A task's outcome: the answer and what made it, or why there is none. */
export type TaskOutcome<T> = { ok: true; value: T; meta: TaskMeta } | { ok: false; failure: BrandAiFailure };

/** One task's running state: whose it is, the calls left today, the calls made, the last model heard. */
interface Run<S, A, R> {
  deps: BrandAiDeps<S, A, R>;
  userId: string;
  left: number;
  calls: number;
  model: string;
}

type Step<T> = { ok: true; value: T } | { ok: false; failure: BrandAiFailure };

const unavailable = (reason: UnavailableReason): { ok: false; failure: BrandAiFailure } => ({
  ok: false,
  failure: { kind: 'unavailable', reason },
});

/**
 * Logs one call: `ok` when it gave an answer the task could use. A row that can't be written is reported, and the task
 * goes on.
 */
async function logUsage<S, A, R>(
  run: Run<S, A, R>,
  purpose: string,
  result: ModelResult,
  ms: number,
  ok: boolean,
): Promise<void> {
  try {
    await run.deps.usage.record({
      userId: run.userId,
      purpose,
      model: result.model,
      tokensIn: result.ok ? result.tokensIn : 0,
      tokensOut: result.ok ? result.tokensOut : 0,
      ms,
      ok,
    });
  } catch (error) {
    run.deps.onUsageError?.(error);
  }
}

/** One call to the model, counted against the budget, with how long it took. */
async function call<S, A, R>(
  run: Run<S, A, R>,
  purpose: string,
  messages: ChatMessage[],
  settings: CallSettings,
): Promise<{ result: ModelResult; ms: number }> {
  const started = run.deps.now();
  const result = await run.deps.model.complete({ purpose, messages, ...settings });
  run.left -= 1;
  run.calls += 1;
  run.model = result.model;
  return { result, ms: Math.max(0, run.deps.now() - started) };
}

/** How an answer is read: its schema, whether its texts are checked for clinical statements, a fix before checking. */
interface Reading<T> {
  validate: Validator<T>;
  clinical: boolean;
  prepare?(parsed: Record<string, unknown>): void;
}

type Read<T> = { ok: true; value: T } | { ok: false; problem: string; unsafe: boolean };

/** The model's content as the task's value, or what is wrong with it. */
function readAnswer<T>(content: string, truncated: boolean, reading: Reading<T>): Read<T> {
  const parsed = parseModelJson(content);
  if (!parsed.ok)
    return {
      ok: false,
      problem: truncated ? 'it was cut off before the end; write less so it fits' : parsed.problem,
      unsafe: false,
    };
  reading.prepare?.(parsed.value);
  const checked = reading.validate(parsed.value);
  if (!checked.ok) return { ok: false, problem: checked.problem, unsafe: false };
  if (reading.clinical) {
    const found = clinicalFindingIn(textsOf(checked.value));
    if (found)
      return {
        ok: false,
        problem: `it made a ${found === 'diagnosis' ? 'diagnostic' : found} statement, which is not allowed; write personality and brand insight only`,
        unsafe: true,
      };
  }
  return checked;
}

/**
 * Asks for JSON and reads it, with one retry: an unusable answer is asked for again with what was wrong (an unreadable
 * reply from the API, again as it was), while the budget allows. After that, `invalid_output`, or `unsafe_output` for
 * an answer that still made a clinical statement.
 */
async function completeJson<S, A, R, T>(
  run: Run<S, A, R>,
  purpose: string,
  first: ChatMessage[],
  settings: CallSettings,
  reading: Reading<T>,
): Promise<Step<T>> {
  let messages = first;
  for (let attempt = 1; ; attempt += 1) {
    const { result, ms } = await call(run, purpose, messages, settings);
    const retry = attempt === 1 && run.left > 0;
    if (!result.ok) {
      await logUsage(run, purpose, result, ms, false);
      if (result.failure.kind === 'invalid_output' && retry) continue;
      return { ok: false, failure: result.failure };
    }
    const read = readAnswer(result.content, result.truncated, reading);
    await logUsage(run, purpose, result, ms, read.ok);
    if (read.ok) return read;
    if (retry) {
      messages = retryMessages(first, result.content, read.problem);
      continue;
    }
    return {
      ok: false,
      failure: read.unsafe ? { kind: 'unsafe_output' } : { kind: 'invalid_output', problem: read.problem },
    };
  }
}

/** The active prompt with `key`, or why it can't be had. */
async function promptFor<S, A, R>(run: Run<S, A, R>, key: string): Promise<Step<Prompt>> {
  try {
    const prompt = await run.deps.prompts.get(key);
    return prompt ? { ok: true, value: prompt } : unavailable('prompt_missing');
  } catch {
    return unavailable('prompt_unreadable');
  }
}

/** The knowledge a task reads (none for the classifier), its lookups merged, or why it can't be had. */
async function knowledgeFor<S, A, R>(run: Run<S, A, R>, request: BrandTaskRequest): Promise<Step<KnowledgeNote[]>> {
  const lookups = retrievalOf(request).filter((lookup) => lookup.tags.length > 0 || lookup.query !== null);
  try {
    const lists = await Promise.all(lookups.map((lookup) => run.deps.knowledge.find(lookup)));
    return { ok: true, value: mergeNotes(lists) };
  } catch {
    return unavailable('knowledge_unreadable');
  }
}

/** Runs one task's prompt with its knowledge, the person's data and its reading: the shared path of every task. */
async function ask<S, A, R, T>(
  run: Run<S, A, R>,
  request: BrandTaskRequest,
  reading: Reading<T>,
): Promise<Step<{ value: T; prompt: Prompt; knowledge: KnowledgeNote[] }>> {
  const key = promptKeyOf(request);
  const prompt = await promptFor(run, key);
  if (!prompt.ok) return prompt;
  const knowledge = await knowledgeFor(run, request);
  if (!knowledge.ok) return knowledge;
  const messages = assembleMessages({ prompt: prompt.value.body, message: messageOf(request, knowledge.value) });
  const answer = await completeJson(run, key, messages, CALL_SETTINGS[request.kind], reading);
  return answer.ok
    ? { ok: true, value: { value: answer.value, prompt: prompt.value, knowledge: knowledge.value } }
    : answer;
}

const CLASSIFICATION: Reading<Classification> = { validate: validatorOf(classificationSchema), clinical: false };

/** The domain guardrail's classification of one text, passed as data with the conversation so far. */
function classify<S, A, R>(run: Run<S, A, R>, text: string, history: ChatTurn[]) {
  return ask(run, { kind: 'classify', text, history }, CLASSIFICATION);
}

/** The fixed refusal: the database's `guardrail.refusal`, else the built-in copy (also when it can't be read). */
async function refusal<S, A, R>(run: Run<S, A, R>): Promise<{ text: string; version: number }> {
  const prompt = await promptFor(run, GUARDRAIL_PROMPTS.refusal);
  return prompt.ok
    ? { text: prompt.value.body.trim(), version: prompt.value.version }
    : { text: DEFAULT_REFUSAL, version: 0 };
}

const meta = <S, A, R>(run: Run<S, A, R>, prompt: { key: string; version: number }): TaskMeta => ({
  model: run.model,
  promptKey: prompt.key,
  promptVersion: prompt.version,
  calls: run.calls,
});

/** The coach, behind the guardrail on its question and on its answer. */
async function coach<S, A, R>(
  run: Run<S, A, R>,
  request: Extract<BrandTaskRequest, { kind: 'coach' }>,
): Promise<TaskOutcome<CoachAnswer>> {
  const refused = async (): Promise<TaskOutcome<CoachAnswer>> => {
    const copy = await refusal(run);
    return {
      ok: true,
      value: { answer: copy.text, inDomain: false, guarded: 'refused', notes: [] },
      meta: meta(run, { key: GUARDRAIL_PROMPTS.refusal, version: copy.version }),
    };
  };

  const question = await classify(run, request.question, request.history ?? []);
  if (!question.ok) return question;
  if (!question.value.value.inDomain) return refused();

  const reading: Reading<CoachAnswerOutput> = { validate: validatorOf(coachAnswerSchema), clinical: false };
  const answered = await ask(run, request, reading);
  if (!answered.ok) return answered;
  const { value: output, prompt, knowledge } = answered.value;
  // Out of the domain by the coach's own judgement: the app shows the fixed refusal, never the model's words.
  if (!output.inDomain) return refused();
  if (clinicalFinding(output.answer))
    return {
      ok: true,
      value: { answer: SAFE_FALLBACK, inDomain: true, guarded: 'unsafe', notes: [] },
      meta: meta(run, prompt),
    };
  const given = new Set(knowledge.map((note) => note.slug));
  return {
    ok: true,
    value: {
      answer: output.answer,
      inDomain: true,
      guarded: 'none',
      notes: [...new Set(output.notes)].filter((slug) => given.has(slug)),
    },
    meta: meta(run, prompt),
  };
}

/** The interview's questions, each naming only sections the brand book has. */
function interviewValidator(isSectionKey: (key: string) => boolean): Validator<InterviewQuestions> {
  const validate = validatorOf(interviewSchema);
  return (value) => {
    const checked = validate(value);
    if (!checked.ok) return checked;
    for (const [index, question] of checked.value.questions.entries()) {
      const unknown = question.sections.find((key) => !isSectionKey(key));
      if (unknown !== undefined) return { ok: false, problem: `questions.${index}.sections: no section "${unknown}"` };
    }
    return checked;
  };
}

/** The reading of each structured task. */
function readingOf<S, A, R>(deps: BrandAiDeps<S, A, R>, request: BrandTaskRequest): Reading<unknown> {
  switch (request.kind) {
    case 'section':
      return {
        validate: deps.validators.section(request.section),
        clinical: true,
        // The key is the one asked for, whatever the model wrote there.
        prepare: (parsed) => {
          parsed.key = request.section;
        },
      };
    case 'analysis':
      return {
        validate: deps.validators.analysis(request.analysis),
        clinical: true,
        prepare: (parsed) => {
          parsed.key = request.analysis;
        },
      };
    case 'interview':
      return { validate: interviewValidator((key) => deps.validators.isSectionKey(key)), clinical: true };
    case 'report':
      return { validate: deps.validators.report(request.data), clinical: true };
    case 'coach':
    case 'classify':
      return CLASSIFICATION;
  }
}

/**
 * Runs one brand AI task for `userId` and answers its outcome; never throws for a model, budget or database failure.
 * Nothing is called when the request is malformed or too large, or the person has fewer calls left today than the task
 * needs. Each call made is logged in the usage log with no text.
 */
export async function runBrandTask<S, A, R, K extends BrandTaskKind>(
  deps: BrandAiDeps<S, A, R>,
  userId: string,
  request: Extract<BrandTaskRequest, { kind: K }>,
): Promise<TaskOutcome<TaskOutputs<S, A, R>[K]>> {
  return (await runAny(deps, userId, request)) as TaskOutcome<TaskOutputs<S, A, R>[K]>;
}

async function runAny<S, A, R>(
  deps: BrandAiDeps<S, A, R>,
  userId: string,
  request: BrandTaskRequest,
): Promise<TaskOutcome<unknown>> {
  const refused = checkRequest(request);
  if (refused) return { ok: false, failure: refused };

  let left: number;
  try {
    left = await deps.budget.callsLeftToday(userId);
  } catch {
    return unavailable('budget_unreadable');
  }
  if (left < callsNeeded(request.kind))
    return { ok: false, failure: { kind: 'budget_exhausted', limit: deps.dailyCalls } };

  const run: Run<S, A, R> = { deps, userId, left, calls: 0, model: '' };
  if (request.kind === 'coach') return coach(run, request);
  const answered = await ask(run, request, readingOf(deps, request));
  if (!answered.ok) return answered;
  return { ok: true, value: answered.value.value, meta: meta(run, answered.value.prompt) };
}
