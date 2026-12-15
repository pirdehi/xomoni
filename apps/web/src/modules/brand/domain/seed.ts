// The brand AI's private content as the seed directory holds it (#539, ADR-0051): knowledge-base notes and
// prompts, each a Markdown file with a YAML frontmatter, beside the instruments (`instrument.ts`) and the form raters
// answer (`rater-form.ts`, #619). The content itself
// lives in a private repository and in the database, never here; this is only the shape each file must have, which
// the seed tool checks before it writes anything. Pure.
import { z } from 'zod';
import { BOOK_SECTION_KEYS, isBookSectionKey } from './book';
import { INSTRUMENT_KEYS, INSTRUMENT_KINDS } from './instrument';
import { type AnyInstrument, TEST_KEYS, isInstrumentV2, isTestKey } from './instrument-v2';
import { RATER_FORM_KEY, type RaterForm } from './rater-form';
import { plainText } from './text';

/**
 * Every prompt the brand AI has, one per task: the analyses, the interview, the coach, the guardrail, each section,
 * and the five tests' reports' narrative at each level (#636).
 */
export const PROMPT_KEYS: readonly string[] = [
  'analysis.archetype',
  'analysis.personality',
  'analysis.professional',
  'interview',
  'coach',
  'guardrail.classify',
  'guardrail.refusal',
  'report.basic',
  'report.advanced',
  ...BOOK_SECTION_KEYS.map((key) => `book.${key}`),
];

/** Whether `value` is one of the brand AI's prompt keys. */
export function isPromptKey(value: unknown): value is string {
  return typeof value === 'string' && PROMPT_KEYS.includes(value);
}

/** A knowledge-base note's slug (`archetype-sage`), as the database's check has it. */
export const KB_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** A tag: a word, or a facet and its value (`layer:self`, `section:primary-archetype`). */
export const KB_TAG_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}(?::[a-z0-9][a-z0-9-]{0,39})?$/;

/**
 * The layers a `layer:` tag names: the brand framework's four (self, substance, position, expression), and
 * `foundation` for notes that serve every layer, such as method, ethics and branding theory.
 */
export const FRAMEWORK_LAYERS = ['self', 'substance', 'position', 'expression', 'foundation'] as const;

/** The longest note body and prompt body, in characters. */
export const BODY_LIMITS = { kb: 20_000, prompt: 50_000 } as const;

const version = z.int().min(1).max(1_000_000);

const source = z.strictObject({
  cite: plainText(1000),
  url: z.union([
    z.literal(''),
    z.url({ protocol: /^https?$/, error: 'A source links to an http(s) page, or to none.' }),
  ]),
});

/** A knowledge-base note's frontmatter. */
export const kbFrontmatterSchema = z
  .strictObject({
    slug: z.string().regex(KB_SLUG_PATTERN, 'Use 1 to 80 of a-z, 0-9 and -, starting with a letter or digit.'),
    title: plainText(200),
    tags: z
      .array(z.string().regex(KB_TAG_PATTERN, 'A tag is a word, or a facet and a value: "layer:self".'))
      .min(1)
      .max(30),
    sources: z.array(source).min(1).max(20),
    version,
  })
  .superRefine((note, ctx) => {
    note.tags.forEach((tag, index) => {
      const [facet, value] = tag.split(':');
      if (note.tags.indexOf(tag) !== index)
        ctx.addIssue({ code: 'custom', message: `The tag "${tag}" is there twice.`, path: ['tags', index] });
      if (facet === 'section' && !isBookSectionKey(value))
        ctx.addIssue({ code: 'custom', message: `No section "${String(value)}".`, path: ['tags', index] });
      if (facet === 'layer' && !(FRAMEWORK_LAYERS as readonly (string | undefined)[]).includes(value))
        ctx.addIssue({ code: 'custom', message: `No layer "${String(value)}".`, path: ['tags', index] });
    });
  });

/** A prompt's frontmatter. */
export const promptFrontmatterSchema = z.strictObject({
  key: z.string().refine(isPromptKey, { error: 'Not one of the brand AI’s prompt keys.' }),
  version,
});

/** A knowledge-base note: what the brand AI may draw on, in Xomoni's own words, with its sources. */
export interface KbEntry {
  readonly slug: string;
  readonly title: string;
  readonly body: string;
  readonly tags: readonly string[];
  readonly sources: readonly { cite: string; url: string }[];
  readonly version: number;
}

/** One version of one of the brand AI's prompts. */
export interface Prompt {
  readonly key: string;
  readonly version: number;
  readonly body: string;
}

/** Everything a seed directory holds, checked: the instruments in either contract (v2 since #616), and since #619 the form raters answer. */
export interface Seed {
  readonly instruments: readonly AnyInstrument[];
  readonly kb: readonly KbEntry[];
  readonly prompts: readonly Prompt[];
  /** The rater forms (`rater-forms/<key>.json`): only {@link RATER_FORM_KEY}, the one links are made for. */
  readonly raterForms: readonly RaterForm[];
}

const KINDS: Readonly<Record<string, string | undefined>> = INSTRUMENT_KINDS;

/**
 * What is wrong with a seed as a whole: an instrument that isn't one of the four tests of the first brand book or of
 * the five tests (#616), one written in the other's contract, or one of the four with the wrong kind; a rater form
 * that isn't {@link RATER_FORM_KEY}; and, unless `partial`, any of the four tests or the prompts missing, or no note at
 * all. The five tests and the rater form may be seeded before they are switched on (#617, #619), so none of them is
 * required yet. Each file was checked on its own first.
 */
export function seedProblems(seed: Seed, options: { partial?: boolean } = {}): string[] {
  const problems: string[] = [];
  for (const instrument of seed.instruments) {
    const file = `instruments/${instrument.key}.json`;
    const expected = KINDS[instrument.key];
    if (isInstrumentV2(instrument)) {
      if (expected !== undefined)
        problems.push(`${file}: "${instrument.key}" is one of the four first tests; write it without "schema".`);
      else if (!isTestKey(instrument.key))
        problems.push(`${file}: not one of the five tests (${TEST_KEYS.join(', ')}).`);
    } else if (isTestKey(instrument.key))
      problems.push(`${file}: "${instrument.key}" is one of the five tests; write it in contract v2 ("schema": 2).`);
    else if (expected === undefined)
      problems.push(`${file}: not one of the four tests (${INSTRUMENT_KEYS.join(', ')}).`);
    else if (expected !== instrument.kind) problems.push(`${file}: "${instrument.key}" is a ${expected} test.`);
  }
  for (const form of seed.raterForms)
    if (form.key !== RATER_FORM_KEY)
      problems.push(`rater-forms/${form.key}.json: not the raters' form; links are made for "${RATER_FORM_KEY}" only.`);
  if (options.partial) return problems;
  const instruments = new Set(seed.instruments.map((instrument) => instrument.key));
  for (const key of INSTRUMENT_KEYS)
    if (!instruments.has(key)) problems.push(`instruments/${key}.json: missing; the brand book has four tests.`);
  const prompts = new Set(seed.prompts.map((prompt) => prompt.key));
  for (const key of PROMPT_KEYS) if (!prompts.has(key)) problems.push(`prompts/${key}.md: missing.`);
  if (seed.kb.length === 0) problems.push('kb/: no notes; the brand AI draws only on its knowledge base.');
  return problems;
}
