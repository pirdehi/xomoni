// Tests v2's reports (#621, ADR-0062): what a results page says, built deterministically from a scored take, the test's
// names and descriptions, and its report key's own lines and echoes. Every sentence is tied to a score or to the
// person's own shared words, and names what it is based on; where the report key has no line for a reading, the
// sentence is the scored dimension's own description, never a generic statement. Basic is short and playful (echoes
// by name only); advanced goes deep (facets, the function stack, the four shadow sides, in the grip, the unlived life,
// careers). Nothing here diagnoses or infers anything about health (ADR-0052): readings are of brand-relevant
// preferences, in plain words, and no result is meant for hiring or any decision about the person by others. The
// brand AI's narrative (#636, `report-narrative-v2.ts`) is written from this report's facts; this stays its grounded
// fallback, and the facts its sentences rest on. Pure.
import type { InstrumentV2, Level, TestKey } from './instrument-v2';
import { type ReportKeyV2, echoesOf, lineOf } from './report-key-v2';
import type {
  ArchetypeOutcome,
  NormUse,
  PerceptionOutcome,
  PersonalityOutcome,
  SharedWords,
  StrengthsOutcome,
  TestResultV2,
  ValuesOutcome,
} from './results-v2';
import type { Evidence } from './scoring-v2/math';
import type { FunctionCode, LetterReading, PersonalityResult } from './scoring-v2/personality';
import { POLES } from './scoring-v2/personality';

/** One row of a scores block: a scored scale, where it sits on its own scale, and its percentile when compared. */
export interface ScoreRow {
  readonly key: string;
  readonly name: string;
  /** Where the score sits on its scale, 0–100: the bar's length. */
  readonly position: number;
  /** The score as said: `4.3 of 5`, `72 of 100`. */
  readonly shown: string;
  readonly band?: string;
  /** The percentile in the comparison group, rounded (1–99), when the test is compared with one. */
  readonly percentile?: number;
  /** The person's own position: its place among their own scores, `2nd of your 5 domains`. */
  readonly place?: string;
}

/** A sentence or two, with what it rests on. */
export interface ReportText {
  readonly kind: 'text';
  readonly text: string;
  readonly basedOn: readonly string[];
}

/** A block of a report section. */
export type ReportBlock =
  | ReportText
  | {
      readonly kind: 'scores';
      readonly caption: string;
      /** The population comparison, phrased exactly (`populationPhrase`), when the rows carry percentiles. */
      readonly population: string | null;
      readonly rows: readonly ScoreRow[];
    }
  | {
      readonly kind: 'items';
      readonly items: readonly { readonly title: string; readonly text: string; readonly basedOn: readonly string[] }[];
    }
  | {
      readonly kind: 'echoes';
      readonly lead: string;
      readonly echoes: readonly { readonly name: string; readonly from?: string; readonly reason: string }[];
      readonly note: string;
    }
  | { readonly kind: 'words'; readonly items: readonly { readonly prompt: string; readonly text: string }[] }
  | { readonly kind: 'note'; readonly text: string }
  | {
      /** The brand AI's sentences (#636), each with what its facts are based on (`report-narrative-v2.ts`). */
      readonly kind: 'narrative';
      readonly sentences: readonly { readonly text: string; readonly basedOn: readonly string[] }[];
    };

/** A section of a report: its key (the page's anchor), its title and its blocks. */
export interface ReportSection {
  readonly key: string;
  readonly title: string;
  /** A section shown closed until opened (the shadow sides, in the grip): read when the person chooses to. */
  readonly collapsed?: boolean;
  readonly blocks: readonly ReportBlock[];
}

/** A test's report at one level. */
export interface ReportV2 {
  readonly test: TestKey;
  readonly level: Level;
  readonly title: string;
  readonly lead: string;
  readonly sections: readonly ReportSection[];
}

/** What every report says first. */
export const REPORT_NOTE =
  'Brand insight from your own answers: not a psychological assessment, not a diagnosis, and not for hiring or any decision others make about you.';

/** What every echoes block says under its names. */
export const ECHOES_NOTE =
  'Playful echoes for reflection, by name only. Nobody named here took this test, and Xomoni has no tie to any author, studio or rights holder.';

/** What the type lens says of itself. */
export const LENS_NOTE =
  'The type lens is worked out from your personality answers, not measured on its own. Type ideas are a popular lens with limited scientific support: keep what fits and leave what doesn’t.';

/** What the grip section always ends with. */
export const GRIP_NOTE =
  'This describes a common pattern of everyday strain, not a measure of wellbeing. If pressure is affecting your daily life, talking with someone you trust or a qualified professional can help.';

/** The eight functions' plain names (Jung's attitudes and functions). */
export const FUNCTION_NAMES: Readonly<Record<FunctionCode, string>> = {
  Se: 'Extraverted Sensing',
  Si: 'Introverted Sensing',
  Ne: 'Extraverted Intuition',
  Ni: 'Introverted Intuition',
  Te: 'Extraverted Thinking',
  Ti: 'Introverted Thinking',
  Fe: 'Extraverted Feeling',
  Fi: 'Introverted Feeling',
};

/** Each letter's plain name. */
const LETTER_NAMES: Readonly<Record<string, string>> = {
  E: 'Extraversion',
  I: 'Introversion',
  N: 'Intuition',
  S: 'Sensing',
  F: 'Feeling',
  T: 'Thinking',
  J: 'Judging',
  P: 'Perceiving',
};

/**
 * How a person meets pressure, in Xomoni's own words: `steady` (calm, assured) or `alert` (alert to risk and driven to
 * improve). Said apart from the four-letter code, never as a fifth letter, which would read like T for Thinking.
 */
export const PRESSURE_WORDS: Readonly<Record<'A' | 'T', string>> = { A: 'steady', T: 'alert' };

/** The lens code as a person reads it: the four letters, and how they meet pressure apart: `ENTJ · steady`. */
export function lensCodeLabel(code: string, suffix: 'A' | 'T' | null): string {
  return suffix ? `${code} · ${PRESSURE_WORDS[suffix]}` : code;
}

/** The note a shadow side gets when its function is one the person already uses often. */
export const SOFTENED_NOTE = 'You already use it often, so it may feel lighter for you.';

/** The four shadow sides' names and what each is, in plain words. */
const SHADOW_SIDES = {
  opposing: { name: 'The opposing voice', what: 'how you may push back when someone challenges your usual way' },
  'critical-elder': { name: 'The critical elder', what: 'how you may judge others harshly when you feel slighted' },
  trickster: { name: 'The trickster', what: 'where you may feel tripped up or tricked into doubt' },
  transformer: { name: 'The transformer', what: 'the side that, once welcomed, can open something new in you' },
} as const;

