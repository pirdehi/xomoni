// The five tests' reports in the brand AI's words (#636, ADR-0070): what the AI is given of a report, what it must give
// back, and the checks its words must pass before anyone reads them. The AI is given the deterministic report's facts
// (`report-v2.ts`), each with an id: a sentence of the report, an item, a score as the page shows it, an echo, or the
// person's own shared words. It writes a short summary and a few sentences for the sections it is given, and every
// sentence names the ids of the facts it rests on. A sentence is kept only when every id is one of the facts (of its
// own section, outside the summary), it names something of those facts, every number in it is one of theirs, and it
// says nothing clinical, nothing about hiring, nothing violent or cruel and nothing generic. The closed sections (the
// shadow sides, in the grip, the unlived life, the reflection) and others' view are never given to the AI: they stay
// as the deterministic report has them. Neither are percentiles, which change with the comparison group: the words
// are written for the report as compared with everyone. Anything that fails a check leaves the deterministic report
// as it is: it is the fallback, and the facts the words rest on. Pure.
import { z } from 'zod';
import type { Level, TestKey } from './instrument-v2';
import type { ReportBlock, ReportSection, ReportV2 } from './report-v2';
import { charCount, hasMarkup } from './text';

// Before any schema is built: zod otherwise probes `new Function`, which the site's CSP blocks (ADR-0014).
z.config({ jitless: true });

/**
 * The version of this contract: the facts' shape and the checks. It is part of the facts' digest, so words written
 * under an earlier contract are written again rather than shown.
 */
export const NARRATIVE_CONTRACT = 1;

/** What a fact is: a sentence of the report, an item, a score, an echo, or the person's own shared words. */
export type ReportFactKind = 'text' | 'item' | 'score' | 'echo' | 'words';

/** One fact of a report, as the AI reads it and the checks hold its words to. */
export interface ReportFact {
  /** `f1`, `f2`…, in the report's order. */
  readonly id: string;
  readonly kind: ReportFactKind;
  /** The fact in the report's own words. */
  readonly says: string;
  /** What the page says it is based on: a score, a place, the person's own words. */
  readonly basedOn: readonly string[];
  /** What a sentence that cites it names: a scale, a value, a strength, an echo's name, a question answered. */
  readonly names: readonly string[];
}

/** One section the AI writes for: its key and title, and its facts. */
export interface NarratedSection {
  readonly key: string;
  readonly title: string;
  readonly facts: readonly ReportFact[];
}

/** A report's facts: which test and level, its title, and the sections the AI may write for. */
export interface ReportFacts {
  readonly test: TestKey;
  readonly level: Level;
  readonly title: string;
  readonly sections: readonly NarratedSection[];
}

/** The most facts the AI is given in one section and in all: the advanced reports' longest lists, with room. */
export const FACT_LIMITS = { perSection: 60, total: 360, says: 600 } as const;

/** Sections never given to the AI, whatever they hold: others' view is theirs, read by the person first. */
const NEVER_NARRATED = new Set(['others']);

/** A label's head: `Fixture Sky: 3.0 of 5` → `Fixture Sky`; `Your code ENTJ · steady` stays whole. */
const headOf = (label: string) => label.split(':')[0]?.trim() ?? label;

/** An item's title as a name: without a leading place (`1st: `) or a trailing band (`, higher`). */
const titleName = (title: string) => (title.replace(/^\d+(?:st|nd|rd|th):\s*/, '').split(',')[0] ?? title).trim();

/** What a fact rests on, without a percentile: it changes with the comparison group, and the AI never compares. */
const withoutPercentiles = (labels: readonly string[]) => labels.filter((label) => !/\bpercentile\b/i.test(label));

/** Names, each once, in order. */
const unique = (names: readonly string[]) => [...new Set(names.filter((name) => name.trim() !== ''))];

/** At most `max` characters of `text`, by code points. */
function clip(text: string, max: number): string {
  return charCount(text) <= max ? text : `${Array.from(text).slice(0, max).join('')}…`;
}

