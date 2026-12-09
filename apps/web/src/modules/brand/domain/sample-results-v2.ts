// A synthetic sample of the five tests' results pages (#621): one made-up test of each kind, with made-up answers,
// made-up norms and a made-up report key, so the reports can be reviewed on a preview deployment that has no seeded
// tests (`BRAND_TESTS_V2=sample`, /brand/tests/v2/sample/results). Nothing here is Xomoni's private content
// (ADR-0051): every name, line and echo is a placeholder written for the review, and its links point at example.org.
// Each test is checked against the contract like any other. Pure.
import type { AnswersV2 } from './answers-v2';
import { type InstrumentV2, type Level, type TestKey, parseInstrumentV2 } from './instrument-v2';
import type { ResultInputV2 } from './results-v2';

const FIVE = { min: 1, max: 5, labels: ['Very inaccurate', 'Inaccurate', 'Neither', 'Accurate', 'Very accurate'] };
const SAMPLE_SOURCES = {
  references: [
    { cite: 'Sample reference: a published study behind this test (placeholder).', url: 'https://example.org/study' },
    { cite: 'Sample reference with no link (placeholder).', url: '' },
  ],
};

/** Items for each of `dimensions`: one basic and one advanced, alternate ones reverse-keyed. */
function items(prefix: string, dimensions: readonly string[]) {
  return dimensions.flatMap((d, i) => [
    {
      key: `${prefix}${String(i * 2 + 1).padStart(2, '0')}`,
      level: 'basic',
      text: `Sample statement about ${d}.`,
      dimension: d,
    },
    {
      key: `${prefix}${String(i * 2 + 2).padStart(2, '0')}`,
      level: 'advanced',
      text: `Another sample statement about ${d}.`,
      dimension: d,
      reverse: i % 2 === 1,
    },
  ]);
}

/** A percentile table from a raw mean on 1–5, made up for the sample. */
const TABLE = [
  { mean: 1, percentile: 1 },
  { mean: 2, percentile: 12 },
  { mean: 3, percentile: 45 },
  { mean: 4, percentile: 82 },
  { mean: 5, percentile: 99 },
];

const DOMAINS = ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'steadiness'] as const;
const FACETS = DOMAINS.flatMap((d) => [`${d}-one`, `${d}-two`]);

