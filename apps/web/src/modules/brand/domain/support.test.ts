import { describe, expect, it } from 'vitest';
import type { GatedPart } from './answers-v2';
import { SAMPLE_PUBLIC_TEST } from './sample-test-v2';
import { HELPLINE_URL, SUPPORT_DROP, SUPPORT_WORDS, supportFor } from './support';

const GATED = SAMPLE_PUBLIC_TEST.parts.find((p): p is GatedPart => p.kind === 'gated');
if (!GATED) throw new Error('the sample has a gated section');
// The sample's mood scale is 1 to 5 with its low mark at 2.
const moods = (before?: unknown, after?: unknown) => ({
  ...(before === undefined ? {} : { 'mood-before': before as number }),
  ...(after === undefined ? {} : { 'mood-after': after as number }),
});

describe('supportFor', () => {
  it('reads the sample as the rule expects: a 1 to 5 scale, low at 2', () => {
    expect(GATED.mood.lowAt).toBe(2);
    expect(SUPPORT_DROP).toBe(2);
  });

  it.each([
    // [before, after, reason]
    [undefined, undefined, null],
    [5, undefined, null],
    [3, undefined, null],
    [2, undefined, 'low-before'],
    [1, undefined, 'low-before'],
    [undefined, 2, 'low-after'],
    [undefined, 1, 'low-after'],
    [undefined, 3, null],
    [4, 2, 'low-after'],
    [3, 2, 'low-after'],
    [5, 3, 'dropped'],
    [4, 2, 'low-after'],
    [4, 3, null],
    [5, 4, null],
    [3, 3, null],
    [1, 3, null],
    [2, 4, null],
    [1, 1, 'low-after'],
  ] as const)('before %s, after %s: %s', (before, after, reason) => {
    expect(supportFor(GATED, moods(before, after))).toBe(reason);
  });

  it('decides on the mood after alone once it is given, even when the mood before was low', () => {
    expect(supportFor(GATED, moods(1, 3))).toBeNull();
    expect(supportFor(GATED, moods(1, 2))).toBe('low-after');
  });

  it('counts only whole points: anything else is no mood at all', () => {
    expect(supportFor(GATED, { 'mood-before': '1', 'mood-after': '1' })).toBeNull();
    expect(supportFor(GATED, { 'mood-before': 4, 'mood-after': 2.5 })).toBeNull();
    expect(supportFor(GATED, { 'mood-before': 1.5 })).toBeNull();
    expect(supportFor(GATED, { 'mood-before': null })).toBeNull();
  });

  it('gives the same answer every time for the same moods', () => {
    const answers = moods(5, 3);
    expect(new Set(Array.from({ length: 20 }, () => supportFor(GATED, answers)))).toEqual(new Set(['dropped']));
  });

  it('follows a section’s own low mark', () => {
    const strict: GatedPart = { ...GATED, mood: { ...GATED.mood, lowAt: 3 } };
    expect(supportFor(strict, moods(undefined, 3))).toBe('low-after');
    expect(supportFor(strict, moods(3))).toBe('low-before');
    expect(supportFor(GATED, moods(undefined, 3))).toBeNull();
  });
});

describe('the card’s words', () => {
  it('links to the international helpline directory, never one country’s number', () => {
    expect(HELPLINE_URL).toBe('https://findahelpline.com');
    const all = JSON.stringify(SUPPORT_WORDS);
    expect(all).not.toMatch(/\d{3}/);
    expect(SUPPORT_WORDS.crisis).toMatch(/local emergency number/);
  });

  it('has a calm first line for every reason and says it is not a health service', () => {
    for (const lead of Object.values(SUPPORT_WORDS.lead)) expect(lead).toMatch(/^[A-Z].*\.$/);
    expect(SUPPORT_WORDS.nonClinical).toMatch(/isn’t a health service/);
  });

  it('never names a condition or a diagnosis', () => {
    expect(JSON.stringify(SUPPORT_WORDS)).not.toMatch(/depress|anxiety|disorder|diagnos|symptom|risk/i);
  });
});
