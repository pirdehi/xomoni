// The brand AI gateway's ports (#540): what the task runner needs from the outside, each small and named for its one
// use (ADR-0015 §2, interface segregation). Adapters: `infrastructure/memory.ts` (in memory, for tests and the eval
// harness), `infrastructure/supabase-brand-ai.ts` (the database, with the person's session), `infrastructure/zai-client.ts`
// (Z.ai's API) and `infrastructure/fake-model.ts` (the fake AI).
import type { ModelFailure } from '../domain/failures';
import type { ChatMessage, KnowledgeNote } from '../domain/prompt';

/** One active prompt (`brand_prompts`): its key, its version (kept with what it made) and its text. */
export interface Prompt {
  key: string;
  version: number;
  body: string;
}

/** The task prompts, versioned in the database and read only by the server. */
export interface PromptSource {
  /** The active prompt with `key`, or null when there is none. Throws when it can't be read. */
  get(key: string): Promise<Prompt | null>;
}

/** The knowledge base: our own notes, tagged by layer, topic and section, searchable by full text. */
export interface KnowledgeSource {
  /** Up to `limit` notes carrying any of `tags` (such as `section:voice`). Throws when they can't be read. */
  byTags(tags: readonly string[], limit: number): Promise<KnowledgeNote[]>;
  /** Up to `limit` notes that best match `query` by full-text search, best first. Throws when they can't be read. */
  search(query: string, limit: number): Promise<KnowledgeNote[]>;
}

/**
 * One call to the model, as `brand_ai_usage` keeps it: what for (the prompt key), which model, the tokens in and out,
 * how long it took and whether it gave an answer the task could use. Never the prompt, the person's data or the answer:
 * the type has no field for them.
 */
export interface UsageRecord {
  userId: string;
  purpose: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  ms: number;
  ok: boolean;
}

/** Where each call is logged. */
export interface UsageLog {
  /** Writes one usage row. Throws when it can't. */
  record(entry: UsageRecord): Promise<void>;
}

/** The per-person daily budget of AI calls. */
export interface Budget {
  /** How many calls `userId` has left today (UTC), never below zero. Throws when it can't be told. */
  callsLeftToday(userId: string): Promise<number>;
}

/** One request to the model: the messages, what it is for, and how it is to be made. */
export interface ModelRequest {
  /** The prompt key the request runs (`book.voice`, `guardrail.classify`…): for the logs, and the fake's routing. */
  purpose: string;
  messages: ChatMessage[];
  /** The longest answer, in tokens. */
  maxTokens: number;
  /** Sampling temperature, or null for none (the same answer each time). */
  temperature: number | null;
  /** Whether the model's thinking mode is on. */
  thinking: boolean;
  /** How long one try may take. */
  timeoutMs: number;
  /** How long the request may take in all, retries and waits included. */
  deadlineMs: number;
}

/**
 * The model's answer: its content (meant to be JSON), which model answered, the tokens in and out, and whether it was
 * cut off at `maxTokens`; or why there is none, with the tokens spent if any.
 */
export type ModelResult =
  | { ok: true; content: string; model: string; tokensIn: number; tokensOut: number; truncated: boolean }
  | { ok: false; failure: ModelFailure; model: string };

/** The chat completion. */
export interface ModelClient {
  /** Asks the model once (retrying on its own only what is safe to retry) and answers; never throws. */
  complete(request: ModelRequest): Promise<ModelResult>;
}