const PERSONALITY = {
  schema: 2,
  key: 'personality',
  version: 1,
  title: 'Sample: your personality',
  intro: 'A sample with made-up statements, norms and words, for reviewing the results page.',
  ...SAMPLE_SOURCES,
  attribution: {
    text: 'Sample credit: population comparison from a made-up norm sample, licensed CC BY 4.0 (placeholder).',
    urls: ['https://example.org/norm-sample'],
  },
  domains: DOMAINS.map((d) => ({
    key: d,
    name: `Sample ${d}`,
    description: `What the sample's ${d} domain describes.`,
  })),
  dimensions: FACETS.map((f) => ({
    key: f,
    name: `Sample ${f.replace('-', ' ')}`,
    description: `What the sample's ${f.replace('-', ' ')} facet describes.`,
    domain: f.replace(/-(one|two)$/, ''),
  })),
  norms: {
    sample: {
      name: 'Sample norms',
      size: 25_400,
      source: 'Made up for the sample.',
      licence: 'CC BY 4.0 (placeholder)',
    },
    groups: [
      { key: 'women-25-34', label: 'women aged 25 to 34' },
      { key: 'men-25-34', label: 'men aged 25 to 34' },
    ],
    scales: [...DOMAINS, ...FACETS].map((scale) => ({
      scale,
      tables: [
        { points: TABLE },
        {
          group: 'women-25-34',
          points: TABLE.map((p) => ({ mean: p.mean, percentile: Math.min(100, p.percentile + 3) })),
        },
        { group: 'men-25-34', points: TABLE.map((p) => ({ mean: p.mean, percentile: Math.max(0, p.percentile - 3) })) },
      ],
    })),
  },
  report: {
    stability: 'steadiness',
    lens: {
      sources: {
        EI: { domain: 'extraversion' },
        NS: { domain: 'openness' },
        FT: {
          facets: [
            { facet: 'agreeableness-one', weight: 2 },
            { facet: 'agreeableness-two', weight: 1 },
          ],
        },
        JP: { domain: 'conscientiousness' },
        AT: { domain: 'steadiness' },
      },
      anchors: {
        Se: [{ facet: 'extraversion-two' }],
        Si: [{ facet: 'conscientiousness-two' }],
        Ne: [{ facet: 'openness-one' }],
        Ni: [{ facet: 'openness-two' }],
        Te: [{ facet: 'conscientiousness-one' }],
        Ti: [{ facet: 'agreeableness-two', reverse: true }],
        Fe: [{ facet: 'agreeableness-one' }],
        Fi: [{ facet: 'openness-two' }],
      },
    },
    aspects: DOMAINS.map((d) => ({
      key: `${d}-aspect`,
      name: `Sample ${d} aspect`,
      domain: d,
      facets: [`${d}-one`, `${d}-two`],
    })),
    lines: [
      { key: 'domain:openness:higher', text: 'Sample line: what a higher openness score says for your brand.' },
      { key: 'function:Ne', text: 'Sample line: what this function brings to your work and your voice.' },
    ],
    echoes: ['ENTJ', 'ENFJ', 'ENTP', 'ENFP'].flatMap((code) => [
      {
        match: `code:${code}`,
        kind: 'figure',
        name: 'Sample myth figure',
        reason: 'a placeholder reason tied to the code.',
      },
      {
        match: `code:${code}`,
        kind: 'figure',
        name: 'Sample historical figure',
        reason: 'another placeholder reason.',
      },
      {
        match: `code:${code}`,
        kind: 'character',
        name: 'Sample film character',
        from: 'A sample film',
        reason: 'a placeholder reason, by name only.',
      },
    ]),
  },
  parts: [
    {
      key: 'traits',
      kind: 'likert',
      level: 'basic',
      title: 'How accurately does each describe you?',
      scale: FIVE,
      items: items('p', FACETS),
    },
  ],
};

