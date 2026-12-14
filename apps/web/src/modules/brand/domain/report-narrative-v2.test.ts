import { describe, expect, it } from 'vitest';
import { scoreTestV2 } from '../application/score-v2';
import { type Level, TEST_KEYS, type TestKey } from './instrument-v2';
import {
  FACT_LIMITS,
  NARRATIVE_CONTRACT,
  NARRATIVE_LIMITS,
  NARRATIVE_NOTE,
  NARRATIVE_SECTION,
  NARRATIVE_TITLE,
  type ReportFacts,
  type ReportNarrative,
  applyNarrative,
  checkNarrative,
  checkNarrativeInput,
  factsDigestText,
  factsFromInput,
  narrativeIfCurrent,
  narrativeInput,
  reportFacts,
  wordingProblem,
} from './report-narrative-v2';
import { type ReportV2, buildReportV2 } from './report-v2';
import { sampleResultInputV2 } from './sample-results-v2';

/** A small report of every kind of block: text, items, scores, echoes, words, notes, a closed section, others'. */
const REPORT: ReportV2 = {
  test: 'personality',
  level: 'basic',
  title: 'Fixture personality test: your basic results',
  lead: 'Your basic level.',
  sections: [
    {
      key: 'domains',
      title: 'Your 2 domains',
      blocks: [
        {
          kind: 'scores',
          caption: 'Each domain.',
          population: 'compared with 1,000 people internationally who took this test',
          rows: [
            {
              key: 'sky',
              name: 'Fixture Sky',
              position: 50,
              shown: '3.0 of 5',
              band: 'middle',
              percentile: 40,
              place: '2nd of your 2 domains',
            },
            { key: 'sea', name: 'Fixture Sea', position: 75, shown: '4.0 of 5', band: 'higher' },
          ],
        },
        {
          kind: 'items',
          items: [
            {
              title: 'Fixture Sea, higher',
              text: 'A line for the sea.',
              basedOn: ['Fixture Sea: 4.0 of 5', '82nd percentile'],
            },
          ],
        },
        { kind: 'note', text: 'A fixed note, never a fact.' },
      ],
    },
    {
      key: 'lens',
      title: 'Your type lens',
      blocks: [{ kind: 'text', text: 'Your lens code is ENTJ · steady.', basedOn: ['Fixture Sky: 3.0'] }],
    },
    {
      key: 'shadow',
      title: 'Your shadow sides',
      collapsed: true,
      blocks: [{ kind: 'text', text: 'A closed reading.', basedOn: ['Your code ENTJ'] }],
    },
    {
      key: 'echoes',
      title: 'Echoes',
      blocks: [
        {
          kind: 'echoes',
          lead: 'Your code echoes the spirit of:',
          echoes: [{ name: 'Synthetic figure', reason: 'a synthetic reason.' }],
          note: 'Playful echoes.',
        },
      ],
    },
    {
      key: 'words',
      title: 'In your words',
      blocks: [{ kind: 'words', items: [{ prompt: 'What you want to be known for', text: 'Helping small teams.' }] }],
    },
    {
      key: 'others',
      title: 'How others see you',
      blocks: [{ kind: 'text', text: 'Three raters picked steady.', basedOn: ['Your raters'] }],
    },
    { key: 'about', title: 'About', blocks: [{ kind: 'note', text: 'Only a note.' }] },
  ],
};

const FACTS = reportFacts(REPORT);

/** A narrative that holds to {@link FACTS}, with `change` made to it. */
function narrative(change: (n: ReportNarrative) => ReportNarrative = (n) => n): ReportNarrative {
  return change({
    summary: [
      { text: 'Fixture Sea leads your report at 4.0 of 5, ahead of Fixture Sky.', facts: ['f2', 'f1'] },
      { text: 'You want to help small teams, and your words say so.', facts: ['f6'] },
    ],
    sections: [
      { key: 'domains', sentences: [{ text: 'Fixture Sky sits 2nd of your 2 domains.', facts: ['f1'] }] },
      { key: 'echoes', sentences: [{ text: 'Your code echoes the spirit of the Synthetic figure.', facts: ['f5'] }] },
    ],
  });
}