// ── Words ─────────────────────────────────────────────────────────────────────────────────────────
/** `1st`, `2nd`, `3rd`, `4th` … `11th`, `12th`, `13th`, `21st`. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${String(n)}th`;
  const suffix = ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${String(n)}${suffix}`;
}

/** A whole number with thousands separators: `619,000`. */
function grouped(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * The population comparison, phrased as the founder decided (2026-12-07): "compared with more than 619,000 people
 * internationally who took this test", the sample's size rounded down to the thousand ("more than" only when the size
 * is above it). The norm dataset is never named here: its credit is one of the sources. With a group, the comparison
 * is with that group within the sample.
 */
export function populationPhrase(size: number, group?: string | null): string {
  const people =
    size >= 1000 ? `${size % 1000 === 0 ? '' : 'more than '}${grouped(Math.floor(size / 1000) * 1000)}` : grouped(size);
  const base = `compared with ${people} people internationally who took this test`;
  return group ? `${base}, among them only the group ${group}` : base;
}

/** A percentile as shown: rounded to a whole number, held within 1–99, so nobody is told they are at 0 or 100. */
export function shownPercentile(percentile: number): number {
  return Math.min(99, Math.max(1, Math.round(percentile)));
}

/** A score on its scale, one decimal: `4.3 of 5`. */
function onScale(score: number, max: number): string {
  return `${score.toFixed(1)} of ${String(max)}`;
}

/** A 0–100 score as said: `72 of 100`. */
function ofHundred(score: number): string {
  return `${String(Math.round(score))} of 100`;
}

/** The position of `score` on `min`–`max`, 0–100. */
function position(score: number, min: number, max: number): number {
  return max === min ? 50 : Math.round(((score - min) / (max - min)) * 100);
}

/** A list in words: `a`, `a and b`, `a, b and c`. */
export function listed(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
}

/** A test's name for a dimension or a domain, else the key itself. */
function nameOf(test: InstrumentV2, key: string): string {
  return test.dimensions.find((d) => d.key === key)?.name ?? test.domains?.find((d) => d.key === key)?.name ?? key;
}

/** A test's description of a dimension or a domain. */
function describe(test: InstrumentV2, key: string): string | undefined {
  return (
    test.dimensions.find((d) => d.key === key)?.description ?? test.domains?.find((d) => d.key === key)?.description
  );
}

/** The report key's line for `lineKey`, else the description of `fallbackKey`, else `null`: never a generic line. */
function lineOr(test: InstrumentV2, lineKey: string, fallbackKey: string): string | null {
  return lineOf(test.report, lineKey) ?? describe(test, fallbackKey) ?? null;
}

/** The facet and domain scores a reading cites, by name: what a person can find on their own results page. */
function scoresCited(test: InstrumentV2, evidence: readonly Evidence[]): string[] {
  return evidence
    .filter((e) => e.source === 'facet' || e.source === 'domain')
    .map((e) => `${nameOf(test, e.key)}: ${e.value.toFixed(1)}`);
}

const text = (body: string, basedOn: readonly string[]): ReportText => ({ kind: 'text', text: body, basedOn });
const note = (body: string): ReportBlock => ({ kind: 'note', text: body });

/** The echoes block for the first matches that have echoes: basic shows three, advanced five; none, no block. */
function echoesBlock(
  report: ReportKeyV2 | undefined,
  matches: readonly string[],
  level: Level,
  lead: string,
): ReportBlock | null {
  const found = matches.flatMap((m) => echoesOf(report, m));
  if (found.length === 0) return null;
  const chosen =
    level === 'basic'
      ? [
          ...found.filter((e) => e.kind === 'figure').slice(0, 2),
          ...found.filter((e) => e.kind === 'character').slice(0, 1),
        ]
      : found.slice(0, 5);
  return {
    kind: 'echoes',
    lead,
    echoes: chosen.map((e) => ({ name: e.name, ...(e.from ? { from: e.from } : {}), reason: e.reason })),
    note: ECHOES_NOTE,
  };
}

/** The words of a person's own, as a block; none, no block. */
function wordsBlock(words: readonly SharedWords[]): ReportBlock[] {
  return words.length > 0 ? [{ kind: 'words', items: words.map((w) => ({ prompt: w.prompt, text: w.text })) }] : [];
}

/** What the advanced level adds, said on a basic report. */
function nextSection(adds: string): ReportSection {
  return { key: 'advanced', title: 'What the advanced level adds', blocks: [note(adds)] };
}

/** A section, or nothing when it has no block. */
function section(key: string, title: string, blocks: readonly (ReportBlock | null)[], collapsed = false) {
  const kept = blocks.filter((b): b is ReportBlock => b !== null);
  return kept.length > 0 ? [{ key, title, blocks: kept, ...(collapsed ? { collapsed } : {}) }] : [];
}

// ── Personality ───────────────────────────────────────────────────────────────────────────────────
/** A personality scale's band in words. */
const BAND_WORDS = { lower: 'lower', middle: 'middle', higher: 'higher' } as const;

function personalityRows(
  test: InstrumentV2,
  list: PersonalityResult['domains'] | PersonalityResult['facets'],
  max: number,
  min: number,
  of: string,
  scored: number = list.filter((entry) => entry.score !== null).length,
): ScoreRow[] {
  return list.flatMap((entry) => {
    if (entry.score === null) return [];
    return [
      {
        key: entry.key,
        name: nameOf(test, entry.key),
        position: position(entry.score, min, max),
        shown: onScale(entry.score, max),
        ...(entry.band ? { band: BAND_WORDS[entry.band] } : {}),
        ...(entry.percentile !== null ? { percentile: shownPercentile(entry.percentile) } : {}),
        ...(entry.place !== null ? { place: `${ordinal(entry.place)} of your ${String(scored)} ${of}` } : {}),
      },
    ];
  });
}

/** The population phrase for a normed result, with the group when one was picked. */
function populationOf(norms: NormUse | null, normed: boolean): string | null {
  if (!norms || !normed) return null;
  return populationPhrase(norms.sampleSize, norms.group?.label ?? null);
}

/** One letter in words: its lean and confidence, or balanced. */
function letterLine(reading: LetterReading): string {
  const [high, low] = POLES[reading.axis];
  const names = reading.axis === 'AT' ? PRESSURE_WORDS : LETTER_NAMES;
  const name = (letter: string) => (names as Record<string, string>)[letter] ?? letter;
  if (reading.balanced) return `Balanced between ${name(high)} and ${name(low)}.`;
  return `Leans ${name(reading.lean)}, ${reading.confidence} (${String(reading.leanPercent)}% toward it).`;
}