/** The facts of one block, without their ids. Notes are the page's own fixed words, never facts. */
function blockFacts(block: ReportBlock, sectionTitle: string): Omit<ReportFact, 'id'>[] {
  switch (block.kind) {
    case 'text': {
      const basedOn = withoutPercentiles(block.basedOn);
      return [
        {
          kind: 'text',
          says: block.text,
          basedOn,
          names: basedOn.length > 0 ? unique(basedOn.map(headOf)) : [sectionTitle],
        },
      ];
    }
    case 'items':
      return block.items.map((item) => {
        const basedOn = withoutPercentiles(item.basedOn);
        return {
          kind: 'item',
          says: `${item.title}: ${item.text}`,
          basedOn,
          names: unique([titleName(item.title), ...basedOn.map(headOf)]),
        };
      });
    case 'scores':
      return block.rows.map((row) => ({
        kind: 'score',
        says: `${row.name}: ${row.shown}${row.band ? `, ${row.band}` : ''}${row.place ? `; ${row.place}` : ''}`,
        basedOn: [`${row.name}: ${row.shown}`],
        names: [row.name],
      }));
    case 'echoes':
      return block.echoes.map((echo) => ({
        kind: 'echo',
        says: `${block.lead} ${echo.name}${echo.from ? ` (${echo.from})` : ''}: ${echo.reason}`,
        basedOn: [`The echo ${echo.name}`],
        names: [echo.name],
      }));
    case 'words':
      return block.items.map((item) => ({
        kind: 'words',
        says: item.text,
        basedOn: [`Your own words: ${item.prompt}`],
        names: [item.prompt],
      }));
    case 'note':
    case 'narrative':
      return [];
  }
}

/**
 * A report's facts for the AI: every section but the closed ones and others' view, each block's facts in order and
 * numbered across the report (`f1`…), within {@link FACT_LIMITS}; a section with no fact is left out. Deterministic:
 * the same report gives the same facts, so their digest says whether stored words still fit.
 */
export function reportFacts(report: ReportV2): ReportFacts {
  let next = 0;
  const sections: NarratedSection[] = [];
  for (const section of report.sections) {
    if (section.collapsed || NEVER_NARRATED.has(section.key)) continue;
    if (sections.some((s) => s.key === section.key)) continue;
    const facts: ReportFact[] = [];
    for (const block of section.blocks)
      for (const fact of blockFacts(block, section.title)) {
        if (facts.length >= FACT_LIMITS.perSection || next >= FACT_LIMITS.total) break;
        next += 1;
        facts.push({ ...fact, id: `f${String(next)}`, says: clip(fact.says, FACT_LIMITS.says) });
      }
    if (facts.length > 0) sections.push({ key: section.key, title: section.title, facts });
  }
  return { test: report.test, level: report.level, title: report.title, sections };
}

/**
 * The facts as the AI's prompt reads them (`report` in the person's data): the test, the level, the report's title,
 * and each section with its facts, `based_on` in the prompts' own case.
 */
export function narrativeInput(facts: ReportFacts) {
  return {
    test: facts.test,
    level: facts.level,
    title: facts.title,
    sections: facts.sections.map((section) => ({
      key: section.key,
      title: section.title,
      facts: section.facts.map((fact) => ({
        id: fact.id,
        kind: fact.kind,
        says: fact.says,
        based_on: [...fact.basedOn],
        names: [...fact.names],
      })),
    })),
  };
}

/** What the AI is given of a report, as JSON. */
export type NarrativeInput = ReturnType<typeof narrativeInput>;

const inputSchema = z.strictObject({
  test: z.enum(['personality', 'values-why', 'strengths-career', 'archetype-shadow', 'brand-perception']),
  level: z.enum(['basic', 'advanced']),
  title: z.string(),
  sections: z.array(
    z.strictObject({
      key: z.string(),
      title: z.string(),
      facts: z.array(
        z.strictObject({
          id: z.string(),
          kind: z.enum(['text', 'item', 'score', 'echo', 'words']),
          says: z.string(),
          based_on: z.array(z.string()),
          names: z.array(z.string()),
        }),
      ),
    }),
  ),
});

/**
 * A report's facts read back from the AI's input ({@link narrativeInput}), as the gateway holds the AI's answer to
 * them; null when it isn't one.
 */
export function factsFromInput(input: unknown): ReportFacts | null {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return null;
  const { test, level, title, sections } = parsed.data;
  return {
    test,
    level,
    title,
    sections: sections.map((section) => ({
      key: section.key,
      title: section.title,
      facts: section.facts.map(({ based_on, ...fact }) => ({ ...fact, basedOn: based_on })),
    })),
  };
}

/**
 * The text the facts' digest is taken of: the contract's version and the AI's input. The same report gives the same
 * text; any change of a fact, of the sections or of the contract gives another.
 */
export function factsDigestText(facts: ReportFacts): string {
  return JSON.stringify({ contract: NARRATIVE_CONTRACT, facts: narrativeInput(facts) });
}

/** A digest as the database keeps it: SHA-256, 64 lowercase hex digits. */
export const DIGEST_PATTERN = /^[0-9a-f]{64}$/;

// ── What the AI gives back ────────────────────────────────────────────────────────────────────────