const VALUES = ['care', 'drive', 'freedom', 'tradition'] as const;
const VALUES_TEST = {
  schema: 2,
  key: 'values-why',
  version: 1,
  title: 'Sample: your values and your why',
  intro: 'A sample with made-up values and words, for reviewing the results page.',
  ...SAMPLE_SOURCES,
  domains: [
    { key: 'others', name: 'Sample: for others', description: 'Sample group of values.' },
    { key: 'self', name: 'Sample: for yourself', description: 'Sample group of values.' },
  ],
  dimensions: [
    ...VALUES.map((v, i) => ({
      key: v,
      name: `Sample ${v}`,
      description: `What the sample value ${v} means.`,
      domain: i % 2 === 0 ? 'others' : 'self',
    })),
    { key: 'found', name: 'Sample meaning found', description: 'Sample.' },
    { key: 'sought', name: 'Sample meaning sought', description: 'Sample.' },
  ],
  report: {
    tensions: [{ a: 'care', b: 'drive', strength: 'strong' }],
    meaning: { presence: 'found', search: 'sought' },
    links: [{ from: 'life-work', to: ['drive'] }],
    echoes: [
      { match: 'value:care', kind: 'figure', name: 'Sample figure of care', reason: 'a placeholder reason.' },
      { match: 'value:freedom', kind: 'figure', name: 'Sample figure of freedom', reason: 'a placeholder reason.' },
    ],
  },
  parts: [
    {
      key: 'values',
      kind: 'likert',
      level: 'basic',
      score: 'centred',
      scale: {
        min: 1,
        max: 6,
        anchors: [
          { point: 1, label: 'Not like me' },
          { point: 6, label: 'Very much like me' },
        ],
      },
      items: items('v', VALUES),
    },
    {
      key: 'value-cards',
      kind: 'cards',
      level: 'basic',
      piles: [
        { key: 'very', label: 'Very important', points: 3 },
        { key: 'some', label: 'Important', points: 2 },
        { key: 'less', label: 'Less important', points: 1 },
      ],
      cards: VALUES.map((v) => ({ key: `c-${v}`, name: `Sample card: ${v}`, dimension: v })),
      rank: { from: ['very', 'some'], basic: 2, advanced: 3 },
    },
    {
      key: 'why',
      kind: 'written',
      level: 'basic',
      items: [
        { key: 'why-shared', text: 'Sample: what you want to be known for.', private: false },
        { key: 'why-private', text: 'Sample: a private reflection.' },
      ],
    },
    {
      key: 'meaning',
      kind: 'likert',
      level: 'advanced',
      scale: {
        min: 1,
        max: 6,
        anchors: [
          { point: 1, label: 'Not at all' },
          { point: 6, label: 'Completely' },
        ],
      },
      items: [
        { key: 'm01', text: 'Sample: my life has a clear purpose.', dimension: 'found' },
        { key: 'm02', text: 'Sample: I am looking for a purpose.', dimension: 'sought' },
      ],
    },
    {
      key: 'lifestyle',
      kind: 'sliders',
      level: 'advanced',
      scale: {
        min: -3,
        max: 3,
        anchors: [
          { point: -3, label: 'Left' },
          { point: 3, label: 'Right' },
        ],
      },
      importance: { max: 3, label: 'This one matters a lot to me' },
      items: [
        {
          key: 'l-pace',
          left: { label: 'Sample: steady pace', dimension: 'tradition' },
          right: { label: 'Sample: fast pace', dimension: 'drive' },
        },
        {
          key: 'l-place',
          left: { label: 'Sample: one place', dimension: 'tradition' },
          right: { label: 'Sample: many places', dimension: 'freedom' },
        },
      ],
    },
    {
      key: 'unlived',
      kind: 'gated',
      level: 'advanced',
      title: 'Sample: the life you would love',
      gate: { text: 'Sample: this part is optional.', confirm: [{ key: 'ok', text: 'Sample: I am ready.' }] },
      minAge: 18,
      mood: {
        scale: { min: 1, max: 5, labels: ['Heavy', 'Low', 'Okay', 'Good', 'Bright'] },
        before: { key: 'mood-before', text: 'Sample: how are you now?' },
        after: { key: 'mood-after', text: 'Sample: and now?' },
        lowAt: 2,
      },
      parts: [
        {
          key: 'life',
          kind: 'likert',
          score: 'none',
          scale: {
            min: 0,
            max: 10,
            anchors: [
              { point: 0, label: 'None' },
              { point: 10, label: 'Full' },
            ],
          },
          columns: [
            { key: 'now', label: 'Now' },
            { key: 'love', label: 'Would love' },
          ],
          items: [
            { key: 'life-work', text: 'Sample: work', label: 'Sample work' },
            { key: 'life-play', text: 'Sample: play', label: 'Sample play' },
          ],
        },
      ],
    },
  ],
};