function personalityReport(test: InstrumentV2, outcome: PersonalityOutcome, level: Level): ReportSection[] {
  const r = outcome.result;
  const scale = test.parts.find((p) => p.kind === 'likert');
  const { min, max } = scale && 'scale' in scale ? scale.scale : { min: 1, max: 5 };
  const population = populationOf(outcome.norms, r.normed);
  const domains = r.domains.filter((d) => d.score !== null);
  const advanced = level === 'advanced';

  const domainItems = domains.flatMap((d) => {
    const line = d.band ? lineOr(test, `domain:${d.key}:${d.band}`, d.key) : describe(test, d.key);
    if (!line || d.score === null) return [];
    const based = [`${nameOf(test, d.key)}: ${onScale(d.score, max)}`];
    if (d.percentile !== null) based.push(`${ordinal(shownPercentile(d.percentile))} percentile`);
    return [{ title: `${nameOf(test, d.key)}${d.band ? `, ${BAND_WORDS[d.band]}` : ''}`, text: line, basedOn: based }];
  });
  const sections: ReportSection[] = [
    ...section('domains', `Your ${String(r.domains.length)} domains`, [
      {
        kind: 'scores',
        caption: `Each domain on its ${String(min)}–${String(max)} scale, with its place among your own domains.`,
        population,
        rows: personalityRows(test, r.domains, max, min, 'domains'),
      },
      domainItems.length > 0 ? { kind: 'items', items: domainItems } : null,
    ]),
  ];

  if (advanced) {
    const scoredFacets = r.facets.filter((f) => f.score !== null).length;
    const facetBlocks: ReportBlock[] = domains.map((d) => ({
      kind: 'scores',
      caption: `${nameOf(test, d.key)}: its facets.`,
      population,
      rows: personalityRows(
        test,
        r.facets.filter((f) => f.domain === d.key),
        max,
        min,
        'facets',
        scoredFacets,
      ),
    }));
    sections.push(...section('facets', 'Your facets', facetBlocks));
    const aspects = r.aspects.flatMap((a) => {
      if (a.score === null) return [];
      const name = test.report?.aspects?.find((x) => x.key === a.key)?.name ?? a.key;
      return [{ key: a.key, name, position: position(a.score, min, max), shown: onScale(a.score, max) }];
    });
    if (aspects.length > 0)
      sections.push({
        key: 'aspects',
        title: 'Your aspects',
        blocks: [
          {
            kind: 'scores',
            caption: 'Derived from your facets: two for each domain.',
            population: null,
            rows: aspects,
          },
        ],
      });
  }

  const lens = r.lens;
  if (lens) {
    const code = lensCodeLabel(lens.code, lens.suffix);
    const letters = (['EI', 'NS', 'FT', 'JP', 'AT'] as const).map((axis) => lens.letters[axis]);
    const lensBlocks: ReportBlock[] = [
      text(
        lens.balanced.length > 0
          ? `Your lens code is ${code}: an x marks a letter where you sit between the two sides.`
          : `Your lens code is ${code}.`,
        letters.flatMap((l) => scoresCited(test, l.basedOn)),
      ),
      {
        kind: 'items',
        items: letters.map((l) => ({
          title: l.axis === 'AT' ? 'Under pressure' : `${POLES[l.axis][0]} or ${POLES[l.axis][1]}`,
          text: letterLine(l),
          basedOn: scoresCited(test, l.basedOn),
        })),
      },
    ];
    if (lens.dominant.shown) {
      const fn = lens.dominant.function;
      lensBlocks.push(
        text(
          `Your dominant function is ${FUNCTION_NAMES[fn]}.${lineOf(test.report, `function:${fn}`) ? ` ${lineOf(test.report, `function:${fn}`) ?? ''}` : ''}`,
          [`Your code ${code}`],
        ),
      );
    } else {
      const [a, b] = lens.dominant.between;
      lensBlocks.push(
        text(
          `A letter that decides your dominant function is balanced: it sits between ${FUNCTION_NAMES[a]} and ${FUNCTION_NAMES[b]}.`,
          [`Your code ${code}`],
        ),
      );
    }
    lensBlocks.push(note(LENS_NOTE));
    sections.push({ key: 'lens', title: 'Your type lens', blocks: lensBlocks });

    if (advanced && lens.stack) {
      const stack = lens.stack;
      if (stack.kind === 'one') {
        const s = stack.stack;
        const positions: [string, FunctionCode][] = [
          ['Dominant', s.dominant],
          ['Auxiliary', s.auxiliary],
          ['Tertiary', s.tertiary],
          ['Inferior', s.inferior],
        ];
        sections.push({
          key: 'stack',
          title: 'Your function stack',
          blocks: [
            {
              kind: 'items',
              items: positions.map(([label, fn]) => ({
                title: `${label}: ${FUNCTION_NAMES[fn]}`,
                text:
                  lineOf(test.report, `function:${fn}`) ??
                  `${FUNCTION_NAMES[fn]} is your ${label.toLowerCase()} function in the ${s.code} pattern.`,
                basedOn: [
                  `Your code ${code}`,
                  ...(lens.anchors[fn] !== null
                    ? [`Its anchor facets: ${(lens.anchors[fn] ?? 0).toFixed(1)} of ${String(max)}`]
                    : []),
                ],
              })),
            },
          ],
        });
      } else if (stack.kind === 'two-close') {
        const [a, b] = stack.stacks;
        sections.push({
          key: 'stack',
          title: 'Your function stack',
          blocks: [
            text(
              `One letter of yours is balanced, so two patterns sit close: ${a.code} (led by ${FUNCTION_NAMES[a.dominant]}) and ${b.code} (led by ${FUNCTION_NAMES[b.dominant]}).`,
              [`Your code ${code}`],
            ),
          ],
        });
      }
    }

    if (advanced && lens.shadow) {
      const shadow = lens.shadow;
      sections.push({
        key: 'shadow',
        title: 'Your four shadow sides',
        collapsed: true,
        blocks: shadow.shown
          ? [
              note('Each side is a reflection to try on, not a fact about you. Open the ones you want to read.'),
              {
                kind: 'items',
                items: shadow.positions.map((p) => ({
                  title: `${SHADOW_SIDES[p.position].name}: ${FUNCTION_NAMES[p.function]}`,
                  text: [
                    lineOf(test.report, `shadow:${p.position}:${p.function}`) ??
                      lineOf(test.report, `shadow:${p.position}`) ??
                      `${FUNCTION_NAMES[p.function]} in this place is ${SHADOW_SIDES[p.position].what}.`,
                    ...(p.softened ? [SOFTENED_NOTE] : []),
                  ].join(' '),
                  basedOn: [
                    `Your code ${code}`,
                    ...(p.anchor !== null ? [`Its anchor facets: ${p.anchor.toFixed(1)} of ${String(max)}`] : []),
                  ],
                })),
              },
            ]
          : [
              note(
                `The shadow sides need every letter of the code to be clear; yours is balanced on ${listed(shadow.balanced)}, so they aren't read.`,
              ),
            ],
      });
    }

    if (advanced && lens.grip) {
      const g = lens.grip;
      const shading = g.shading.map((f) => `${nameOf(test, f.facet)} (${onScale(f.score, max)})`);
      sections.push({
        key: 'grip',
        title: 'In the grip',
        collapsed: true,
        blocks: [
          text(
            `${lineOf(test.report, `grip:${g.inferior}`) ?? `Under long strain, your least practised side, ${FUNCTION_NAMES[g.inferior]}, may come out more than usual.`}${
              g.calm
                ? ' None of your steadiness facets is low, so this is most likely only after long strain.'
                : ` Your lower ${shading.length === 1 ? 'facet here is' : 'facets here are'} ${listed(shading)}.`
            }${g.developed ? ' You already use this side often, so the pattern is often milder and shorter.' : ''}`,
            scoresCited(test, g.basedOn),
          ),
          note(GRIP_NOTE),
        ],
      });
    }
  }

  const strengths = r.topStrengths.map((f) => ({
    title: nameOf(test, f.facet),
    text: lineOr(test, `facet:${f.facet}:higher`, f.facet) ?? nameOf(test, f.facet),
    basedOn: [
      `${nameOf(test, f.facet)}: ${onScale(f.score, max)}`,
      ...(f.percentile != null ? [`${ordinal(shownPercentile(f.percentile))} percentile`] : []),
    ],
  }));
  sections.push({
    key: 'strengths',
    title: 'Your top strengths',
    blocks:
      strengths.length > 0
        ? [{ kind: 'items', items: strengths }]
        : [
            note(
              `None of your facets reached 4 of ${String(max)}, so no strength is named here: your domains say more.`,
            ),
          ],
  });

  if (advanced && r.overused && r.overused.facets.length > 0)
    sections.push({
      key: 'overused',
      title: 'When a strength runs hot',
      blocks: [
        {
          kind: 'items',
          items: r.overused.facets.map((f) => ({
            title: nameOf(test, f.facet),
            text:
              lineOf(test.report, `overused:${f.facet}`) ??
              `${nameOf(test, f.facet)} is among your very highest: worth noticing when it serves you and when it takes over.`,
            basedOn: [
              `${nameOf(test, f.facet)}: ${onScale(f.score, max)}`,
              ...(f.percentile != null ? [`${ordinal(shownPercentile(f.percentile))} percentile`] : []),
            ],
          })),
        },
      ],
    });
  if (advanced && r.blindSpots) {
    const spots = r.blindSpots;
    sections.push(
      ...section('blind-spots', 'What others may notice before you do', [
        spots.facets.length > 0
          ? {
              kind: 'items',
              items: spots.facets.map((f) => ({
                title: nameOf(test, f.facet),
                text: lineOr(test, `facet:${f.facet}:lower`, f.facet) ?? nameOf(test, f.facet),
                basedOn: [`${nameOf(test, f.facet)}: ${onScale(f.score, max)}`],
              })),
            }
          : null,
        spots.lessPractised.length > 0
          ? text(
              `Your less practised sides in the lens: ${listed(spots.lessPractised.map((fn) => FUNCTION_NAMES[fn]))}.`,
              lens ? [`Your code ${lensCodeLabel(lens.code, lens.suffix)}`] : [],
            )
          : null,
      ]),
    );
  }

  if (lens) {
    const lean = lens.balanced.length > 0;
    const echoes = echoesBlock(
      test.report,
      [`code:${lens.leaningCode}`],
      level,
      lean
        ? `Your lean, ${lens.leaningCode}, echoes the spirit of:`
        : `Your pattern, ${lens.leaningCode}, echoes the spirit of:`,
    );
    if (echoes) sections.push({ key: 'echoes', title: 'Echoes', blocks: [echoes] });
  }
  if (!advanced)
    sections.push(
      nextSection(
        'Your facets one by one, your function stack, your four shadow sides, how strain may show, the strengths that can run hot, and what others may notice first.',
      ),
    );
  return sections;
}