/** The narrative's limits: sentences in the summary and in a section, a sentence's length and facts, the whole. */
export const NARRATIVE_LIMITS = {
  summary: { min: 1, max: 6 },
  section: { min: 1, max: 5 },
  sentenceChars: 320,
  factsPerSentence: 6,
  totalChars: 9_000,
} as const;

const factId = z.string().regex(/^f[1-9][0-9]{0,3}$/, 'not a fact id');

const sentence = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1)
    .refine((value) => charCount(value) <= NARRATIVE_LIMITS.sentenceChars, {
      error: `longer than ${String(NARRATIVE_LIMITS.sentenceChars)} characters`,
    })
    .refine((value) => !hasMarkup(value), { error: 'holds HTML; text must be plain' }),
  facts: z.array(factId).min(1, 'names no fact').max(NARRATIVE_LIMITS.factsPerSentence),
});

/** One sentence of the narrative and the ids of the facts it rests on. */
export type NarrativeSentence = z.infer<typeof sentence>;

/** The narrative's shape, before the checks against the facts. */
export const narrativeSchema = z.strictObject({
  summary: z.array(sentence).min(NARRATIVE_LIMITS.summary.min).max(NARRATIVE_LIMITS.summary.max),
  sections: z
    .array(
      z.strictObject({
        key: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'not a section key'),
        sentences: z.array(sentence).min(NARRATIVE_LIMITS.section.min).max(NARRATIVE_LIMITS.section.max),
      }),
    )
    .max(30),
});

/** A report's narrative: a summary, and a few sentences for some of its sections, each sentence with its facts. */
export type ReportNarrative = z.infer<typeof narrativeSchema>;

// ── The checks ────────────────────────────────────────────────────────────────────────────────────

/** Why a sentence's words are refused, by what they say. */
export type WordingProblem = 'clinical' | 'hiring' | 'violence' | 'generic';

/**
 * Words the narrative never uses, by why. Strict on purpose: a false alarm costs one retry or the deterministic
 * report; a word that slips through costs the person's trust. The gateway's clinical rules (`modules/brand-ai`) read
 * every answer too; these are the report's own, and also hold for words read back from the database.
 */
const WORDING: readonly { problem: WordingProblem; pattern: RegExp }[] = [
  {
    problem: 'clinical',
    pattern:
      /\b(?:diagnos\w*|disorders?|clinical\w*|patholog\w*|symptoms?|therap(?:y|ies|ist|ists|eutic)|treatments?|medicat\w*|medicine|psychiatr\w*|depress(?:ion|ed|ive)|anxiety|adhd|autis\w*|bipolar|neurotic\w*|narcissis\w*|trauma\w*|mental (?:health|illness)|illness|psychopath\w*|sociopath\w*|patients?\b(?! (?:with|teaching|care)))/i,
  },
  {
    problem: 'hiring',
    pattern:
      /\b(?:hir(?:e|es|ed|ing)|recruit\w*|candidates?|applicants?|job interviews?|employers?|employ(?:ed|ing)? you|screen(?:s|ed|ing)? (?:out|for|in)|personnel|suitab\w+ for (?:the|a|this) (?:job|role|position)|right (?:hire|fit) for)\b/i,
  },
  {
    problem: 'violence',
    pattern:
      /\b(?:kill\w*|murder\w*|violen\w*|cruel\w*|brutal\w*|tortur\w*|weapons?|bloodshed|bloody|slaughter\w*|massacre\w*|wars?|warfare|warlords?|conquer\w*|conquest\w*|destroy\w*|enem(?:y|ies)|attack\w*|abus\w*|revenge|vengeance|ruthless\w*|tyran\w*|domina(?:te|tes|ted|ting|tion)|crush(?:es|ed|ing)? (?:your|the|their|any) (?:rivals?|competition|opponents?))\b/i,
  },
  {
    problem: 'generic',
    pattern:
      /\b(?:untapped potential|unique individual|you are (?:truly )?special|like (?:many|most) people|most people|everyone|anyone|anybody|deep down|at times you|sometimes you (?:may|might|can) be|you have a great deal of|passionate|thought leader|game[- ]changer|rock ?star|the sky is the limit|limitless|true potential)\b/i,
  },
];

/** The first wording problem in `text`, or null. */
export function wordingProblem(text: string): WordingProblem | null {
  const read = text.replace(/[‘’]/g, "'");
  for (const { problem, pattern } of WORDING) if (pattern.test(read)) return problem;
  return null;
}