const STRENGTHS = ['craft', 'focus', 'wit', 'care-strength'] as const;
const INTERESTS = ['hands-on', 'curious', 'creative', 'helping', 'leading', 'ordering'] as const;
const STRENGTHS_TEST = {
  schema: 2,
  key: 'strengths-career',
  version: 1,
  title: 'Sample: your strengths and careers',
  intro: 'A sample with made-up strengths, interests and careers, for reviewing the results page.',
  ...SAMPLE_SOURCES,
  domains: [
    { key: 'making', name: 'Sample: making', description: 'Sample family.' },
    { key: 'people', name: 'Sample: people', description: 'Sample family.' },
  ],
  dimensions: [
    ...STRENGTHS.map((k, i) => ({
      key: k,
      name: `Sample ${k.replace('-strength', '')}`,
      description: `What the sample strength ${k} is.`,
      domain: i < 2 ? 'making' : 'people',
    })),
    ...INTERESTS.map((k) => ({ key: k, name: `Sample ${k}`, description: `What the sample interest ${k} is.` })),
  ],
  report: {
    interests: INTERESTS.map((dimension, i) => ({
      dimension,
      letter: (['R', 'I', 'A', 'S', 'E', 'C'] as const)[i] ?? 'R',
    })),
    careers: [
      {
        key: 'maker',
        title: 'Sample career: maker',
        code: 'RIA',
        strengths: ['craft', 'focus'],
        values: [],
        stage: 'entry',
        cluster: 'making',
      },
      {
        key: 'researcher',
        title: 'Sample career: researcher',
        code: 'IAR',
        strengths: ['focus', 'wit'],
        values: [],
        stage: 'mid',
        cluster: 'science',
      },
      {
        key: 'designer',
        title: 'Sample career: designer',
        code: 'AIR',
        strengths: ['craft', 'wit'],
        values: [],
        stage: 'entry',
        cluster: 'design',
      },
      {
        key: 'teacher',
        title: 'Sample career: teacher',
        code: 'SAE',
        strengths: ['care-strength'],
        values: [],
        stage: 'entry',
        cluster: 'people',
      },
      {
        key: 'founder',
        title: 'Sample career: founder',
        code: 'EAI',
        strengths: ['wit', 'focus'],
        values: [],
        stage: 'founder',
        cluster: 'business',
      },
    ],
    echoes: [
      {
        match: 'letters:IA',
        kind: 'figure',
        name: 'Sample inventor',
        reason: 'a placeholder reason tied to your code.',
      },
      {
        match: 'strength:focus',
        kind: 'character',
        name: 'Sample character',
        from: 'A sample film',
        reason: 'a placeholder reason.',
      },
    ],
  },
  parts: [
    { key: 'strengths', kind: 'likert', level: 'basic', scale: FIVE, items: items('s', STRENGTHS) },
    { key: 'interests', kind: 'likert', level: 'basic', scale: FIVE, items: items('i', INTERESTS) },
  ],
};

const ARCHETYPES = ['sage', 'explorer', 'creator', 'caregiver'] as const;
const ARCHETYPE_TEST = {
  schema: 2,
  key: 'archetype-shadow',
  version: 1,
  title: 'Sample: your archetype and shadow',
  intro: 'A sample with made-up archetypes, for reviewing the results page.',
  ...SAMPLE_SOURCES,
  dimensions: ARCHETYPES.map((k) => ({
    key: k,
    name: `Sample ${k}`,
    description: `What the sample ${k} archetype stands for.`,
  })),
  report: {
    drives: [
      { key: 'freedom', name: 'Sample drive: freedom', archetypes: ['explorer', 'sage'], opposite: 'belonging' },
      { key: 'belonging', name: 'Sample drive: belonging', archetypes: ['caregiver', 'creator'], opposite: 'freedom' },
    ],
    echoes: [
      { match: 'archetype:sage', kind: 'figure', name: 'Sample wise figure', reason: 'a placeholder reason.' },
      {
        match: 'archetype:sage',
        kind: 'character',
        name: 'Sample wise character',
        from: 'A sample film',
        reason: 'a placeholder reason.',
      },
    ],
  },
  parts: [
    { key: 'archetype', kind: 'likert', level: 'basic', scale: FIVE, items: items('a', ARCHETYPES) },
    {
      key: 'scenarios',
      kind: 'choice',
      level: 'basic',
      items: [
        {
          key: 'sc1',
          text: 'Sample scenario: a free afternoon.',
          options: ARCHETYPES.map((k) => ({ key: `sc1-${k}`, text: `Sample: as the ${k} would.`, dimension: k })),
        },
      ],
    },
    {
      key: 'choices',
      kind: 'forced-choice',
      level: 'advanced',
      labels: { most: 'Most like me', least: 'Least like me' },
      blocks: [
        {
          key: 'fc1',
          statements: ARCHETYPES.map((k) => ({ key: `fc1-${k}`, text: `Sample: the ${k} way.`, dimension: k })),
        },
      ],
    },
    {
      key: 'shadow',
      kind: 'gated',
      level: 'advanced',
      title: 'Sample: a reflection',
      gate: { text: 'Sample: this part is optional.', confirm: [{ key: 'ok', text: 'Sample: I am ready.' }] },
      minAge: 18,
      mood: {
        scale: { min: 1, max: 5, labels: ['Heavy', 'Low', 'Okay', 'Good', 'Bright'] },
        before: { key: 'shadow-mood-before', text: 'Sample: how are you now?' },
        after: { key: 'shadow-mood-after', text: 'Sample: and now?' },
        lowAt: 2,
      },
      parts: [
        {
          key: 'traps',
          kind: 'likert',
          scale: FIVE,
          items: ARCHETYPES.map((k, i) => ({
            key: `t${String(i + 1)}`,
            text: `Sample: when stretched, the ${k} in me…`,
            dimension: k,
          })),
        },
        {
          key: 'golden',
          kind: 'likert',
          scale: FIVE,
          items: ARCHETYPES.map((k, i) => ({
            key: `g${String(i + 1)}`,
            text: `Sample: I admire the ${k} in others.`,
            dimension: k,
          })),
        },
      ],
    },
  ],
};

