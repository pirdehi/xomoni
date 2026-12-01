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

/** Lowercase words of letters and digits. */
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Common English words a full-text search leaves out, as Postgres's English configuration does. */
const STOP_WORDS = new Set(
  'a an and are as at be but by can do does for from has have how i in is it its my not of on or should so that the their this to was what when where which who why will with you your'.split(
    ' ',
  ),
);

/** Whether two words are the same but for an ending (a crude stand-in for Postgres's stemming). */
const sameWord = (a: string, b: string) =>
  a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * Notes by lookup, as `brand_kb_search` finds them: any of the tags (or every note, with none); with a query, only
 * notes that match it (each word, or any word when they are joined by `or`; common words left out), ranked by the
 * words matched, the title's counting twice; without one, in slug order.
 */
export function memoryKnowledge(notes: readonly TaggedNote[]): KnowledgeSource {
  const plain = ({ slug, title, body }: TaggedNote): KnowledgeNote => ({ slug, title, body });
  return {
    find({ tags, query, limit }) {
      const tagged = notes
        .filter((note) => tags.length === 0 || note.tags.some((tag) => tags.includes(tag)))
        .sort((a, b) => a.slug.localeCompare(b.slug));
      if (query === null) return Promise.resolve(tagged.slice(0, limit).map(plain));
      const any = / or /.test(query);
      const asked = words(query).filter((word) => !STOP_WORDS.has(word));
      const scored = tagged
        .map((note) => {
          const title = words(note.title);
          const body = words(note.body);
          const hits = asked.map(
            (word) =>
              (title.some((have) => sameWord(have, word)) ? 2 : 0) +
              (body.some((have) => sameWord(have, word)) ? 1 : 0),
          );
          const matched = any ? hits.some((hit) => hit > 0) : hits.every((hit) => hit > 0);
          return { note, score: matched ? hits.reduce((sum, hit) => sum + hit, 0) : 0 };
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
