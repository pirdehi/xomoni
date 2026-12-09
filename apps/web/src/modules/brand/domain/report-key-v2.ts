// Tests v2's report key (#621, ADR-0062): what a test's results need beyond its items' scoring key, seeded with the
// test as its optional `report` and private like it (ADR-0060's "the reports' rules"): the type lens's sources and
// anchors, the derived aspects and the domain that shades "in the grip" (personality); the value axes and the pairs
// that pull apart (values); the interest letters, the career map and its work styles (strengths and careers); the
// drives (archetypes); which values a life domain touches and which attributes an equity bar compares with (links);
// and the report's own words: one line per score reading (`lines`, by a key such as `domain:extraversion:higher`) and
// the echoes (`echoes`, by a match such as `code:INTJ`), names only, never an image. Everything is optional: a part
// of a report whose key isn't there is left out, never guessed. Pure.
import { z } from 'zod';
import { ITEM_KEY_PATTERN } from './instrument';
import { plainText } from './text';

const key = z.string().regex(ITEM_KEY_PATTERN, 'Use 1 to 40 of a-z, 0-9, _ and -, starting with a letter or digit.');

/** A line's or an echo's key: one to four words of a-z, 0-9, `_`, `-` and capitals (a code, `INTJ`), joined by `:`. */
export const REPORT_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}(?::[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}){0,3}$/;

const reportKey = z
  .string()
  .regex(REPORT_KEY_PATTERN, 'A key is words joined by ":", such as "domain:openness:higher".');

/** The axes of the type lens, as the report key names them. */
export const LENS_AXES = ['EI', 'NS', 'FT', 'JP', 'AT'] as const;

/** The eight functions, as the report key names them. */
export const LENS_FUNCTIONS = ['Se', 'Si', 'Ne', 'Ni', 'Te', 'Ti', 'Fe', 'Fi'] as const;

/** Holland's six interest letters. */
export const INTEREST_LETTERS = ['R', 'I', 'A', 'S', 'E', 'C'] as const;

/** The limits of a report key. */
export const REPORT_LIMITS = { lines: 1500, echoes: 600, careers: 500, workStyles: 60, line: 600 } as const;

const letterSource = z.union([
  z.strictObject({ domain: key }),
  z.strictObject({
    facets: z
      .array(z.strictObject({ facet: key, weight: z.number().gt(0).max(10) }))
      .min(1)
      .max(12),
  }),
]);

const anchors = z.array(z.strictObject({ facet: key, reverse: z.boolean().optional() })).max(6);

const lens = z.strictObject({
  sources: z.strictObject({ EI: letterSource, NS: letterSource, FT: letterSource, JP: letterSource, AT: letterSource }),
  anchors: z.strictObject({
    Se: anchors,
    Si: anchors,
    Ne: anchors,
    Ni: anchors,
    Te: anchors,
    Ti: anchors,
    Fe: anchors,
    Fi: anchors,
  }),
});

const career = z.strictObject({
  key,
  title: plainText(120),
  code: z.string().regex(/^[RIASEC]{3}$/, 'Three of R, I, A, S, E and C.'),
  strengths: z.array(key).max(5),
  values: z.array(key).max(4),
  /** Its typical entry stage (entry, mid, senior, founder): named `stage`, since `level` is a test's level here. */
  stage: key,
  workStyles: z.array(key).max(8).default([]),
  cluster: key,
});

const echo = z.strictObject({
  /** What it echoes: `code:INTJ`, `archetype:sage`, `letters:IA`, `strength:curiosity`, `value:benevolence`. */
  match: reportKey,
  /** A mythic or literary figure, a historical person long dead, or a film character: never a living real person. */
  kind: z.enum(['figure', 'character']),
  name: plainText(100),
  /** The work a character is from (a film's or a book's title). */
  from: plainText(120).optional(),
  reason: plainText(300),
});

/** A test's report key: everything optional, each part checked against the test's own dimensions. */
export const reportKeyV2 = z.strictObject({
  stability: key.optional(),
  lens: lens.optional(),
  aspects: z
    .array(z.strictObject({ key, name: plainText(100), domain: key, facets: z.array(key).min(1).max(12) }))
    .max(20)
    .optional(),
  axes: z
    .array(z.strictObject({ key, name: plainText(100), positive: key, negative: key }))
    .max(4)
    .optional(),
  tensions: z
    .array(z.strictObject({ a: key, b: key, strength: z.enum(['strong', 'moderate']) }))
    .max(30)
    .optional(),
  meaning: z
    .strictObject({ presence: key, search: key, callingPresence: key.optional(), callingSearch: key.optional() })
    .optional(),
  interests: z
    .array(z.strictObject({ dimension: key, letter: z.enum(INTEREST_LETTERS) }))
    .length(6, 'Name the six interest types, one letter each.')
    .optional(),
  careers: z.array(career).max(REPORT_LIMITS.careers).optional(),
  workStyles: z
    .array(z.strictObject({ key, bigFive: z.record(key, z.union([z.literal(1), z.literal(-1)])) }))
    .max(REPORT_LIMITS.workStyles)
    .optional(),
  drives: z
    .array(z.strictObject({ key, name: plainText(100), archetypes: z.array(key).min(1).max(12), opposite: key }))
    .max(8)
    .optional(),
  links: z
    .array(z.strictObject({ from: key, to: z.array(key).min(1).max(12) }))
    .max(40)
    .optional(),
  lines: z
    .array(z.strictObject({ key: reportKey, text: plainText(REPORT_LIMITS.line) }))
    .max(REPORT_LIMITS.lines)
    .optional(),
  echoes: z.array(echo).max(REPORT_LIMITS.echoes).optional(),
});