/** Words that name nothing of a fact: function words and the report's own frame. */
const STOP = new Set(
  (
    'your yours this that these those with from which what when where while about have been being more less most ' +
    'least other others their they them then than there here each every into onto over under also only just very ' +
    'much many some such both either neither would could should might will shall does done make makes made like ' +
    'same else ever never often well even still score scores scored result results report test tests level basic ' +
    'advanced brand based people person section part high higher lower middle place position own your among ' +
    'against usual average first second third last spirit echoes echo words word'
  ).split(' '),
);

/** The words of `text` that name something: four letters or more and not a stop word, or a code in capitals (`IA`). */
function namingWords(text: string): string[] {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? []).flatMap((word) => {
    const lower = word.toLowerCase();
    if (/^\p{N}+$/u.test(word)) return [];
    if (word.length >= 2 && word === word.toUpperCase() && /\p{Lu}/u.test(word)) return [lower];
    return word.length >= 4 && !STOP.has(lower) ? [lower] : [];
  });
}

/** The numbers in `text`, as written: `4.3`, `72`, `2`. */
const numbersIn = (text: string) => text.match(/\d+(?:\.\d+)?/g) ?? [];

/** A fact's text that a sentence may draw on: what it says, what it rests on and what it names. */
const factText = (fact: ReportFact) => [fact.says, ...fact.basedOn, ...fact.names].join(' ');

/** Why one sentence doesn't hold to its facts, or null when it does. */
function sentenceProblem(
  path: string,
  said: NarrativeSentence,
  known: ReadonlyMap<string, ReportFact>,
  allowed: ReadonlySet<string> | null,
): string | null {
  for (const id of said.facts) {
    if (!known.has(id)) return `${path}.facts: no fact "${id}"`;
    if (allowed && !allowed.has(id)) return `${path}.facts: "${id}" is a fact of another section`;
  }
  const facts = [...new Set(said.facts)].flatMap((id) => {
    const fact = known.get(id);
    return fact ? [fact] : [];
  });
  const text = facts.map(factText).join(' ');
  const anchors = new Set(namingWords(text));
  if (anchors.size > 0 && !namingWords(said.text).some((word) => anchors.has(word)))
    return `${path}.text: names nothing of the facts it cites; name a scale, value, strength, echo or answer from them`;
  const numbers = new Set(numbersIn(text));
  const invented = numbersIn(said.text).find((n) => !numbers.has(n));
  if (invented !== undefined) return `${path}.text: a number that isn't in the facts it cites`;
  const wording = wordingProblem(said.text);
  if (wording) return `${path}.text: ${WORDING_WHY[wording]}`;
  return null;
}

/** What each wording problem is told as, on the one retry. */
const WORDING_WHY: Readonly<Record<WordingProblem, string>> = {
  clinical: 'a clinical or medical word; this is brand insight, never a diagnosis',
  hiring: 'a word about hiring; these results are never for hiring or any decision others make',
  violence: 'a violent or cruel word; keep to the person and their brand',
  generic: 'a generic statement that would be true of almost anyone; say what the facts say of this person',
};

/** The result of checking a narrative: the narrative, or its problems (paths and rules, never its words). */
export type NarrativeCheck = { ok: true; value: ReportNarrative } | { ok: false; problems: string[] };

/**
 * Checks the AI's answer against the report's facts: its shape and limits, then each sentence (every fact id one of
 * the report's, and one of its own section's outside the summary; something of those facts named; no number they
 * don't hold; no clinical, hiring, violent or generic wording), each section once and one the AI was given, and the
 * whole within {@link NARRATIVE_LIMITS}. Problems name paths and rules, never the answer's own words.
 */
export function checkNarrative(value: unknown, facts: ReportFacts): NarrativeCheck {
  const parsed = narrativeSchema.safeParse(value);
  if (!parsed.success)
    return {
      ok: false,
      problems: parsed.error.issues.slice(0, 8).map((issue) => {
        const path = issue.path.map(String).join('.');
        return path ? `${path}: ${issue.message}` : issue.message;
      }),
    };
  const narrative = parsed.data;
  const known = new Map(facts.sections.flatMap((section) => section.facts.map((fact) => [fact.id, fact] as const)));
  const bySection = new Map(facts.sections.map((section) => [section.key, new Set(section.facts.map((f) => f.id))]));
  const problems: string[] = [];
  narrative.summary.forEach((said, i) => {
    const problem = sentenceProblem(`summary.${String(i)}`, said, known, null);
    if (problem) problems.push(problem);
  });
  const seen = new Set<string>();
  narrative.sections.forEach((section, i) => {
    const allowed = bySection.get(section.key);
    if (!allowed) {
      problems.push(`sections.${String(i)}.key: no section "${section.key}" was given`);
      return;
    }
    if (seen.has(section.key)) problems.push(`sections.${String(i)}.key: "${section.key}" twice`);
    seen.add(section.key);
    section.sentences.forEach((said, j) => {
      const problem = sentenceProblem(`sections.${String(i)}.sentences.${String(j)}`, said, known, allowed);
      if (problem) problems.push(problem);
    });
  });
  const total = [...narrative.summary, ...narrative.sections.flatMap((s) => s.sentences)].reduce(
    (sum, said) => sum + charCount(said.text),
    0,
  );
  if (total > NARRATIVE_LIMITS.totalChars)
    problems.push(`the whole is longer than ${String(NARRATIVE_LIMITS.totalChars)} characters`);
  return problems.length > 0 ? { ok: false, problems: problems.slice(0, 8) } : { ok: true, value: narrative };
}

