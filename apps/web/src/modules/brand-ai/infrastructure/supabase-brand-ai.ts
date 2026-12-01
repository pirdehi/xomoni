// The gateway's ports on Supabase (#540), with the person's own session: the prompts and the knowledge through the
// security-definer readers #539 made for the server (`brand_prompt`, `brand_kb_search`), which return only what a
// task needs and never let anyone read `brand_prompts` or `brand_kb_entries` directly; the usage log and the daily
// budget through `brand_log_ai_usage` and `brand_ai_calls_today`, which act for the signed-in person only (the
// database's `brand_caller()`: signed in, at aal2 with an authenticator app). Nobody can write or delete a usage row
// through the Data API, so the budget can't be reset. Database errors are thrown by function name and code, never their
// message.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xomoni/db';
import type { Budget, KnowledgeSource, Prompt, PromptSource, UsageLog } from '../application/ports';
import type { KnowledgeNote } from '../domain/prompt';

type Client = SupabaseClient<Database>;

/** A reader or writer of the gateway's that the database refused or couldn't answer. */
export class BrandAiStoreError extends Error {
  /** Postgres's code, such as `42501` for a caller the database refused. */
  readonly code: string | null;
  constructor(fn: string, code: string | undefined) {
    super(`${fn} failed (${code ?? 'no code'})`);
    this.name = 'BrandAiStoreError';
    this.code = code ?? null;
  }
}

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** `brand_prompt`'s answer as a prompt, or null for none (or an answer of another shape). */
export function readPrompt(value: unknown): Prompt | null {
  const row = record(value);
  if (!row) return null;
  const { key, version, body } = row;
  if (typeof key !== 'string' || typeof body !== 'string' || !body.trim()) return null;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) return null;
  return { key, version, body };
}

/** `brand_kb_search`'s answer as notes: each entry with a slug, a title and a body; others are left out. */
export function readNotes(value: unknown): KnowledgeNote[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const row = record(entry);
    if (!row) return [];
    const { slug, title, body } = row;
    return typeof slug === 'string' && typeof title === 'string' && typeof body === 'string' && body.trim()
      ? [{ slug, title, body }]
      : [];
  });
}

/** `brand_kb_search` takes 1 to 20 notes and 10 tags at most. */
const entries = (limit: number) => Math.min(20, Math.max(1, Math.floor(limit)));

/** A whole number within the bounds `brand_ai_usage` checks. */
const bounded = (value: number, max: number) => Math.min(max, Math.max(0, Math.round(value)));

/** The task prompts, by `brand_prompt(key)`: the active version, or null. */
export function supabasePromptSource(supabase: Client): PromptSource {
  return {
    async get(key) {
      const { data, error } = await supabase.rpc('brand_prompt', { key });
      if (error) throw new BrandAiStoreError('brand_prompt', error.code);
      return readPrompt(data);
    },
  };
}

/**
 * The knowledge base, by `brand_kb_search(query, tags, max_entries)`: any of the tags (none: every note), only notes
 * that match the query when there is one, best first; at most 10 tags, a query of 500 characters, 1 to 20 notes.
 */
export function supabaseKnowledge(supabase: Client): KnowledgeSource {
  return {
    async find({ tags, query, limit }) {
      const { data, error } = await supabase.rpc('brand_kb_search', {
        ...(tags.length ? { tags: tags.slice(0, 10) } : {}),
        ...(query ? { query: query.slice(0, 500) } : {}),
        max_entries: entries(limit),
      });
      if (error) throw new BrandAiStoreError('brand_kb_search', error.code);
      return readNotes(data);
    },
  };
}

/** The usage log, by `brand_log_ai_usage`, for the signed-in person; never any text. */
export function supabaseUsageLog(supabase: Client): UsageLog {
  return {
    async record({ purpose, model, tokensIn, tokensOut, ms, ok }) {
      const { error } = await supabase.rpc('brand_log_ai_usage', {
        purpose,
        model: model.slice(0, 100) || 'unknown',
        tokens_in: bounded(tokensIn, 10_000_000),
        tokens_out: bounded(tokensOut, 10_000_000),
        ms: bounded(ms, 3_600_000),
        ok,
      });
      if (error) throw new BrandAiStoreError('brand_log_ai_usage', error.code);
    },
  };
}

/** The daily budget of `dailyCalls`, less the signed-in person's calls today by `brand_ai_calls_today()`. */
export function supabaseBudget(supabase: Client, dailyCalls: number): Budget {
  return {
    async callsLeftToday() {
      const { data, error } = await supabase.rpc('brand_ai_calls_today');
      if (error) throw new BrandAiStoreError('brand_ai_calls_today', error.code);
      if (typeof data !== 'number' || !Number.isFinite(data))
        throw new BrandAiStoreError('brand_ai_calls_today', 'shape');
      return Math.max(0, dailyCalls - data);
    },
  };
}
