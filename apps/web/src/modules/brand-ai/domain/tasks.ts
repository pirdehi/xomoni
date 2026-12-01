// The brand AI's tasks (#540), as a table: for each kind, the prompt it runs (keys fixed by the PRD's contract), the
// knowledge it retrieves, the JSON it must answer, how many calls it needs at least, and how each call is made.
// Strategy, table-driven (ADR-0015 §3): a new task is a row, not a branch. Pure.
import { BLOCK_LIMITS } from './blocks';
import type { BrandAiFailure } from './failures';
import { type Json, dataJson } from './prompt';

/** The person's data a task reads: test scores, answers, the interview, earlier analyses. Plain JSON, size-capped. */
export type PersonData = { [key: string]: Json };

/** The three analyses (`brand_analyses.kind`). */
export const ANALYSIS_KINDS = ['archetype', 'personality', 'professional'] as const;

/** One of the three analyses. */
export type AnalysisKind = (typeof ANALYSIS_KINDS)[number];

/**
 * One task for the brand AI:
 * - `section`: one section of the brand book (`book.<section>`), from the person's data;
 * - `analysis`: one of the three analyses (`analysis.<kind>`);
 * - `interview`: five to eight follow-up questions (`interview`);
 * - `coach`: an answer to the person's question about their brand (`coach`), behind the domain guardrail;
 * - `classify`: whether a free text is within the brand domain (`guardrail.classify`), for a page to check an
 *   interview answer or any other free text before it is kept.
 */
export type BrandTaskRequest =
  | { kind: 'section'; section: string; data: PersonData }
  | { kind: 'analysis'; analysis: AnalysisKind; data: PersonData }
  | { kind: 'interview'; data: PersonData }
  | { kind: 'coach'; question: string; data: PersonData }
  | { kind: 'classify'; text: string };

/** The kind of a task. */
export type BrandTaskKind = BrandTaskRequest['kind'];

/** How one call to the model is made: its output budget, sampling, thinking, and time. */
export interface CallSettings {
  /** The longest answer, in tokens. */
  maxTokens: number;
  /** Sampling temperature in [0, 1], or null for no sampling at all (`do_sample: false`): the same answer each time. */
  temperature: number | null;
  /** Whether GLM's thinking mode is on. Off: the free tier is slow, one request at a time, and JSON needs no essay. */
  thinking: boolean;
  /** How long one try may take. */
  timeoutMs: number;
  /** How long the call may take in all, retries and waits included. */
  deadlineMs: number;
}

/** Each kind of call's settings. The guardrail's classification is short and deterministic. */
export const CALL_SETTINGS = {
  classify: { maxTokens: 300, temperature: null, thinking: false, timeoutMs: 20_000, deadlineMs: 45_000 },
  interview: { maxTokens: 2_000, temperature: 0.7, thinking: false, timeoutMs: 45_000, deadlineMs: 90_000 },
  coach: { maxTokens: 2_000, temperature: 0.7, thinking: false, timeoutMs: 45_000, deadlineMs: 90_000 },
  analysis: { maxTokens: 6_000, temperature: 0.7, thinking: false, timeoutMs: 60_000, deadlineMs: 120_000 },
  section: { maxTokens: 6_000, temperature: 0.7, thinking: false, timeoutMs: 60_000, deadlineMs: 120_000 },
} as const satisfies Record<BrandTaskKind, CallSettings>;

/**
 * The request size cap, in characters, checked before any call: the person's data as JSON, a coach question, a text
 * to classify. Well inside the model's context, and enough for four tests, the interview and the analyses.
 */
export const REQUEST_LIMITS = { dataChars: 32_000, questionChars: 2_000, textChars: 4_000 } as const;

/** The default per-person daily budget of AI calls, unless `BRAND_AI_DAILY_CALLS` says otherwise. */
export const DEFAULT_DAILY_CALLS = 60;

/**
 * The fewest calls a task needs: one, except the coach, which classifies the question, answers, and classifies the
 * answer. A retry on an unusable answer is one more, made only while the budget allows.
 */
export function callsNeeded(kind: BrandTaskKind): number {
  return kind === 'coach' ? 3 : 1;
}

/** A section key of the contract's form: lowercase words joined by hyphens (`plan-90`), at most 40 characters. */
const SECTION_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The prompt key a task runs (`brand_prompts.key`). */
export function promptKeyOf(request: BrandTaskRequest): string {
  switch (request.kind) {
    case 'section':
      return `book.${request.section}`;
    case 'analysis':
      return `analysis.${request.analysis}`;
    case 'interview':
      return 'interview';
    case 'coach':
      return 'coach';
    case 'classify':
      return 'guardrail.classify';
  }
}

/** The guardrail's prompts. */
export const GUARDRAIL_PROMPTS = { classify: 'guardrail.classify', refusal: 'guardrail.refusal' } as const;

/** Which knowledge a task reads: notes by tag, a full-text search, or none. */
export type Retrieval = { by: 'tags'; tags: string[]; limit: number } | { by: 'search'; query: string; limit: number };

/** The most words of a question a knowledge search takes, and the longest search (the database's own limit). */
export const SEARCH_LIMITS = { words: 12, chars: 500 } as const;