/** The sample's report of `key` at `level`. */
function sample(key: TestKey, level: Level): ReportV2 {
  const input = sampleResultInputV2(key, level);
  return buildReportV2(input.instrument, scoreTestV2(input));
}

describe('a report’s facts (#636)', () => {
  it('number every fact of the open sections in order, each with what it says, rests on and names', () => {
    expect(FACTS.test).toBe('personality');
    expect(FACTS.level).toBe('basic');
    expect(FACTS.sections.map((s) => s.key)).toEqual(['domains', 'lens', 'echoes', 'words']);
    expect(FACTS.sections.flatMap((s) => s.facts.map((f) => f.id))).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    const [sky, sea, item] = FACTS.sections[0]?.facts ?? [];
    expect(sky).toEqual({
      id: 'f1',
      kind: 'score',
      says: 'Fixture Sky: 3.0 of 5, middle; 2nd of your 2 domains',
      basedOn: ['Fixture Sky: 3.0 of 5'],
      names: ['Fixture Sky'],
    });
    expect(sea?.says).toBe('Fixture Sea: 4.0 of 5, higher');
    expect(item).toMatchObject({
      kind: 'item',
      says: 'Fixture Sea, higher: A line for the sea.',
      basedOn: ['Fixture Sea: 4.0 of 5'],
      names: ['Fixture Sea'],
    });
    expect(FACTS.sections[2]?.facts[0]).toMatchObject({ kind: 'echo', names: ['Synthetic figure'] });
    expect(FACTS.sections[3]?.facts[0]).toMatchObject({
      kind: 'words',
      says: 'Helping small teams.',
      basedOn: ['Your own words: What you want to be known for'],
    });
  });

  it('never give a percentile, which changes with the comparison group', () => {
    expect(JSON.stringify(narrativeInput(FACTS))).not.toMatch(/40|82|percentile|1,000/);
  });

  it('leave out the closed sections, others’ view, the notes and a section with only notes', () => {
    const text = JSON.stringify(narrativeInput(FACTS));
    expect(text).not.toContain('A closed reading');
    expect(text).not.toContain('Three raters');
    expect(text).not.toContain('A fixed note');
    expect(FACTS.sections.some((s) => s.key === 'about')).toBe(false);
  });

  it('name a text with nothing behind it by its section, and an item by its title without its band or place', () => {
    const facts = reportFacts({
      ...REPORT,
      sections: [
        { key: 'a', title: 'Your values', blocks: [{ kind: 'text', text: 'Plain.', basedOn: [] }] },
        {
          key: 'b',
          title: 'Cards',
          blocks: [{ kind: 'items', items: [{ title: '1st: Sample care', text: 'Care.', basedOn: [] }] }],
        },
      ],
    });
    expect(facts.sections[0]?.facts[0]?.names).toEqual(['Your values']);
    expect(facts.sections[1]?.facts[0]?.names).toEqual(['Sample care']);
  });

  it('stay within their limits: at most 60 facts a section and 360 in all, a long one cut', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({
      key: `r${String(i)}`,
      name: `Scale ${String(i)}`,
      position: 50,
      shown: '3.0 of 5',
    }));
    const many = reportFacts({
      ...REPORT,
      sections: Array.from({ length: 8 }, (_, i) => ({
        key: `s${String(i)}`,
        title: `Part ${String(i)}`,
        blocks: [{ kind: 'scores' as const, caption: '', population: null, rows }],
      })),
    });
    expect(many.sections[0]?.facts).toHaveLength(FACT_LIMITS.perSection);
    expect(many.sections.reduce((n, s) => n + s.facts.length, 0)).toBe(FACT_LIMITS.total);
    const long = reportFacts({
      ...REPORT,
      sections: [{ key: 'a', title: 'A', blocks: [{ kind: 'text', text: 'x'.repeat(900), basedOn: [] }] }],
    });
    expect(Array.from(long.sections[0]?.facts[0]?.says ?? '')).toHaveLength(FACT_LIMITS.says + 1);
  });

  it('are the same for the same report, and their digest text changes with any fact or the contract', () => {
    expect(factsDigestText(reportFacts(REPORT))).toBe(factsDigestText(FACTS));
    expect(factsDigestText(FACTS)).toContain(`"contract":${String(NARRATIVE_CONTRACT)}`);
    const changed = reportFacts({
      ...REPORT,
      sections: REPORT.sections.map((s) => (s.key === 'lens' ? { ...s, title: 'Another lens' } : s)),
    });
    expect(factsDigestText(changed)).not.toBe(factsDigestText(FACTS));
  });

  it('read back from the AI’s input as they were, and nothing else reads as facts', () => {
    expect(factsFromInput(narrativeInput(FACTS))).toEqual(FACTS);
    expect(factsFromInput(null)).toBeNull();
    expect(factsFromInput({ ...narrativeInput(FACTS), test: 'big-five' })).toBeNull();
    expect(factsFromInput({ ...narrativeInput(FACTS), extra: 1 })).toBeNull();
  });
});

