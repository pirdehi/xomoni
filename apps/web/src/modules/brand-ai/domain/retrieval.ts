// Which knowledge notes a task reads (#540): a plan of lookups by the knowledge base's own tags (`layer:`, `topic:`,
// `section:<section key>`), each optionally ranked by a full-text query, merged in order without repeats. It follows
// the knowledge base's guide: a section's own writing note and its `section:` notes, the archetype, Big Five or
// values notes the person's results point to (the five tests' readings, `tests_v2`, where the person has that test's,
// else the four first tests' scores, #680), an analysis's method note (`layer:foundation`, `topic:method`) and its
// topic, the interview's design and sensitive-topics notes, a coach question's full-text search with the coach's
// scope note, a report's narrative's reading, Barnum and echoes notes (#636), and the non-clinical standard for every
// analysis, section and report. One lookup is one call of the database's
// `brand_kb_search(query, tags, max_entries)`: any of the tags, and, with a query, only notes that match it, best
// first; without one, in slug order. Pure.
import type { Json, KnowledgeNote } from './prompt';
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

/**
 * One of the five tests' readings in the person's data (`tests_v2`, #621): what the brand book's sections, the coach,
 * the interview and the analyses are told of it, by its field. Empty without one.
 */
function readingOf(data: PersonData, test: string): { [field: string]: Json } {
  const reading = data.tests_v2?.[test];
  return typeof reading === 'object' && reading !== null && !Array.isArray(reading) ? reading : {};
}

/** A reading's names: a field's one text, or the texts of its list, in order. */
function namesOf(value: Json | undefined): string[] {
  if (typeof value === 'string') return [value];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/**
 * The words of the names the five tests give (#680): an archetype's, a domain's or a value's name as the person reads
 * it, so `Self-direction` is `self`, `direction`. Words of three letters or more; the search drops English stop words.
 */
const nameWords = (names: readonly string[]) => names.flatMap(wordsOf).filter((word) => word.length >= 3);

/**
 * The five tests' names for a topic (#680): the archetype and shadow test's primary and secondary archetypes, the
 * personality test's domains, the values test's three highest values. Empty when the person has no such reading.
 */
export function fiveTestsNames(data: PersonData, topic: 'archetypes' | 'personality' | 'values'): string[] {
  switch (topic) {
    case 'archetypes': {
      const reading = readingOf(data, 'archetype-shadow');
      return [...namesOf(reading.primary), ...namesOf(reading.secondary)];
    }
    case 'personality': {
      const domains = readingOf(data, 'personality').domains;
      return typeof domains === 'object' && domains !== null && !Array.isArray(domains) ? Object.keys(domains) : [];
    }
    case 'values':
      return namesOf(readingOf(data, 'values-why').top_values).slice(0, 3);
  }
}

/** The non-clinical standard, for every analysis and section: the ethics note about diagnosis. */
const NON_CLINICAL: KnowledgeLookup = { tags: ['topic:ethics'], query: 'diagnosis', limit: 1 };

/** An analysis's method note: a foundation note on how to write that analysis. */
const method = (kind: string): KnowledgeLookup => ({
  tags: ['layer:foundation', 'topic:method'],
  query: `${kind} analysis`,
  limit: 1,
});

/**
 * The words a topic's notes are searched by: the five tests' names when the person has that reading (#680), else the
 * four first tests' keys (`four`), for people who took only those. Never both: the five's results are the newer.
 */
function topicWords(data: PersonData, topic: 'archetypes' | 'personality' | 'values', four: () => string[]): string[] {
  const five = nameWords(fiveTestsNames(data, topic));
  return five.length > 0 ? five : four();
}

/**
 * The archetype notes of the person's primary and secondary archetypes from the five tests, else of their three
 * highest archetypes in the four's (three, so a tie for second is covered).
 */
const topArchetypes = (data: PersonData): KnowledgeLookup[] => {
  const query = anyOf(topicWords(data, 'archetypes', () => rankedScores(data, 'archetypes').slice(0, 3)));
  return query ? [{ tags: ['topic:archetypes'], query, limit: 3 }] : [];
};

/** The notes of the Big Five domains the person has a reading of (the five tests') or scores for (the four's). */
const bigFive = (data: PersonData): KnowledgeLookup[] => {
  const query = anyOf(
    topicWords(data, 'personality', () => rankedScores(data, 'big-five').flatMap((key) => key.split('-'))),
  );
  return query ? [{ tags: ['topic:personality'], query, limit: 5 }] : [];
};

/** The notes of the person's three highest values, the five tests' or the four's. */
const topValues = (data: PersonData): KnowledgeLookup[] => {
  const query = anyOf(
    topicWords(data, 'values', () =>
      rankedScores(data, 'values')
        .slice(0, 3)
        .flatMap((key) => key.split('-')),
    ),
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

/** Each of the five tests' topic in the knowledge base, for its report's narrative. */
const REPORT_TOPICS: Readonly<Record<string, string>> = {
  personality: 'topic:personality',
  'values-why': 'topic:values',
  'strengths-career': 'topic:strengths',
  'archetype-shadow': 'topic:archetypes',
};

/**
 * A report's narrative (#636): how to read its test's scores (its topic's reading notes), the Barnum effect (no
 * statement true of almost anyone), the echoes note (how echoes are said, and whom they never name), and the standard.
 */
function reportLookups(test: string): KnowledgeLookup[] {
  const topic = REPORT_TOPICS[test];
  return [
    ...(topic ? [{ tags: [topic], query: 'reading or score', limit: 2 }] : []),
    { tags: ['topic:ethics'], query: 'barnum', limit: 1 },
    { tags: ['topic:story'], query: 'echoes', limit: 1 },
    NON_CLINICAL,
  ];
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
    case 'report':
      return reportLookups(request.test);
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