/** A test's report key, with its defaults filled in. */
export type ReportKeyV2 = z.output<typeof reportKeyV2>;

/** One career of a report key's map. */
export type ReportCareer = z.output<typeof career>;

/** One echo of a report key. */
export type ReportEcho = z.output<typeof echo>;

/** What a report key's cross-references are checked against: the test's dimensions and domains. */
export interface ReportKeyScope {
  readonly dimensions: ReadonlySet<string>;
  readonly domains: ReadonlySet<string>;
}

/** One problem of a report key: where it is under `report`, and what is wrong. */
export interface ReportKeyProblem {
  readonly path: (string | number)[];
  readonly message: string;
}

/**
 * The report key's problems against its test: every facet, value, strength, archetype and interest type it names is a
 * dimension of the test, every domain a domain, the six interest letters each once, keys unique where they name
 * something, and no line or echo key twice for the same thing.
 */
export function reportKeyProblems(report: ReportKeyV2, scope: ReportKeyScope): ReportKeyProblem[] {
  const problems: ReportKeyProblem[] = [];
  const add = (path: (string | number)[], message: string) => problems.push({ path, message });
  const dimension = (value: string, path: (string | number)[]) => {
    if (!scope.dimensions.has(value)) add(path, `No dimension "${value}".`);
  };
  const domain = (value: string, path: (string | number)[]) => {
    if (!scope.domains.has(value)) add(path, `No domain "${value}".`);
  };
  const unique = (list: readonly string[], path: (string | number)[]) => {
    list.forEach((value, index) => {
      if (list.indexOf(value) !== index) add([...path, index], `"${value}" is there twice.`);
    });
  };

  if (report.stability !== undefined) domain(report.stability, ['stability']);
  if (report.lens) {
    for (const axis of LENS_AXES) {
      const source = report.lens.sources[axis];
      if ('domain' in source) domain(source.domain, ['lens', 'sources', axis, 'domain']);
      else source.facets.forEach((f, i) => dimension(f.facet, ['lens', 'sources', axis, 'facets', i, 'facet']));
    }
    for (const code of LENS_FUNCTIONS)
      report.lens.anchors[code].forEach((a, i) => dimension(a.facet, ['lens', 'anchors', code, i, 'facet']));
  }
  report.aspects?.forEach((aspect, i) => {
    domain(aspect.domain, ['aspects', i, 'domain']);
    aspect.facets.forEach((facet, j) => dimension(facet, ['aspects', i, 'facets', j]));
  });
  unique(report.aspects?.map((a) => a.key) ?? [], ['aspects']);
  report.axes?.forEach((axis, i) => {
    domain(axis.positive, ['axes', i, 'positive']);
    domain(axis.negative, ['axes', i, 'negative']);
  });
  report.tensions?.forEach((pair, i) => {
    dimension(pair.a, ['tensions', i, 'a']);
    dimension(pair.b, ['tensions', i, 'b']);
    if (pair.a === pair.b) add(['tensions', i, 'b'], 'A value doesn’t pull against itself.');
  });
  if (report.meaning) {
    const { presence, search, callingPresence, callingSearch } = report.meaning;
    dimension(presence, ['meaning', 'presence']);
    dimension(search, ['meaning', 'search']);
    if (callingPresence !== undefined) dimension(callingPresence, ['meaning', 'callingPresence']);
    if (callingSearch !== undefined) dimension(callingSearch, ['meaning', 'callingSearch']);
  }
  if (report.interests) {
    report.interests.forEach((entry, i) => dimension(entry.dimension, ['interests', i, 'dimension']));
    unique(
      report.interests.map((entry) => entry.letter),
      ['interests'],
    );
    unique(
      report.interests.map((entry) => entry.dimension),
      ['interests'],
    );
  }
  unique(report.careers?.map((c) => c.key) ?? [], ['careers']);
  report.careers?.forEach((c, i) => {
    if (new Set(c.code).size !== 3) add(['careers', i, 'code'], 'Three different letters.');
  });
  unique(report.workStyles?.map((w) => w.key) ?? [], ['workStyles']);
  if (report.drives) {
    const drives = new Set(report.drives.map((d) => d.key));
    unique([...report.drives.map((d) => d.key)], ['drives']);
    report.drives.forEach((drive, i) => {
      drive.archetypes.forEach((a, j) => dimension(a, ['drives', i, 'archetypes', j]));
      if (!drives.has(drive.opposite)) add(['drives', i, 'opposite'], `No drive "${drive.opposite}".`);
    });
  }
  unique(report.links?.map((l) => l.from) ?? [], ['links']);
  unique(report.lines?.map((l) => l.key) ?? [], ['lines']);
  return problems;
}

/** A report key's line by its key, or `undefined`. */
export function lineOf(report: ReportKeyV2 | undefined, lineKey: string): string | undefined {
  return report?.lines?.find((line) => line.key === lineKey)?.text;
}

/** A report key's echoes for `match`, in the order they are seeded. */
export function echoesOf(report: ReportKeyV2 | undefined, match: string): ReportEcho[] {
  return report?.echoes?.filter((e) => e.match === match) ?? [];
}

/** The values (or attributes) a key links to, from the report key's `links`. */
export function linksOf(report: ReportKeyV2 | undefined): Record<string, readonly string[]> {
  return Object.fromEntries((report?.links ?? []).map((link) => [link.from, link.to]));
}