const WORDS = ['clear', 'bold', 'kind', 'curious', 'steady', 'playful'] as const;
const PERCEPTION_TEST = {
  schema: 2,
  key: 'brand-perception',
  version: 1,
  title: 'Sample: how your brand is seen',
  intro: 'A sample with made-up words and attributes, for reviewing the results page.',
  ...SAMPLE_SOURCES,
  dimensions: [
    { key: 'pull', name: 'Sample appeal', description: 'Sample.' },
    { key: 'edge', name: 'Sample difference', description: 'Sample.' },
  ],
  parts: [
    {
      key: 'words',
      kind: 'choice',
      level: 'basic',
      options: WORDS.map((w, i) => ({
        key: w,
        text: `Sample ${w}`,
        tags: [i % 2 === 0 ? 'type:observable' : 'type:evaluative'],
      })),
      items: [
        { key: 'words-now', text: 'Sample: how you are seen now.', pick: { min: 1, max: 3 } },
        { key: 'words-want', text: 'Sample: how you want to be seen.', pick: { min: 1, max: 3 } },
        { key: 'words-predict', level: 'advanced', text: 'Sample: what others will pick.', pick: { min: 1, max: 3 } },
      ],
    },
    {
      key: 'attributes',
      kind: 'likert',
      level: 'basic',
      score: 'none',
      scale: {
        min: 1,
        max: 7,
        anchors: [
          { point: 1, label: 'Not at all' },
          { point: 7, label: 'Very' },
        ],
      },
      columns: [
        { key: 'now', label: 'Now' },
        { key: 'want', label: 'Want' },
      ],
      items: [
        { key: 'visible', text: 'Sample: visible', label: 'Visible', tags: ['type:observable'] },
        { key: 'trusted', text: 'Sample: trusted', label: 'Trusted', tags: ['type:evaluative'] },
        { key: 'purposeful', text: 'Sample: purposeful', label: 'Purposeful', tags: ['type:inner'] },
      ],
    },
    {
      key: 'equity',
      kind: 'likert',
      level: 'advanced',
      scale: FIVE,
      items: [
        { key: 'e1', text: 'Sample: people are drawn to my work.', dimension: 'pull' },
        { key: 'e2', text: 'Sample: my work stands apart.', dimension: 'edge' },
      ],
    },
    {
      key: 'position',
      kind: 'written',
      level: 'basic',
      items: [{ key: 'audience', text: 'Sample: who your work is for.', private: false }],
    },
    {
      key: 'raters',
      kind: 'rater-form',
      level: 'advanced',
      title: 'Sample: how others see you',
      intro: 'Sample: a short form for people who know your work.',
      raters: { min: 3, max: 10, showAfter: 3 },
      parts: [
        {
          key: 'rated',
          kind: 'likert',
          score: 'none',
          scale: FIVE,
          items: [{ key: 'r-visible', text: 'Sample: visible' }],
        },
      ],
    },
  ],
};