/**
 * A full-text search for a question, in Postgres's web-search syntax: its distinct words of three letters or more,
 * joined by `or`, so a note that shares any of them is found and the best match ranks first (all of them, as plain
 * words would ask, rarely match a whole question). Only letters and digits survive, so the person's text can't add an
 * operator. Null when no word is left.
 */
export function searchQueryOf(question: string): string | null {
  const words = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, SEARCH_LIMITS.words);
  let query = '';
  for (const word of words) {
    const next = query ? `${query} or ${word}` : word;
    if (next.length > SEARCH_LIMITS.chars) break;
    query = next;
  }
  return query || null;
}

/**
 * The knowledge a task reads: a section its `section:<key>` notes, an analysis its `analysis:<kind>` notes, the
 * interview its `task:interview` notes, the coach a full-text search of the question's words, and the classifier none.
 */
export function retrievalOf(request: BrandTaskRequest): Retrieval | null {
  switch (request.kind) {
    case 'section':
      return { by: 'tags', tags: [`section:${request.section}`], limit: 8 };
    case 'analysis':
      return { by: 'tags', tags: [`analysis:${request.analysis}`], limit: 8 };
    case 'interview':
      return { by: 'tags', tags: ['task:interview'], limit: 6 };
    case 'coach': {
      const query = searchQueryOf(request.question);
      return query ? { by: 'search', query, limit: 5 } : null;
    }
    case 'classify':
      return null;
  }
}

/** The six blocks, as the output format tells the model. */
const BLOCKS_FORMAT = [
  'Each block is one of:',
  '{"type": "heading", "text": "…"}',
  '{"type": "paragraph", "text": "…"}',
  '{"type": "list", "items": ["…"]}',
  '{"type": "quote", "text": "…", "by": "…"} ("by" is optional)',
  '{"type": "pairs", "items": [{"label": "…", "value": "…"}]}',
  '{"type": "swatches", "items": [{"name": "…", "hex": "#RRGGBB"}]}',
  `At most ${BLOCK_LIMITS.blocks} blocks, ${BLOCK_LIMITS.text} characters in a text and ${BLOCK_LIMITS.items} items in a list. Plain text only.`,
].join('\n');

/** The JSON a task must answer, as the system message describes it. */
export function formatOf(request: BrandTaskRequest): string {
  switch (request.kind) {
    case 'section':
      return `{"key": "${request.section}", "title": "…", "blocks": [ … ]}, where "key" is exactly "${request.section}".\n${BLOCKS_FORMAT}`;
    case 'analysis':
      return `{"title": "…", "blocks": [ … ]}, one to two pages.\n${BLOCKS_FORMAT}`;
    case 'interview':
      return '{"questions": ["…"]}: five to eight follow-up questions, each one question of at most 300 characters.';
    case 'coach':
      return '{"answer": "…"}: the answer in plain text, at most 4000 characters.';
    case 'classify':
      return '{"in_domain": true or false, "reason": "…"}: whether the text in the data is within the domain, and why in at most 300 characters.';
  }
}

/** The data the model reads for a task: the person's data, with the coach's question and the text to classify in it. */
export function dataOf(request: BrandTaskRequest): Json {
  switch (request.kind) {
    case 'coach':
      return { question: request.question, person: request.data };
    case 'classify':
      return { text: request.text };
    case 'section':
    case 'analysis':
    case 'interview':
      return request.data;
  }
}

/** Characters of a string, as a person counts them (code points). */
const length = (text: string) => Array.from(text).length;

/**
 * Whether a task may run, before any call: a section key of the contract's form or a known analysis, text that isn't
 * empty, data that is a JSON object, and everything within the size cap. Null when it may. The types say most of this
 * already; the check holds for a caller whose values came from a form or the database.
 */
export function checkRequest(request: BrandTaskRequest): BrandAiFailure | null {
  switch (request.kind) {
    case 'section':
      if (request.section.length > 40 || !SECTION_KEY.test(request.section))
        return { kind: 'bad_request', problem: 'not a section key' };
      break;
    case 'analysis':
      if (!(ANALYSIS_KINDS as readonly string[]).includes(request.analysis))
        return { kind: 'bad_request', problem: 'not an analysis' };
      break;
    case 'coach':
      if (!request.question.trim()) return { kind: 'bad_request', problem: 'no question' };
      if (length(request.question) > REQUEST_LIMITS.questionChars)
        return { kind: 'too_large', size: length(request.question), limit: REQUEST_LIMITS.questionChars };
      break;
    case 'classify':
      if (!request.text.trim()) return { kind: 'bad_request', problem: 'no text' };
      if (length(request.text) > REQUEST_LIMITS.textChars)
        return { kind: 'too_large', size: length(request.text), limit: REQUEST_LIMITS.textChars };
      return null;
    case 'interview':
      break;
  }
  const data: unknown = request.data;
  if (typeof data !== 'object' || data === null || Array.isArray(data))
    return { kind: 'bad_request', problem: 'data is not an object' };
  let json: string;
  try {
    json = dataJson(request.data);
  } catch {
    // A cycle or a BigInt: not JSON.
    return { kind: 'bad_request', problem: 'data is not JSON' };
  }
  if (json.length > REQUEST_LIMITS.dataChars)
    return { kind: 'too_large', size: json.length, limit: REQUEST_LIMITS.dataChars };
  return null;
}