// ── Values ────────────────────────────────────────────────────────────────────────────────────────
/** A card's name in the test, by its key. */
function cardName(test: InstrumentV2, cardKey: string): string {
  for (const p of test.parts) {
    const parts = p.kind === 'gated' ? p.parts : p.kind === 'rater-form' ? [] : [p];
    for (const inner of parts)
      if (inner.kind === 'cards') {
        const found = inner.cards.find((c) => c.key === cardKey);
        if (found) return found.name;
      }
  }
  return cardKey;
}

/** A life domain's label in the test, by its item key. */
function itemLabel(test: InstrumentV2, itemKey: string): string {
  for (const p of test.parts) {
    const parts = p.kind === 'gated' || p.kind === 'rater-form' ? p.parts : [p];
    for (const inner of parts)
      if (inner.kind === 'likert') {
        const found = inner.items.find((i) => i.key === itemKey);
        if (found) return found.label ?? found.text;
      }
  }
  return itemKey;
}

const MEANING_WORDS = {
  anchored: 'Your life feels meaningful to you, and you aren’t searching hard for more.',
  'anchored-and-growing': 'Your life feels meaningful to you, and you keep looking for more of it.',
  exploring: 'You are looking for meaning more than you feel you have found it: a time of exploring.',
  'present-focused': 'Neither finding nor searching for meaning is high for you now: your attention is on the present.',
  'in-between': 'Your sense of meaning sits in between: some found, some still open.',
} as const;

