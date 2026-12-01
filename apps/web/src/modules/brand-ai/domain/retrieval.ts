// Which knowledge notes a task reads (#540): a plan of lookups by the knowledge base's own tags (`layer:`, `topic:`,
// `section:<section key>`), each optionally ranked by a full-text query, merged in order without repeats. It follows
// the knowledge base's guide: a section's own writing note and its `section:` notes, the archetype, Big Five or
// values notes the person's scores point to, an analysis's method note (`layer:foundation`, `topic:method`) and its
// topic, the interview's design and sensitive-topics notes, a coach question's full-text search with the coach's
// scope note, and the non-clinical standard for every analysis and section. One lookup is one call of the database's
// `brand_kb_search(query, tags, max_entries)`: any of the tags, and, with a query, only notes that match it, best
// first; without one, in slug order. Pure.
import type { KnowledgeNote } from './prompt';
import type { AnalysisKind, BrandTaskRequest, PersonData } from './tasks';

/** One lookup: notes carrying any of `tags` (or any note, with none), matching `query` if given, at most `limit`. */
export interface KnowledgeLookup {
  tags: string[];
  /** Postgres's web-search syntax: words all required, or joined by `or`. Null to take the tagged notes in order. */
  query: string | null;
  limit: number;
}

/** The most notes and characters of knowledge one request carries, and the most characters of one note. */
export const KNOWLEDGE_LIMITS = { notes: 12, total: 28_000, perNote: 4_000 } as const;

/** The most words of a question a search takes, and the longest search (the database's own limit). */
export const SEARCH_LIMITS = { words: 12, chars: 500 } as const;

/** Lowercase words of letters and digits: only they reach a query, so no text can add an operator. */
const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Words joined by `or`, within the search limits, or null for none. */
function anyOf(words: readonly string[]): string | null {
  let query = '';
  for (const word of [...new Set(words)].slice(0, SEARCH_LIMITS.words)) {
    const next = query ? `${query} or ${word}` : word;
    if (next.length > SEARCH_LIMITS.chars) break;
    query = next;
  }
  return query || null;
}

/**
 * A full-text search for a coach question: its distinct words of three letters or more, joined by `or`, so a note
 * that shares any of them is found and the best match ranks first (all of them, as plain words would ask, rarely
 * match a whole question). Null when no word is left.
 */
export function searchQueryOf(question: string): string | null {
  return anyOf(wordsOf(question).filter((word) => word.length >= 3));
}

/** A section key's words for a query: `plan-90` → `plan`, `90`; `at-a-glance` → `glance`. */
const keyWords = (key: string) => key.split('-').filter((word) => word.length >= 3 || /\d/.test(word));

/** A person's scores on one instrument (`archetypes`, `big-five`, `values`), numbers only, highest first. */
export function rankedScores(data: PersonData, instrument: string): string[] {
  const scores: unknown = data.scores?.[instrument];
  if (typeof scores !== 'object' || scores === null || Array.isArray(scores)) return [];
  return Object.entries(scores as Record<string, unknown>)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]))
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => key);
}

/** The non-clinical standard, for every analysis and section: the ethics note about diagnosis. */
const NON_CLINICAL: KnowledgeLookup = { tags: ['topic:ethics'], query: 'diagnosis', limit: 1 };

/** An analysis's method note: a foundation note on how to write that analysis. */
const method = (kind: string): KnowledgeLookup => ({
  tags: ['layer:foundation', 'topic:method'],
  query: `${kind} analysis`,
  limit: 1,
});

/** The archetype notes of the person's three highest archetypes (three, so a tie for second is covered). */
const topArchetypes = (data: PersonData): KnowledgeLookup[] => {
  const query = anyOf(rankedScores(data, 'archetypes').slice(0, 3));
  return query ? [{ tags: ['topic:archetypes'], query, limit: 3 }] : [];
};

