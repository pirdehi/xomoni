// The brand book's AI adapter (#543) on the gateway's own runner with the fake AI: each section as the gateway checked
// it, and each failure as its kind, set off by a marker in the person's data as a browser test would.
import { describe, expect, it } from 'vitest';
import { FAKE_MARKERS } from '@test/fakes/brand-ai';
import { fakeBookRunner, sampleSection } from '@test/fakes/brand-book';
import type { SectionInput } from '../domain/book-generation';
import { BOOK_SECTION_KEYS } from '../domain/book';
import { bookAiOn } from './book-ai';

const INPUT: SectionInput = {
  profile: { goal: 'Be known for clear writing', role: 'Technical writer' },
  scores: { archetypes: { owl: 50, fox: 88 } },
  answers: { professional: { role: 'Writer' } },
  interview: [{ question: 'Who do you serve?', answer: 'Founders.' }],
  analyses: { archetype: { key: 'archetype', title: 'x', blocks: [] } },
  book: [sampleSection('at-a-glance')],
};

describe('the brand book’s AI (#543)', () => {
  it('writes each of the twenty sections in the blocks’ shape, with the model and the prompt’s version', async () => {
    const { run, usage } = fakeBookRunner();
    const ai = bookAiOn(run);
    for (const key of BOOK_SECTION_KEYS) {
      const outcome = await ai.section(key, INPUT);
      expect(outcome).toMatchObject({ ok: true, model: 'fake', promptVersion: 5, value: { key } });
    }
    expect(usage.rows.map((row) => row.purpose)).toEqual(BOOK_SECTION_KEYS.map((key) => `book.${key}`));
  });

  it('sends the input as the prompts’ envelope: the analyses and the sections so far, and nothing else', async () => {
    const { run, model } = fakeBookRunner();
    await bookAiOn(run).section('voice', INPUT);
    const message = JSON.parse(model.requests[0]?.messages.find((m) => m.role === 'user')?.content ?? '{}') as Record<
      string,
      unknown
    >;
    expect(Object.keys(message).sort()).toEqual([
      'analyses',
      'answers',
      'book',
      'interview',
      'knowledge',
      'profile',
      'scores',
    ]);
    expect(message.book).toEqual(INPUT.book);
  });

  it.each([
    [FAKE_MARKERS.rate_limited, 'rate_limited'],
    [FAKE_MARKERS.timeout, 'timeout'],
    [FAKE_MARKERS.invalid_json, 'invalid_output'],
    [FAKE_MARKERS.clinical, 'unsafe_output'],
  ])('answers a failure (%s) as its kind only', async (marker, failure) => {
    const { run } = fakeBookRunner();
    const outcome = await bookAiOn(run).section('story', { ...INPUT, profile: { goal: `${marker} Be known` } });
    expect(outcome).toEqual({ ok: false, failure });
  });

  it('answers a spent budget without calling the model', async () => {
    const { run, model } = fakeBookRunner({ dailyCalls: 1 });
    const ai = bookAiOn(run);
    expect((await ai.section('cover', INPUT)).ok).toBe(true);
    expect(await ai.section('story', INPUT)).toEqual({ ok: false, failure: 'budget_exhausted' });
    expect(model.requests).toHaveLength(1);
  });
});