function valuesReport(test: InstrumentV2, outcome: ValuesOutcome, level: Level): ReportSection[] {
  const v = outcome.values;
  const advanced = level === 'advanced';
  if (v.status !== 'scored')
    return [
      {
        key: 'values',
        title: 'Your values',
        blocks: [note('Not enough of the values questions were answered to rank your values.')],
      },
    ];
  const byKey = new Map(v.values.map((x) => [x.key, x]));
  const topItems = v.topValues.map((k) => {
    const score = byKey.get(k);
    return {
      title: nameOf(test, k),
      text: lineOr(test, `value:${k}`, k) ?? nameOf(test, k),
      basedOn: [
        ...(score?.display != null ? [`${nameOf(test, k)}: ${ofHundred(score.display)} against your own average`] : []),
        ...(score?.pileMean != null ? ['Your card sort'] : []),
      ],
    };
  });
  const sections: ReportSection[] = [
    {
      key: 'top-values',
      title: `Your top ${String(v.topValues.length)} values`,
      blocks: [
        note('Each value is scored against your own average, so 50 is your usual: these are not percentiles.'),
        { kind: 'items', items: topItems },
      ],
    },
  ];
  if (advanced)
    sections.push({
      key: 'all-values',
      title: 'All your values',
      blocks: [
        {
          kind: 'scores',
          caption: 'Each value against your own average (50), from first place to last.',
          population: null,
          rows: v.ranking.flatMap((k) => {
            const s = byKey.get(k);
            if (!s || s.display === null || s.place === null) return [];
            return [
              {
                key: k,
                name: nameOf(test, k),
                position: Math.round(s.display),
                shown: ofHundred(s.display),
                place: `${ordinal(s.place)} of your ${String(v.ranking.length)} values`,
              },
            ];
          }),
        },
        ...(v.bottomValues.length > 0
          ? [
              text(
                `The values you lean on least: ${listed(v.bottomValues.map((k) => nameOf(test, k)))}. Lower here means less central to you, not wrong.`,
                v.bottomValues.map((k) => `${nameOf(test, k)}: ${ofHundred(byKey.get(k)?.display ?? 50)}`),
              ),
            ]
          : []),
      ],
    });
  if (v.cards && v.cards.ranked.length > 0) {
    const cards = v.cards;
    sections.push({
      key: 'cards',
      title: 'The cards you put first',
      blocks: [
        {
          kind: 'items',
          items: cards.ranked.map((c, i) => ({
            title: `${ordinal(i + 1)}: ${cardName(test, c.card)}`,
            text: c.converges
              ? `It fits your questionnaire too: ${nameOf(test, c.value)} is among your top values there.`
              : c.checkIn
                ? `Worth a check-in: ${nameOf(test, c.value)} ranks lower in your questionnaire.`
                : `It stands for ${nameOf(test, c.value)}.`,
            basedOn: [
              'Your ranked cards',
              ...(c.likertPlace !== null
                ? [`${nameOf(test, c.value)}: ${ordinal(c.likertPlace)} in your questionnaire`]
                : []),
            ],
          })),
        },
      ],
    });
  }
  if (v.tensions.length > 0)
    sections.push({
      key: 'tensions',
      title: 'Values that pull apart',
      blocks: [
        {
          kind: 'items',
          items: v.tensions.map((t) => ({
            title: `${nameOf(test, t.a)} and ${nameOf(test, t.b)}`,
            text:
              lineOf(test.report, `tension:${t.a}:${t.b}`) ??
              `Both rank high for you, and they often pull in different directions: a choice your brand can make on purpose.`,
            basedOn: [`${nameOf(test, t.a)} and ${nameOf(test, t.b)}, both in your top values`],
          })),
        },
      ],
    });
  if (advanced && v.settled.length > 0)
    sections.push({
      key: 'settled',
      title: 'Trade-offs you have settled',
      blocks: [
        text(
          v.settled.map((s) => `${nameOf(test, s.top)} over ${nameOf(test, s.bottom)}`).join('; ') + '.',
          v.settled.map((s) => `${nameOf(test, s.top)} near your top, ${nameOf(test, s.bottom)} near your bottom`),
        ),
      ],
    });
  if (advanced && outcome.meaning?.reading) {
    const m = outcome.meaning;
    const reading = m.reading;
    if (reading)
      sections.push({
        key: 'meaning',
        title: 'Meaning and calling',
        blocks: [
          text(lineOf(test.report, `meaning:${reading}`) ?? MEANING_WORDS[reading], [
            ...(m.presence.score !== null ? [`Meaning found: ${m.presence.score.toFixed(1)}`] : []),
            ...(m.search.score !== null ? [`Meaning sought: ${m.search.score.toFixed(1)}`] : []),
          ]),
          ...(m.workAndLifeDiffer
            ? [
                text('Your work and the rest of your life carry meaning differently for you.', [
                  'Calling and meaning found',
                ]),
              ]
            : []),
        ],
      });
  }
  if (advanced && outcome.lifestyle && outcome.lifestyle.profile.length > 0) {
    const l = outcome.lifestyle;
    const slider = (key: string) =>
      test.parts
        .flatMap((p) => (p.kind === 'gated' ? p.parts : p.kind === 'rater-form' ? [] : [p]))
        .flatMap((p) => (p.kind === 'sliders' ? p.items.filter((i) => i.key === key) : []))[0];
    const strength = { clear: 'A clear preference', lean: 'A lean', flexible: 'Open either way' } as const;
    sections.push({
      key: 'lifestyle',
      title: 'The life you want around your work',
      blocks: [
        {
          kind: 'items',
          items: l.profile.map((pref) => {
            const s = slider(pref.card);
            const both = s ? `${s.left.label} or ${s.right.label}` : undefined;
            const chosen = pref.end === 'left' ? s?.left.label : pref.end === 'right' ? s?.right.label : both;
            return {
              title: chosen ?? both ?? 'One of your sliders',
              text: `${strength[pref.strength]}${pref.starred ? ', and one that matters a lot to you' : ''}${
                pref.match ? `: it fits ${nameOf(test, pref.match)}, one of your top values` : ''
              }${pref.checkIn && !pref.match ? `: worth a check-in, as ${nameOf(test, pref.checkIn)} ranks low for you` : ''}.`,
              basedOn: [both ? `${both}: your slider` : 'Your slider'],
            };
          }),
        },
        ...(l.partial ? [note('Fewer than three quarters of the cards were set, so this profile is partial.')] : []),
      ],
    });
  }
  if (advanced && outcome.unlived) {
    const u = outcome.unlived;
    sections.push({
      key: 'unlived',
      title: 'Your unlived life: open doors',
      collapsed: true,
      blocks: [
        note(
          'Read these as invitations, never as losses. You chose to answer this section, and you can leave it unread.',
        ),
        ...(u.invitations.length > 0
          ? [
              {
                kind: 'items' as const,
                items: u.invitations.map((g) => ({
                  title: itemLabel(test, g.domain),
                  text: `You would love more here than there is now${g.values.length > 0 ? `, and it touches ${listed(g.values.map((k) => nameOf(test, k)))}, among your top values` : ''}.`,
                  basedOn: [`Now ${String(g.now)} of 10, wished for ${String(g.love)} of 10`],
                })),
              },
            ]
          : []),
        ...(u.brightSpots.length > 0
          ? [
              text(
                `Already full for you: ${listed(u.brightSpots.map((g) => itemLabel(test, g.domain)))}.`,
                u.brightSpots.map((g) => `${itemLabel(test, g.domain)}: now ${String(g.now)} of 10`),
              ),
            ]
          : []),
        ...(u.close
          ? [text('The life you live and the life you would love are close in every area you rated.', ['Your ratings'])]
          : []),
      ],
    });
  }
  sections.push(...section('words', 'In your words', wordsBlock(outcome.words)));
  const echoes = echoesBlock(
    test.report,
    v.topValues[0] ? [`value:${v.topValues[0]}`] : [],
    level,
    `Your top value, ${v.topValues[0] ? nameOf(test, v.topValues[0]) : ''}, echoes the spirit of:`,
  );
  if (echoes) sections.push({ key: 'echoes', title: 'Echoes', blocks: [echoes] });
  if (!advanced)
    sections.push(
      nextSection(
        'All your values in order, the trade-offs you have settled, meaning and calling, the life you want around your work, and, if you choose, your unlived life.',
      ),
    );
  return sections;
}