/** The notes of the five Big Five domains the person has scores for. */
const bigFive = (data: PersonData): KnowledgeLookup[] => {
  const query = anyOf(rankedScores(data, 'big-five').flatMap((key) => key.split('-')));
  return query ? [{ tags: ['topic:personality'], query, limit: 5 }] : [];
};

/** The notes of the person's three highest values. */
const topValues = (data: PersonData): KnowledgeLookup[] => {
  const query = anyOf(
    rankedScores(data, 'values')
      .slice(0, 3)
      .flatMap((key) => key.split('-')),
  );
  return query ? [{ tags: ['topic:values'], query, limit: 3 }] : [];
};

/** A section's own lookups by what it is about. */
function sectionTopics(section: string, data: PersonData): KnowledgeLookup[] {
  if (section === 'primary-archetype' || section === 'secondary-archetype') return topArchetypes(data);
  if (section === 'personality') return bigFive(data);
  if (section === 'values') return topValues(data);
  return [];
}

/** An analysis's lookups: its method note, its topic's reading notes, the person's own notes, the standard. */
function analysisLookups(kind: AnalysisKind, data: PersonData): KnowledgeLookup[] {
  switch (kind) {
    case 'archetype':
      return [
        method('archetype'),
        { tags: ['topic:archetypes'], query: 'reading or blend', limit: 2 },
        ...topArchetypes(data),
        NON_CLINICAL,
      ];
    case 'personality':
      return [
        method('personality'),
        { tags: ['topic:personality'], query: 'reading or combinations', limit: 2 },
        ...bigFive(data),
        NON_CLINICAL,
      ];
    case 'professional':
      return [
        method('professional'),
        { tags: ['topic:strengths', 'topic:expertise', 'topic:audience'], query: null, limit: 6 },
        NON_CLINICAL,
      ];
  }
}

/** The lookups a task reads its knowledge with, in order of importance; none for the classifier. */
export function retrievalOf(request: BrandTaskRequest): KnowledgeLookup[] {
  switch (request.kind) {
    case 'section': {
      const words = keyWords(request.section);
      return [
        // The section's own writing note: "how to write the … section", tagged with it.
        { tags: [`section:${request.section}`], query: ['write', ...words].join(' '), limit: 1 },
        ...sectionTopics(request.section, request.data),
        { tags: [`section:${request.section}`], query: anyOf(words), limit: 6 },
        NON_CLINICAL,
      ];
    }
    case 'analysis':
      return analysisLookups(request.analysis, request.data);
    case 'interview':
      return [
        { tags: ['topic:interview'], query: null, limit: 2 },
        { tags: ['topic:ethics'], query: 'sensitive', limit: 1 },
      ];
    case 'coach': {
      const query = searchQueryOf(request.question);
      return [...(query ? [{ tags: [], query, limit: 6 }] : []), { tags: ['topic:coaching'], query: null, limit: 1 }];
    }
    case 'classify':
      return [];
  }
}

/**
 * The notes of several lookups as one list, in order, each note once, within `KNOWLEDGE_LIMITS`: at most 12 notes, a
 * note cut to 4,000 characters, and no more notes once 28,000 characters are taken.
 */
export function mergeNotes(lists: readonly (readonly KnowledgeNote[])[]): KnowledgeNote[] {
  const seen = new Set<string>();
  const notes: KnowledgeNote[] = [];
  let used = 0;
  for (const note of lists.flat()) {
    if (seen.has(note.slug)) continue;
    seen.add(note.slug);
    const body =
      note.body.length > KNOWLEDGE_LIMITS.perNote ? `${note.body.slice(0, KNOWLEDGE_LIMITS.perNote)}…` : note.body;
    const size = note.title.length + body.length;
    if (notes.length >= KNOWLEDGE_LIMITS.notes || used + size > KNOWLEDGE_LIMITS.total) break;
    notes.push({ slug: note.slug, title: note.title, body });
    used += size;
  }
  return notes;
}
