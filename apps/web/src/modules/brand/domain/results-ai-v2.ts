// What the brand AI is told of the five tests (#621): the readings each finished test gives, by name, for the brand
// book's sections and the coach, where the four tests' scores are read (`ai-input.ts`). Built field by field from the
// scored result, so nothing else of a take reaches the AI: never an item's answer, never a written answer the person
// kept private, never the raters' view (the person reads it first, on their own page), and no number the person
// doesn't see as a number on their results page (fit scores stay on the server, ADR-0052). Pure.
import type { InstrumentV2, Level, TestKey } from './instrument-v2';
import { PRESSURE_WORDS } from './report-v2';
import type { ResultInputV2, TestResultV2 } from './results-v2';

/** One test's readings, as the brand AI's prompts read them. */
export type TestReadingsV2 = Readonly<Record<string, unknown>> & { readonly level: Level };

/** The five tests' readings, by test: only the tests with a finished level. */
export type TestsV2Input = Readonly<Partial<Record<TestKey, TestReadingsV2>>>;

/** A dimension's or a domain's name in the test. */
function named(test: InstrumentV2, key: string): string {
  return test.dimensions.find((d) => d.key === key)?.name ?? test.domains?.find((d) => d.key === key)?.name ?? key;
}

/** A word's text in the test, by its option key. */
function wordOf(test: InstrumentV2, key: string): string {
  for (const p of test.parts) {
    if (p.kind !== 'choice') continue;
    const found = [...(p.options ?? []), ...p.items.flatMap((i) => i.options ?? [])].find((o) => o.key === key);
    if (found) return found.text;
  }
  return key;
}

/** Rounded to one decimal. */
const one = (x: number) => Math.round(x * 10) / 10;

/** One finished test's readings. */
export function readingsOf(input: ResultInputV2, result: TestResultV2): TestReadingsV2 {
  const test = input.instrument;
  const n = (key: string) => named(test, key);
  const o = result.outcome;
  switch (o.test) {
    case 'personality': {
      const r = o.result;
      return {
        level: result.level,
        domains: Object.fromEntries(
          r.domains.flatMap((d) =>
            d.score === null
              ? []
              : [
                  [
                    n(d.key),
                    {
                      score: one(d.score),
                      band: d.band,
                      ...(d.percentile !== null ? { percentile: Math.round(d.percentile) } : {}),
                    },
                  ],
                ],
          ),
        ),
        top_strengths: r.topStrengths.map((f) => n(f.facet)),
        ...(r.lens ? { lens_code: r.lens.code } : {}),
        ...(r.lens?.suffix ? { under_pressure: PRESSURE_WORDS[r.lens.suffix] } : {}),
        ...(r.blindSpots ? { less_used: r.blindSpots.facets.map((f) => n(f.facet)) } : {}),
      };
    }
    case 'values-why': {
      const v = o.values;
      return {
        level: result.level,
        ...(v.status === 'scored'
          ? {
              top_values: v.topValues.map(n),
              least_values: v.bottomValues.map(n),
              tensions: v.tensions.map((t) => [n(t.a), n(t.b)]),
            }
          : {}),
        ...(o.meaning?.reading ? { meaning: o.meaning.reading } : {}),
        ...(o.words.length > 0 ? { in_their_words: o.words.map((w) => ({ prompt: w.prompt, text: w.text })) } : {}),
      };
    }
    case 'strengths-career': {
      const s = o.strengths;
      return {
        level: result.level,
        ...(s.status === 'scored' ? { top_strengths: s.top.map(n), lesser_strengths: s.lesser.map(n) } : {}),
        ...(o.interests?.status === 'scored' ? { interest_code: o.interests.code } : {}),
        ...(o.careers ? { career_directions: o.careers.matches.map((m) => o.careerTitles[m.career] ?? m.career) } : {}),
      };
    }
    case 'archetype-shadow': {
      const a = o.archetypes;
      if (a.status !== 'scored') return { level: result.level };
      const drive = (k: string | null) =>
        k === null ? null : (test.report?.drives?.find((d) => d.key === k)?.name ?? k);
      return {
        level: result.level,
        primary: n(a.lead.primary),
        ...(a.lead.second ? { secondary: n(a.lead.second) } : {}),
        ...(a.topDrive ? { top_drive: drive(a.topDrive) } : {}),
      };
    }
    case 'brand-perception':
      return {
        level: result.level,
        keep: o.self.keep.map((k) => wordOf(test, k)),
        grow_into: o.self.growInto.map((k) => wordOf(test, k)),
        let_go: o.self.letGo.map((k) => wordOf(test, k)),
        ...(o.words.length > 0 ? { in_their_words: o.words.map((w) => ({ prompt: w.prompt, text: w.text })) } : {}),
      };
  }
}

/** The readings of every finished test, by test; `undefined` when none is finished, so the input leaves it out. */
export function testsV2Input(
  finished: readonly { readonly input: ResultInputV2; readonly result: TestResultV2 }[],
): TestsV2Input | undefined {
  if (finished.length === 0) return undefined;
  return Object.fromEntries(finished.map(({ input, result }) => [result.test, readingsOf(input, result)]));
}
