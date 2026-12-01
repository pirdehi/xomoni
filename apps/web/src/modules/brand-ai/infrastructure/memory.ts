// In-memory adapters of the gateway's ports (#540): prompts, knowledge, the usage log and the budget, held in this
// process. For the unit tests and the eval harness (`tooling/brand-ai-eval.mjs`), which runs the guardrail with the
// prompts it is given and no database. The search is a plain word match, not Postgres's full-text search: enough to
// rank a few notes in a test.
import type { Budget, KnowledgeSource, Prompt, PromptSource, UsageLog, UsageRecord } from '../application/ports';
import type { KnowledgeNote } from '../domain/prompt';

/** Prompts by key, as given. */
export function memoryPrompts(prompts: readonly Prompt[]): PromptSource {
  const byKey = new Map(prompts.map((prompt) => [prompt.key, prompt]));
  return { get: (key) => Promise.resolve(byKey.get(key) ?? null) };
}

/** One knowledge note with its tags, as the in-memory knowledge base holds it. */
export interface TaggedNote extends KnowledgeNote {
  tags: string[];
}

/** Lowercase words of three letters or more. */
const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/** Notes by tag, in the order given, and a word-match search, best first. */
export function memoryKnowledge(notes: readonly TaggedNote[]): KnowledgeSource {
  const plain = ({ slug, title, body }: TaggedNote): KnowledgeNote => ({ slug, title, body });
  return {
    byTags: (tags, limit) =>
      Promise.resolve(
        notes
          .filter((note) => note.tags.some((tag) => tags.includes(tag)))
          .slice(0, limit)
          .map(plain),
      ),
    search: (query, limit) => {
      const asked = words(query);
      const scored = notes
        .map((note) => {
          const have = words(`${note.title} ${note.body}`);
          return { note, score: [...asked].filter((word) => have.has(word)).length };
        })
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score);
      return Promise.resolve(scored.slice(0, limit).map(({ note }) => plain(note)));
    },
  };
}

/** A usage log in memory, with every row it was given (`rows`), to read in a test. */
export interface MemoryUsageLog extends UsageLog {
  rows: UsageRecord[];
}

/** A usage log that keeps its rows in memory, as given. */
export function memoryUsageLog(): MemoryUsageLog {
  const rows: UsageRecord[] = [];
  return {
    rows,
    record(entry) {
      rows.push({ ...entry });
      return Promise.resolve();
    },
  };
}

/**
 * A daily budget of `dailyCalls` per person, counted from a usage log in memory as the database's budget counts
 * `brand_ai_usage`: each of the person's rows in `log` is one call made today.
 */
export function memoryBudget(dailyCalls: number, log: MemoryUsageLog): Budget {
  return {
    callsLeftToday: (userId) =>
      Promise.resolve(Math.max(0, dailyCalls - log.rows.filter((row) => row.userId === userId).length)),
  };
}