// ── Strengths and careers ─────────────────────────────────────────────────────────────────────────
const FIT_WORDS = { strong: 'Strong fit', good: 'Good fit', 'worth-exploring': 'Worth exploring' } as const;

function strengthsReport(test: InstrumentV2, outcome: StrengthsOutcome, level: Level): ReportSection[] {
  const advanced = level === 'advanced';
  const sections: ReportSection[] = [];
  const letterName = (letter: string) => {
    const dimension = test.report?.interests?.find((e) => e.letter === letter)?.dimension;
    return dimension ? nameOf(test, dimension) : letter;
  };
  const interests = outcome.interests;
  if (interests?.status === 'scored') {
    const letters = interests.code.split('');
    sections.push({
      key: 'code',
      title: `Your interest code: ${interests.code}`,
      blocks: [
        {
          kind: 'items',
          items: letters.map((l, i) => ({
            title: `${ordinal(i + 1)}: ${letterName(l)}`,
            text:
              lineOf(test.report, `interest:${l}`) ??
              describe(test, test.report?.interests?.find((e) => e.letter === l)?.dimension ?? '') ??
              letterName(l),
            basedOn: [`${letterName(l)}: ${ofHundred(interests.scores[l as keyof typeof interests.scores])}`],
          })),
        },
        ...(interests.differentiationBand === 'broad'
          ? [note('Your interests are spread widely, so this code is a loose starting point.')]
          : []),
        ...(interests.lowInterest
          ? [note('None of these activities pulls you strongly yet, so your strengths say more for now.')]
          : []),
      ],
    });
  }
  const s = outcome.strengths;
  if (s.status === 'scored') {
    const byKey = new Map(s.scores.map((x) => [x.key, x]));
    sections.push({
      key: 'strengths',
      title: `Your top ${String(s.top.length)} strengths`,
      blocks: [
        {
          kind: 'items',
          items: s.top.map((k) => ({
            title: nameOf(test, k),
            text: lineOr(test, `strength:${k}`, k) ?? nameOf(test, k),
            basedOn: [
              `${nameOf(test, k)}: ${ordinal(byKey.get(k)?.place ?? 1)} of your ${String(s.scores.length)} strengths`,
            ],
          })),
        },
        ...(s.ties.length > 0
          ? [note('Some strengths tie at the cut; the test’s own order decided which are listed.')]
          : []),
      ],
    });
    if (advanced) {
      sections.push({
        key: 'all-strengths',
        title: 'All your strengths',
        blocks: [
          {
            kind: 'scores',
            caption: 'Each strength on 0–100, with its place among your own strengths.',
            population: null,
            rows: s.ranking.flatMap((k) => {
              const x = byKey.get(k);
              return x
                ? [
                    {
                      key: k,
                      name: nameOf(test, k),
                      position: Math.round(x.score),
                      shown: ofHundred(x.score),
                      place: `${ordinal(x.place)} of your ${String(s.scores.length)} strengths`,
                    },
                  ]
                : [];
            }),
          },
          ...(s.lesser.length > 0
            ? [
                text(
                  `Your lesser strengths: ${listed(s.lesser.map((k) => nameOf(test, k)))}. Lesser here means less used by you, not a weakness.`,
                  s.lesser.map((k) => `${nameOf(test, k)}: ${ofHundred(byKey.get(k)?.score ?? 0)}`),
                ),
              ]
            : []),
          ...(s.runsHot.length > 0
            ? [
                text(
                  `When a strength runs hot: ${listed(s.runsHot.map((k) => nameOf(test, k)))} are worth watching, as a strength used everywhere can crowd out others.`,
                  s.runsHot.map((k) => `${nameOf(test, k)}: ${ofHundred(byKey.get(k)?.score ?? 0)}`),
                ),
              ]
            : []),
        ],
      });
    }
  } else {
    sections.push({
      key: 'strengths',
      title: 'Your strengths',
      blocks: [note('Not enough of the strengths questions were answered to rank them.')],
    });
  }
  const careers = outcome.careers;
  if (careers && careers.matches.length > 0)
    sections.push({
      key: 'careers',
      title: advanced ? 'Career directions to explore' : `${String(careers.matches.length)} career directions`,
      blocks: [
        {
          kind: 'items',
          items: careers.matches.map((m) => {
            const why: string[] = [];
            if (m.reasons.interest?.kind === 'shared')
              why.push(`it shares ${listed(m.reasons.interest.letters.map(letterName))} with your code`);
            else if (m.reasons.interest?.kind === 'neighbour')
              why.push(
                `its ${letterName(m.reasons.interest.careerLetter)} sits next to your ${letterName(m.reasons.interest.personLetter)}`,
              );
            if (m.reasons.strengths)
              why.push(`it calls on ${listed(m.reasons.strengths.strengths.map((k) => nameOf(test, k)))}`);
            const stretch =
              advanced && m.reasons.stretch.length > 0
                ? ` It would stretch ${listed(m.reasons.stretch.map((k) => nameOf(test, k)))}.`
                : '';
            return {
              title: `${outcome.careerTitles[m.career] ?? m.career}: ${FIT_WORDS[m.band]}`,
              text: `${why.length > 0 ? `Why: ${why.join(', and ')}.` : 'It passed the interest match.'}${stretch}`,
              basedOn: ['Your interest code', 'Your strengths'],
            };
          }),
        },
        note('Directions to explore, not a verdict: matching reads only your interests and strengths.'),
      ],
    });
  const top = s.status === 'scored' ? s.top[0] : undefined;
  const code = interests?.status === 'scored' ? interests.code : '';
  const echoes = echoesBlock(
    test.report,
    [...(code ? [`letters:${code.slice(0, 2)}`] : []), ...(top ? [`strength:${top}`] : [])],
    level,
    'Your profile echoes the spirit of:',
  );
  if (echoes) sections.push({ key: 'echoes', title: 'Echoes', blocks: [echoes] });
  if (!advanced)
    sections.push(
      nextSection(
        'Every strength in order, your lesser strengths, what runs hot, and ten to twenty careers with why each fits and what it would stretch.',
      ),
    );
  return sections;
}