/** The sample's made-up answers to every test, at the advanced level (basic reads only its own). */
const ANSWERS: Readonly<Record<TestKey, AnswersV2>> = {
  personality: {
    p01: 5,
    p02: 2,
    p03: 4,
    p04: 3,
    p05: 2,
    p06: 4,
    p07: 4,
    p08: 3,
    p09: 5,
    p10: 2,
    p11: 5,
    p12: 1,
    p13: 4,
    p14: 3,
    p15: 2,
    p16: 4,
    p17: 3,
    p18: 3,
    p19: 4,
    p20: 2,
  },
  'values-why': {
    v01: 6,
    v02: 5,
    v03: 4,
    v04: 3,
    v05: 5,
    v06: 4,
    v07: 2,
    v08: 2,
    'c-care': 'very',
    'c-drive': 'some',
    'c-freedom': 'very',
    'c-tradition': 'less',
    'value-cards': { order: ['c-care', 'c-freedom', 'c-drive'] },
    'why-shared': { text: 'Sample words: helping small teams ship work they are proud of.', private: false },
    'why-private': { text: 'Sample private words: never shown in a report.', private: true },
    m01: 5,
    m02: 5,
    'l-pace': { value: 2, importance: 3 },
    'l-place': { value: 3 },
    unlived: { optIn: true, adult: true, confirmed: ['ok'] },
    'mood-before': 4,
    'life-work': { now: 4, love: 9 },
    'life-play': { now: 8, love: 8 },
    'mood-after': 4,
  },
  'strengths-career': {
    s01: 5,
    s02: 4,
    s03: 4,
    s04: 2,
    s05: 3,
    s06: 3,
    s07: 2,
    s08: 4,
    i01: 4,
    i02: 4,
    i03: 5,
    i04: 5,
    i05: 5,
    i06: 4,
    i07: 2,
    i08: 2,
    i09: 3,
    i10: 3,
    i11: 1,
    i12: 2,
  },
  'archetype-shadow': {
    a01: 5,
    a02: 5,
    a03: 4,
    a04: 3,
    a05: 3,
    a06: 3,
    a07: 2,
    a08: 4,
    sc1: ['sc1-sage'],
    fc1: { most: 'fc1-sage', least: 'fc1-caregiver' },
    shadow: { optIn: true, adult: true, confirmed: ['ok'] },
    'shadow-mood-before': 4,
    t1: 4,
    t2: 2,
    t3: 3,
    t4: 1,
    g1: 2,
    g2: 3,
    g3: 2,
    g4: 4,
    'shadow-mood-after': 4,
  },
  'brand-perception': {
    'words-now': ['clear', 'steady'],
    'words-want': ['clear', 'bold', 'curious'],
    'words-predict': ['clear', 'kind'],
    visible: { now: 3, want: 6 },
    trusted: { now: 5, want: 6 },
    purposeful: { now: 4, want: 6 },
    e1: 4,
    e2: 3,
    audience: { text: 'Sample words: early-stage founders who build in public.', private: false },
  },
};

const DEFINITIONS: Readonly<Record<TestKey, unknown>> = {
  personality: PERSONALITY,
  'values-why': VALUES_TEST,
  'strengths-career': STRENGTHS_TEST,
  'archetype-shadow': ARCHETYPE_TEST,
  'brand-perception': PERCEPTION_TEST,
};

/** One sample test, checked against the contract; it throws when a change to the sample breaks the contract. */
export function sampleTestV2(key: TestKey): InstrumentV2 {
  const checked = parseInstrumentV2(DEFINITIONS[key]);
  if (!checked.ok) throw new Error(`The ${key} sample breaks the contract: ${checked.problems.join('; ')}`);
  return checked.instrument;
}

/** A sample take of `key` finished at `level`, as `brand_result_input_v2` would give it. */
export function sampleResultInputV2(key: TestKey, level: Level): ResultInputV2 {
  return {
    sessionId: `00000000-0000-4000-c000-00000000062${String(['personality', 'values-why', 'strengths-career', 'archetype-shadow', 'brand-perception'].indexOf(key))}`,
    level,
    completedAt: '2026-12-08T09:00:00Z',
    instrument: sampleTestV2(key),
    answers: ANSWERS[key],
  };
}