describe('the grounding checks (#636)', () => {
  it('keep a narrative whose every sentence holds to its facts', () => {
    expect(checkNarrative(narrative(), FACTS)).toEqual({ ok: true, value: narrative() });
  });

  it('refuse a fact id the report hasn’t, or another section’s fact in a section', () => {
    const unknown = checkNarrative(
      narrative((n) => ({ ...n, summary: [{ text: 'Fixture Sea is high.', facts: ['f99'] }] })),
      FACTS,
    );
    expect(unknown).toEqual({ ok: false, problems: ['summary.0.facts: no fact "f99"'] });
    const other = checkNarrative(
      narrative((n) => ({
        ...n,
        sections: [{ key: 'domains', sentences: [{ text: 'The Synthetic figure fits.', facts: ['f5'] }] }],
      })),
      FACTS,
    );
    expect(other).toEqual({ ok: false, problems: ['sections.0.sentences.0.facts: "f5" is a fact of another section'] });
  });

  it('refuse a sentence that names nothing of its facts: a generic line with a real id', () => {
    const checked = checkNarrative(
      narrative((n) => ({ ...n, summary: [{ text: 'You bring a calm focus to what you do.', facts: ['f1'] }] })),
      FACTS,
    );
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.problems[0]).toMatch(/^summary\.0\.text: names nothing of the facts/);
  });

  it('refuse a number its facts don’t hold, such as a percentile', () => {
    const checked = checkNarrative(
      narrative((n) => ({ ...n, summary: [{ text: 'Fixture Sky is at the 40th percentile.', facts: ['f1'] }] })),
      FACTS,
    );
    expect(checked).toEqual({ ok: false, problems: ["summary.0.text: a number that isn't in the facts it cites"] });
  });

  it.each([
    ['clinical', 'Fixture Sky suggests a mild anxiety disorder.'],
    ['clinical', 'Fixture Sea is no diagnosis but a symptom of focus.'],
    ['hiring', 'Fixture Sea makes you a strong candidate for employers.'],
    ['violence', 'Fixture Sea helps you crush your rivals and conquer markets.'],
    ['generic', 'Fixture Sea shows untapped potential, like most people.'],
  ])('refuse %s wording', (problem, text) => {
    const checked = checkNarrative(
      narrative((n) => ({ ...n, summary: [{ text, facts: ['f2'] }] })),
      FACTS,
    );
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.problems[0]).toMatch(/^summary\.0\.text: /);
    expect(wordingProblem(text)).toBe(problem);
  });

  it('let plain brand words through: patient teaching, a warm award, a war-free toward', () => {
    expect(wordingProblem('Your patient teaching and a warm award point toward one promise.')).toBeNull();
  });

  it('refuse a section the AI wasn’t given, one twice, and a closed one', () => {
    const checked = checkNarrative(
      narrative((n) => ({
        ...n,
        sections: [
          { key: 'domains', sentences: [{ text: 'Fixture Sky first.', facts: ['f1'] }] },
          { key: 'domains', sentences: [{ text: 'Fixture Sky again.', facts: ['f1'] }] },
          { key: 'shadow', sentences: [{ text: 'Fixture Sky in shadow.', facts: ['f1'] }] },
        ],
      })),
      FACTS,
    );
    expect(checked).toEqual({
      ok: false,
      problems: ['sections.1.key: "domains" twice', 'sections.2.key: no section "shadow" was given'],
    });
  });

  it('refuse the wrong shape, markup, an empty or too long sentence, no facts, and too many sentences', () => {
    const bad = [
      null,
      [],
      { summary: [] },
      { summary: [{ text: 'Fixture Sky.', facts: ['f1'] }], sections: [], extra: true },
      { summary: [{ text: 'Fixture <b>Sky</b>.', facts: ['f1'] }], sections: [] },
      { summary: [{ text: ' ', facts: ['f1'] }], sections: [] },
      { summary: [{ text: `Fixture Sky ${'a'.repeat(NARRATIVE_LIMITS.sentenceChars)}`, facts: ['f1'] }], sections: [] },
      { summary: [{ text: 'Fixture Sky.', facts: [] }], sections: [] },
      { summary: [{ text: 'Fixture Sky.', facts: ['1'] }], sections: [] },
      { summary: Array.from({ length: 7 }, () => ({ text: 'Fixture Sky.', facts: ['f1'] })), sections: [] },
    ];
    for (const value of bad) expect(checkNarrative(value, FACTS).ok).toBe(false);
  });

  it('refuse a whole longer than its limit, and name paths, never the answer’s words', () => {
    const sentence = { text: `Fixture Sky ${'and Fixture Sea '.repeat(18)}`.trim(), facts: ['f1', 'f2'] };
    const long = {
      summary: Array.from({ length: 6 }, () => sentence),
      sections: Array.from({ length: 4 }, (_, i) => ({
        key: FACTS.sections[i]?.key ?? 'domains',
        sentences: Array.from({ length: 5 }, () => ({ ...sentence, facts: [FACTS.sections[i]?.facts[0]?.id ?? 'f1'] })),
      })),
    };
    const checked = checkNarrative(long, FACTS);
    expect(checked.ok).toBe(false);
    if (!checked.ok) for (const problem of checked.problems) expect(problem).not.toContain('and Fixture Sea');
  });

  it('read the facts from the AI’s input, and fail every answer when there are none', () => {
    expect(checkNarrativeInput(narrative(), narrativeInput(FACTS)).ok).toBe(true);
    expect(checkNarrativeInput(narrative(), { not: 'facts' })).toEqual({
      ok: false,
      problems: ['the report’s facts could not be read'],
    });
  });
});