// ── Archetypes ────────────────────────────────────────────────────────────────────────────────────
function archetypeReport(test: InstrumentV2, outcome: ArchetypeOutcome, level: Level): ReportSection[] {
  const a = outcome.archetypes;
  const advanced = level === 'advanced';
  if (a.status !== 'scored')
    return [
      { key: 'archetype', title: 'Your archetype', blocks: [note('Not enough answers to read your archetypes.')] },
    ];
  const scores = new Map(a.scores.map((x) => [x.key, x.score]));
  const lead = a.lead;
  const said = (k: string) => `${nameOf(test, k)}: ${ofHundred(scores.get(k) ?? 0)}`;
  const leadText =
    lead.confidence === 'close' && lead.second
      ? `${nameOf(test, lead.primary)} and ${nameOf(test, lead.second)} sit close together: read them as a blend.`
      : `Your primary archetype is ${nameOf(test, lead.primary)}${lead.second ? `, with ${nameOf(test, lead.second)} ${advanced ? 'as your secondary' : 'close behind'}` : ''}.`;
  const sections: ReportSection[] = [
    {
      key: 'archetype',
      title: `Your archetype: ${nameOf(test, lead.primary)}`,
      blocks: [
        text(leadText, [said(lead.primary), ...(lead.second ? [said(lead.second)] : [])]),
        ...[lead.primary, lead.second].flatMap((k) => {
          if (!k) return [];
          const line = lineOr(test, `archetype:${k}`, k);
          return line ? [text(line, [said(k)])] : [];
        }),
        ...(advanced && lead.third
          ? [text(`${nameOf(test, lead.third)} is close behind your two.`, [said(lead.third)])]
          : []),
      ],
    },
    {
      key: 'scores',
      title: `All ${String(a.ranking.length)}, as you answered`,
      blocks: [
        {
          kind: 'scores',
          caption: 'Each archetype on 0–100, from your answers.',
          population: null,
          rows: a.ranking.flatMap((k, i) => {
            const score = scores.get(k);
            return score == null
              ? []
              : [
                  {
                    key: k,
                    name: nameOf(test, k),
                    position: Math.round(score),
                    shown: ofHundred(score),
                    place: `${ordinal(i + 1)} of ${String(a.ranking.length)}`,
                  },
                ];
          }),
        },
      ],
    },
  ];
  if (!advanced && a.scenarios) {
    const sc = a.scenarios;
    sections.push({
      key: 'scenarios',
      title: 'Your choices in the scenarios',
      blocks: [
        text(
          sc.agreement === 'agreed'
            ? 'Your scenario choices agreed with your top two.'
            : sc.agreement === 'partly'
              ? `Your scenario choices partly agreed with your top two${sc.elsewhere ? `, and also pointed to ${nameOf(test, sc.elsewhere)}` : ''}.`
              : `Your scenario choices went elsewhere${sc.elsewhere ? `, mostly to ${nameOf(test, sc.elsewhere)}` : ''}.`,
          [`${String(sc.onTopTwo)} of your picks on your top two`],
        ),
      ],
    });
  }
  if (advanced) {
    const driveName = (k: string) => test.report?.drives?.find((d) => d.key === k)?.name ?? k;
    const drives = a.drives.filter((d) => d.score !== null);
    if (drives.length > 0)
      sections.push({
        key: 'drives',
        title: 'Your drives',
        blocks: [
          {
            kind: 'scores',
            caption: 'Each drive is the mean of its archetypes.',
            population: null,
            rows: drives.map((d) => ({
              key: d.key,
              name: driveName(d.key),
              position: Math.round(d.score ?? 0),
              shown: ofHundred(d.score ?? 0),
            })),
          },
          ...(a.topDrive
            ? [
                text(lineOf(test.report, `drive:${a.topDrive}`) ?? `${driveName(a.topDrive)} moves you most.`, [
                  `${driveName(a.topDrive)}: your highest drive`,
                ]),
              ]
            : []),
          ...(a.lowestDrive
            ? [
                text(`${driveName(a.lowestDrive)} is the motivation your brand leans on least.`, [
                  `${driveName(a.lowestDrive)}: your lowest drive`,
                ]),
              ]
            : []),
          ...(a.oppositeDrives
            ? [
                text('Your two leading archetypes sit in opposite drives: a range your brand can use on purpose.', [
                  'Your primary and secondary',
                ]),
              ]
            : []),
        ],
      });
    if (a.forcedPick)
      sections.push({
        key: 'forced',
        title: 'When you had to choose',
        blocks: [
          text(
            `When made to choose, you picked ${nameOf(test, a.forcedPick)} as most like you more often than your primary.`,
            ['Your forced choices'],
          ),
        ],
      });
    if (outcome.reflected && a.reflection) {
      const r = a.reflection;
      sections.push({
        key: 'reflection',
        title: 'Your shadow and golden shadow',
        collapsed: true,
        blocks: [
          note('You chose to answer this reflection. Each part is an invitation to look, not a verdict.'),
          ...(r.shadow
            ? [
                text(
                  `${lineOf(test.report, `shadow-archetype:${r.shadow.archetype}`) ?? `Under pressure, ${nameOf(test, r.shadow.archetype)} may take over in you.`}${
                    r.shadow.lowGift ? ' It shows under pressure though it isn’t an everyday strength of yours.' : ''
                  }`,
                  [`${nameOf(test, r.shadow.archetype)}: your answer about being stretched`],
                ),
              ]
            : [
                text('None of the patterns under pressure reached “often” for you.', [
                  'Your answers about being stretched',
                ]),
              ]),
          ...(r.goldenShadow
            ? [
                text(
                  lineOf(test.report, `golden:${r.goldenShadow.archetype}`) ??
                    `You admire ${nameOf(test, r.goldenShadow.archetype)} in others but don’t claim it yet: a quality you may grow into.`,
                  [`${nameOf(test, r.goldenShadow.archetype)}: what you admire in others`],
                ),
              ]
            : []),
        ],
      });
    }
    if (a.mostRejected)
      sections.push({
        key: 'rejected',
        title: 'The one you pushed away',
        blocks: [
          text(
            `You picked ${nameOf(test, a.mostRejected.archetype)} as least like you ${String(a.mostRejected.count)} times.`,
            ['Your forced choices'],
          ),
        ],
      });
  }
  const echoes = echoesBlock(
    test.report,
    [`archetype:${lead.primary}`],
    level,
    `Your primary archetype, ${nameOf(test, lead.primary)}, echoes the spirit of:`,
  );
  if (echoes) sections.push({ key: 'echoes', title: 'Echoes', blocks: [echoes] });
  sections.push({
    key: 'about',
    title: 'About archetypes',
    blocks: [
      note('Archetypes are a storytelling lens with limited scientific evidence: use what helps you tell your story.'),
    ],
  });
  if (!advanced)
    sections.push(
      nextSection(
        'Your secondary archetype, your drives, your choices when forced, and, if you choose, your shadow and golden shadow.',
      ),
    );
  return sections;
}