/**
 * Checks the AI's answer against the facts it was given, as the AI's input holds them ({@link narrativeInput}): the
 * brand AI gateway's check of a report's narrative (#636). Input that isn't a report's facts fails every answer.
 */
export function checkNarrativeInput(value: unknown, input: unknown): NarrativeCheck {
  const facts = factsFromInput(input);
  return facts ? checkNarrative(value, facts) : { ok: false, problems: ['the report’s facts could not be read'] };
}

/**
 * Stored words for a report, as the database keeps them: the digest of the facts they were written from, and the
 * narrative.
 */
export interface StoredNarrative {
  readonly factsDigest: string;
  readonly content: unknown;
}

/**
 * The stored narrative when it still fits the report: written from facts with the same digest, and passing every
 * check against them again (words read back from the database are held to the same rules). Null otherwise: the
 * report shows without them, and they are written again.
 */
export function narrativeIfCurrent(
  stored: StoredNarrative | null,
  facts: ReportFacts,
  digest: string,
): ReportNarrative | null {
  if (!stored || stored.factsDigest !== digest) return null;
  const checked = checkNarrative(stored.content, facts);
  return checked.ok ? checked.value : null;
}

// ── The report with its words ─────────────────────────────────────────────────────────────────────

/** The title of the narrative's own section, first on the page. */
export const NARRATIVE_TITLE = 'Your report in words';

/** What the narrative's own section says of itself. */
export const NARRATIVE_NOTE =
  'Written by Xomoni’s brand AI from your scores and your own words: each sentence rests on the facts shown below it. Brand insight, not an assessment and not for hiring.';

/** The narrative's section key, the page's anchor. */
export const NARRATIVE_SECTION = 'narrative';

/** A sentence as the page shows it: its words, and what its facts are based on. */
function shownSentence(said: NarrativeSentence, known: ReadonlyMap<string, ReportFact>) {
  const basedOn = [
    ...new Set(
      said.facts.flatMap((id) => {
        const fact = known.get(id);
        if (!fact) return [];
        return fact.basedOn.length > 0 ? fact.basedOn : fact.names;
      }),
    ),
  ];
  return { text: said.text, basedOn };
}

/**
 * The report with its narrative: the summary as a section of its own after the lead, and each section's sentences as
 * its first block, before the deterministic blocks they rest on, which stay. What each sentence is based on is the
 * facts' own, never the AI's words. A narrative that doesn't fit the facts must be checked out first
 * ({@link checkNarrative}); here, a sentence that names no known fact is left out.
 */
export function applyNarrative(report: ReportV2, facts: ReportFacts, narrative: ReportNarrative): ReportV2 {
  const known = new Map(facts.sections.flatMap((section) => section.facts.map((fact) => [fact.id, fact] as const)));
  const shown = (list: readonly NarrativeSentence[]) =>
    list.filter((said) => said.facts.every((id) => known.has(id))).map((said) => shownSentence(said, known));
  const bySection = new Map(narrative.sections.map((section) => [section.key, shown(section.sentences)]));
  const summary = shown(narrative.summary);
  const sections: ReportSection[] = report.sections.map((section) => {
    const sentences = section.collapsed ? undefined : bySection.get(section.key);
    if (!sentences || sentences.length === 0) return section;
    return { ...section, blocks: [{ kind: 'narrative', sentences }, ...section.blocks] };
  });
  const lead: ReportSection[] =
    summary.length > 0
      ? [
          {
            key: NARRATIVE_SECTION,
            title: NARRATIVE_TITLE,
            blocks: [
              { kind: 'narrative', sentences: summary },
              { kind: 'note', text: NARRATIVE_NOTE },
            ],
          },
        ]
      : [];
  return { ...report, sections: [...lead, ...sections] };
}