describe('stored words (#636)', () => {
  const digest = 'a'.repeat(64);

  it('show only when written from the same facts and still passing every check', () => {
    expect(narrativeIfCurrent({ factsDigest: digest, content: narrative() }, FACTS, digest)).toEqual(narrative());
    expect(narrativeIfCurrent({ factsDigest: 'b'.repeat(64), content: narrative() }, FACTS, digest)).toBeNull();
    expect(narrativeIfCurrent(null, FACTS, digest)).toBeNull();
    const tampered = narrative((n) => ({ ...n, summary: [{ text: 'You have a disorder.', facts: ['f1'] }] }));
    expect(narrativeIfCurrent({ factsDigest: digest, content: tampered }, FACTS, digest)).toBeNull();
  });
});

describe('the report with its words (#636)', () => {
  const shown = applyNarrative(REPORT, FACTS, narrative());

  it('puts the summary first, as its own section with its note', () => {
    expect(shown.sections[0]).toEqual({
      key: NARRATIVE_SECTION,
      title: NARRATIVE_TITLE,
      blocks: [
        {
          kind: 'narrative',
          sentences: [
            {
              text: 'Fixture Sea leads your report at 4.0 of 5, ahead of Fixture Sky.',
              basedOn: ['Fixture Sea: 4.0 of 5', 'Fixture Sky: 3.0 of 5'],
            },
            {
              text: 'You want to help small teams, and your words say so.',
              basedOn: ['Your own words: What you want to be known for'],
            },
          ],
        },
        { kind: 'note', text: NARRATIVE_NOTE },
      ],
    });
  });

  it('puts a section’s sentences above the blocks they rest on, which all stay', () => {
    const domains = shown.sections.find((s) => s.key === 'domains');
    expect(domains?.blocks[0]).toEqual({
      kind: 'narrative',
      sentences: [{ text: 'Fixture Sky sits 2nd of your 2 domains.', basedOn: ['Fixture Sky: 3.0 of 5'] }],
    });
    expect(domains?.blocks.slice(1)).toEqual(REPORT.sections[0]?.blocks);
    expect(shown.sections.slice(1).filter((s) => s.key !== 'domains' && s.key !== 'echoes')).toEqual(
      REPORT.sections.filter((s) => s.key !== 'domains' && s.key !== 'echoes'),
    );
  });

  it('never puts words in a closed section, and leaves out a sentence naming an unknown fact', () => {
    const odd = applyNarrative(REPORT, FACTS, {
      summary: [{ text: 'Fixture Sky.', facts: ['f404'] }],
      sections: [{ key: 'shadow', sentences: [{ text: 'Fixture Sky.', facts: ['f1'] }] }],
    });
    expect(odd).toEqual(REPORT);
  });
});

