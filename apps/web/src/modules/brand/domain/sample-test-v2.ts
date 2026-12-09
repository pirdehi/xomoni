// A synthetic sample of the five tests' pages (#617): one made-up test with every kind of question a person answers,
// at both levels, so the pages can be reviewed on a preview deployment that has no seeded tests (`BRAND_TESTS_V2=sample`,
// /brand/tests/v2/sample). Nothing in it is a real item, card, prompt or source of Xomoni's private tests (ADR-0051):
// its words are placeholders written for the review, and its links point at example.org. Checked against the contract
// like any test. Pure.
import { type InstrumentV2, type PublicInstrumentV2, parseInstrumentV2, publicInstrumentV2 } from './instrument-v2';

/** The sample's definition, in contract v2. */
export const SAMPLE_TEST_DEFINITION = {
  schema: 2,
  key: 'values-why',
  version: 1,
  title: 'Sample: your values and your why',
  intro:
    'A sample with every kind of question, for reviewing the pages. Its questions are placeholders: nothing you answer here is saved.',
  minutes: { basic: 6, advanced: 15 },
  references: [
    {
      cite: 'Sample reference: a published study of values across cultures (placeholder).',
      url: 'https://example.org/values-study',
    },
    { cite: 'Sample reference: a book on meaning at work (placeholder).', url: 'https://example.org/meaning-at-work' },
    { cite: 'Sample reference with no link (placeholder).', url: '' },
  ],
  attribution: {
    text: 'Sample credit: some statements adapted from a public-domain item pool (placeholder).',
    urls: [],
  },
  dimensions: [
    { key: 'care', name: 'Care', description: 'Sample dimension.' },
    { key: 'drive', name: 'Drive', description: 'Sample dimension.' },
    { key: 'freedom', name: 'Freedom', description: 'Sample dimension.' },
  ],
  parts: [
    {
      key: 'values',
      kind: 'likert',
      level: 'basic',
      title: 'How much is each like you?',
      score: 'centred',
      scale: {
        min: 1,
        max: 6,
        labels: [
          'Not like me at all',
          'Not like me',
          'A little like me',
          'Somewhat like me',
          'Like me',
          'Very much like me',
        ],
      },
      items: [
        { key: 'v01', text: 'Sample: helping the people close to me matters a lot to me.', dimension: 'care' },
        { key: 'v02', text: 'Sample: I like to set myself hard goals.', dimension: 'drive' },
        { key: 'v03', text: 'Sample: I want to decide for myself how I spend my day.', dimension: 'freedom' },
        {
          key: 'v04',
          level: 'advanced',
          text: 'Sample: I notice when someone near me is struggling.',
          dimension: 'care',
        },
      ],
    },
    {
      key: 'life',
      kind: 'likert',
      level: 'basic',
      title: 'Your life now, and in a year',
      intro: 'Sample: rate each area as it is now, and as you’d like it to be in a year.',
      score: 'none',
      unknownLabel: 'Can’t say',
      scale: {
        min: 1,
        max: 7,
        anchors: [
          { point: 1, label: 'Not at all' },
          { point: 4, label: 'Partly' },
          { point: 7, label: 'Completely' },
        ],
      },
      columns: [
        { key: 'now', label: 'Now' },
        { key: 'later', label: 'In a year' },
      ],
      items: [
        { key: 'l-work', text: 'Sample: my work feels like mine.' },
        { key: 'l-rest', text: 'Sample: I rest enough.' },
      ],
    },
    {
      key: 'words',
      kind: 'choice',
      level: 'basic',
      title: 'Words that fit',
      options: [
        { key: 'curious', text: 'Curious' },
        { key: 'steady', text: 'Steady' },
        { key: 'bold', text: 'Bold' },
        { key: 'warm', text: 'Warm' },
        { key: 'precise', text: 'Precise' },
      ],
      items: [
        { key: 'w-now', text: 'Sample: which words describe you today? Choose up to two.', pick: { min: 1, max: 2 } },
        { key: 'w-maybe', text: 'Sample: and one word you’d like to grow into? (optional)', required: false },
      ],
    },
    {
      key: 'most-least',
      kind: 'forced-choice',
      level: 'basic',
      title: 'Most and least like you',
      intro: 'Sample: in each group, choose the statement most like you and the one least like you.',
      labels: { most: 'Most like me', least: 'Least like me' },
      blocks: [
        {
          key: 'fc1',
          statements: [
            { key: 'fc1-a', text: 'Sample: I make sure everyone is heard.', dimension: 'care' },
            { key: 'fc1-b', text: 'Sample: I push to finish first.', dimension: 'drive' },
            { key: 'fc1-c', text: 'Sample: I keep my options open.', dimension: 'freedom' },
          ],
        },
      ],
    },
    {
      key: 'value-cards',
      kind: 'cards',
      level: 'basic',
      title: 'Sort your value cards',
      intro: 'Sample: put each card in a pile, then rank the ones that matter most.',
      piles: [
        { key: 'very', label: 'Very important', points: 2, maxShare: 0.5 },
        { key: 'some', label: 'Somewhat important', points: 1 },
        { key: 'not', label: 'Not important', points: 0 },
      ],
      cards: [
        { key: 'c-family', name: 'Family', meaning: 'Sample: the people you call home.', dimension: 'care' },
        { key: 'c-mastery', name: 'Mastery', meaning: 'Sample: getting really good at something.', dimension: 'drive' },
        { key: 'c-adventure', name: 'Adventure', meaning: 'Sample: the new and the unknown.', dimension: 'freedom' },
        { key: 'c-calm', name: 'Calm', meaning: 'Sample: a quiet mind.' },
        { key: 'c-impact', level: 'advanced', name: 'Impact', meaning: 'Sample: changing something that matters.' },
        { key: 'c-play', level: 'advanced', name: 'Play', meaning: 'Sample: fun for its own sake.' },
      ],
      rank: { from: ['very', 'some'], basic: 2, advanced: 3 },
      note: { level: 'advanced', prompt: 'Sample: a moment this value mattered to you.', maxLength: 240 },
    },
    {
      key: 'why',
      kind: 'written',
      level: 'basic',
      title: 'In your own words',
      items: [
        { key: 'why-1', text: 'Sample: what would you do with a free year?', help: 'A few lines are plenty.' },
        {
          key: 'why-2',
          level: 'advanced',
          text: 'Sample: what do people thank you for?',
          lines: 'one',
          maxLength: 200,
        },
      ],
    },
    {
      key: 'lifestyle',
      kind: 'sliders',
      level: 'advanced',
      title: 'Between two poles',
      intro: 'Sample: move each slider toward the side that fits you, then say how much it matters.',
      scale: {
        min: -3,
        max: 3,
        anchors: [
          { point: -3, label: 'Left' },
          { point: 0, label: 'Both' },
          { point: 3, label: 'Right' },
        ],
      },
      importance: { max: 5, label: 'How much this matters to you' },
      items: [
        {
          key: 'sl-pace',
          left: { label: 'A calm pace', dimension: 'care' },
          right: { label: 'A fast pace', dimension: 'drive' },
        },
        {
          key: 'sl-place',
          left: { label: 'Roots in one place' },
          right: { label: 'Free to move', dimension: 'freedom' },
        },
      ],
    },
    {
      key: 'unlived',
      kind: 'gated',
      level: 'advanced',
      title: 'The life you haven’t lived (optional)',
      intro: 'Sample: a quieter, more personal section.',
      gate: {
        text: 'Sample: this section asks about roads not taken. It can stir feelings. It is optional, and you can stop at any time.',
        confirm: [
          { key: 'ok-optional', text: 'I understand this section is optional and I can stop at any time.' },
          { key: 'ok-not-therapy', text: 'I understand this is reflection, not therapy.' },
        ],
        decline: 'You can skip this section; your results won’t miss anything you need.',
      },
      minAge: 18,
      mood: {
        scale: { min: 1, max: 5, labels: ['Very low', 'Low', 'Okay', 'Good', 'Very good'] },
        before: { key: 'mood-before', text: 'How are you feeling right now?' },
        after: { key: 'mood-after', text: 'And how are you feeling now?' },
        lowAt: 2,
      },
      parts: [
        {
          key: 'roads',
          kind: 'written',
          items: [{ key: 'road-1', text: 'Sample: a road you didn’t take, and what drew you to it.' }],
        },
      ],
    },
  ],
} as const;

const checked = parseInstrumentV2(SAMPLE_TEST_DEFINITION);
if (!checked.ok) throw new Error(`The sample test doesn't fit the contract: ${checked.problems.join('; ')}`);

/** The sample as the contract fills it in. */
export const SAMPLE_TEST: InstrumentV2 = checked.instrument;

/** The sample as a person sees it: what the sample pages draw. */
export const SAMPLE_PUBLIC_TEST: PublicInstrumentV2 = publicInstrumentV2(SAMPLE_TEST);