// ── Perception ────────────────────────────────────────────────────────────────────────────────────
/** A word's text in the test, by its option key. */
function wordText(test: InstrumentV2, key: string): string {
  for (const p of test.parts) {
    if (p.kind !== 'choice') continue;
    const options = [...(p.options ?? []), ...p.items.flatMap((i) => i.options ?? [])];
    const found = options.find((o) => o.key === key);
    if (found) return found.text;
  }
  return key;
}

function perceptionReport(test: InstrumentV2, outcome: PerceptionOutcome, level: Level): ReportSection[] {
  const s = outcome.self;
  const advanced = level === 'advanced';
  const words = (keys: readonly string[]) => listed(keys.map((k) => wordText(test, k)));
  const sections: ReportSection[] = [
    ...section('words-now-want', 'Where you are and where you want to go', [
      s.keep.length > 0 ? text(`Keep: ${words(s.keep)}.`, ['In both your now and your want words']) : null,
      s.growInto.length > 0 ? text(`Grow into: ${words(s.growInto)}.`, ['In your want words only']) : null,
      s.letGo.length > 0 ? text(`Let go: ${words(s.letGo)}.`, ['In your now words only']) : null,
    ]),
    ...section('gaps', 'Your biggest gaps', [
      s.gaps.length > 0
        ? {
            kind: 'items',
            items: s.gaps.map((g) => ({
              title: itemLabel(test, g.attribute),
              text: `You rate it ${String(g.now)} now and want ${String(g.want)}.`,
              basedOn: [`${itemLabel(test, g.attribute)}: now ${String(g.now)}, want ${String(g.want)}`],
            })),
          }
        : null,
    ]),
    ...section('hypotheses', 'What to test with others', [
      s.hypotheses.keepWord
        ? text(`Do others see you as ${wordText(test, s.hypotheses.keepWord)}?`, ['A word you keep'])
        : null,
      s.hypotheses.evaluativeGap
        ? text(`How ${itemLabel(test, s.hypotheses.evaluativeGap).toLowerCase()} do others find you?`, [
            'Your largest gap that others judge well',
          ])
        : null,
      s.hypotheses.growWord
        ? text(`Is ${wordText(test, s.hypotheses.growWord)} landing yet?`, ['A word you want to grow into'])
        : null,
    ]),
    ...section('words', 'In your words', wordsBlock(outcome.words)),
  ];
  if (advanced && outcome.equity && outcome.equity.some((e) => e.self !== null))
    sections.push({
      key: 'equity',
      title: 'Your brand, as you see it',
      blocks: [
        {
          kind: 'scores',
          caption: 'Your own view on 0–100; no comparison group.',
          population: null,
          rows: outcome.equity.flatMap((e) =>
            e.self === null
              ? []
              : [{ key: e.key, name: nameOf(test, e.key), position: Math.round(e.self), shown: ofHundred(e.self) }],
          ),
        },
        ...outcome.equity
          .filter((e) => e.gapToCheck)
          .map((e) =>
            text(`${nameOf(test, e.key)}: your view is well above your raters’. A gap to check, not a mistake.`, [
              'Your view and your raters’',
            ]),
          ),
      ],
    });
  if (advanced) {
    const r = outcome.raters;
    if (r.shown) {
      const j = r.result.johari;
      const counts = (list: readonly { word: string; count: number }[]) => list.map((w) => wordText(test, w.word));
      sections.push({
        key: 'others',
        title: 'How others see you',
        blocks: [
          note(`From ${String(r.result.raters)} people, read together: no single answer is shown.`),
          ...(j.open.length > 0
            ? [text(`Seen as you see yourself: ${listed(counts(j.open))}.`, ['Your words and theirs'])]
            : []),
          ...(j.blind.length > 0
            ? [text(`Seen by others, not in your own words: ${listed(counts(j.blind))}.`, ['Their words'])]
            : []),
          ...(j.hidden.length > 0
            ? [
                text(`In your words, not seen yet: ${listed(counts(j.hidden))}. Not seen is not untrue.`, [
                  'Your words',
                ]),
              ]
            : []),
          ...(j.desiredVisible.length > 0
            ? [text(`Already landing: ${listed(counts(j.desiredVisible))}.`, ['Your want words and theirs'])]
            : []),
        ],
      });
    } else {
      sections.push({
        key: 'others',
        title: 'How others see you',
        blocks: [
          note(
            r.reason === 'no-round'
              ? `Invite people who know your work. Their view shows once you close the round with at least ${String(r.needed)} answers.`
              : r.reason === 'open'
                ? `${String(r.answered)} answered so far. Their view shows once you close the round, with at least ${String(r.needed)} answers, so it is read once and never changes answer by answer.`
                : `The round closed with ${String(r.answered)} answers: at least ${String(r.needed)} are needed to show anything, so that no one answer can be picked out.`,
          ),
        ],
      });
    }
  }
  sections.push({
    key: 'about',
    title: 'About this view',
    blocks: [
      note(
        'A self-reflection tool, not a validated psychometric instrument. Others often see us differently from how we do.',
      ),
    ],
  });
  if (!advanced)
    sections.push(
      nextSection(
        'The words you predict others will pick, your brand’s three bars, and how others see you once your raters’ round is closed.',
      ),
    );
  return sections;
}

/** The answers a take was scored on, said in one line. */
function leadOf(test: InstrumentV2, level: Level, completedAt: string | null): string {
  const levelName = level === 'advanced' ? 'advanced' : 'basic';
  const date = completedAt ? ` finished on ${completedAt.slice(0, 10)}` : '';
  return `Your ${levelName} level of ${test.title}${date}. ${REPORT_NOTE}`;
}

/**
 * The report of a scored take: its sections in order, every sentence tied to the scores it names or to the person's
 * own shared words, the population comparison on normed scales, and the echoes from the test's report key.
 */
export function buildReportV2(test: InstrumentV2, result: TestResultV2): ReportV2 {
  const level = result.level;
  const o = result.outcome;
  const sections =
    o.test === 'personality'
      ? personalityReport(test, o, level)
      : o.test === 'values-why'
        ? valuesReport(test, o, level)
        : o.test === 'strengths-career'
          ? strengthsReport(test, o, level)
          : o.test === 'archetype-shadow'
            ? archetypeReport(test, o, level)
            : perceptionReport(test, o, level);
  return {
    test: result.test,
    level,
    title: `${test.title}: your ${level} results`,
    lead: leadOf(test, level, result.completedAt),
    sections,
  };
}