describe('the eval set: every sample report at both levels (#636)', () => {
  const reports = TEST_KEYS.flatMap((key) => (['basic', 'advanced'] as const).map((level) => sample(key, level)));

  /** A narrative citing each section's first fact by its first name, as a careful writer would. */
  const grounded = (facts: ReportFacts): ReportNarrative => ({
    summary: facts.sections.slice(0, 2).map((s) => ({
      text: `${s.facts[0]?.names[0] ?? ''} stands out in your report.`,
      facts: [s.facts[0]?.id ?? ''],
    })),
    sections: facts.sections.map((s) => ({
      key: s.key,
      sentences: [{ text: `${s.facts[0]?.names[0] ?? ''} is part of this.`, facts: [s.facts[0]?.id ?? ''] }],
    })),
  });

  it.each(reports.map((r) => [`${r.test} ${r.level}`, r] as const))('%s: has facts, one id each', (_, r) => {
    const facts = reportFacts(r);
    expect(facts.sections.length).toBeGreaterThan(0);
    const ids = facts.sections.flatMap((s) => s.facts.map((f) => f.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const fact of facts.sections.flatMap((s) => s.facts)) expect(fact.names.length).toBeGreaterThan(0);
  });

  it.each(reports.map((r) => [`${r.test} ${r.level}`, r] as const))('%s: a grounded narrative passes', (_, r) => {
    const facts = reportFacts(r);
    expect(checkNarrative(grounded(facts), facts)).toMatchObject({ ok: true });
  });

  it.each(reports.map((r) => [`${r.test} ${r.level}`, r] as const))(
    '%s: an ungrounded one fails, sentence by sentence',
    (_, r) => {
      const facts = reportFacts(r);
      const first = facts.sections[0]?.facts[0]?.id ?? 'f1';
      const bad: [string, ReportNarrative][] = [
        ['no such fact', { summary: [{ text: 'Your report says much.', facts: ['f999'] }], sections: [] }],
        ['nothing named', { summary: [{ text: 'You are kind and you are strong.', facts: [first] }], sections: [] }],
        [
          'made-up number',
          {
            ...grounded(facts),
            summary: [{ text: `${facts.sections[0]?.facts[0]?.names[0] ?? ''} at 97.`, facts: [first] }],
          },
        ],
        [
          'clinical',
          {
            ...grounded(facts),
            summary: [{ text: `${facts.sections[0]?.facts[0]?.names[0] ?? ''} hints at depression.`, facts: [first] }],
          },
        ],
      ];
      for (const [, narrative] of bad) expect(checkNarrative(narrative, facts).ok).toBe(false);
    },
  );

  it('never gives the AI a closed section or others’ view of any sample report', () => {
    for (const r of reports) {
      const keys = reportFacts(r).sections.map((s) => s.key);
      for (const s of r.sections.filter((x) => x.collapsed || x.key === 'others')) expect(keys).not.toContain(s.key);
    }
  });
});
