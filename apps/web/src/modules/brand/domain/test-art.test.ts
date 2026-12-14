import { describe, expect, it } from 'vitest';
import type { TestState } from './history';
import { INSTRUMENT_KEYS } from './instrument';
import { TEST_KEYS } from './instrument-v2';
import { TEST_ART_NAMES, nextCard, testArtFor } from './test-art';

const cards = (...states: TestState[]) => states.map((state) => ({ state }));

describe('testArtFor (#690)', () => {
  it('gives each of the four tests the picture the founder chose', () => {
    expect(testArtFor('archetypes')).toBe('dial');
    expect(testArtFor('big-five')).toBe('rays');
    expect(testArtFor('values')).toBe('path');
    expect(testArtFor('professional')).toBe('map');
  });

  it('gives the four tests four different pictures, every one but the mirror', () => {
    const pictures = INSTRUMENT_KEYS.map(testArtFor);
    expect(new Set(pictures).size).toBe(4);
    expect(new Set(pictures)).toEqual(new Set(TEST_ART_NAMES.filter((name) => name !== 'mirror')));
  });

  it('gives each of the five tests the picture of the test it grew from, and brand perception the mirror (#712)', () => {
    expect(Object.fromEntries(TEST_KEYS.map((key) => [key, testArtFor(key)]))).toEqual({
      personality: 'rays',
      'values-why': 'path',
      'strengths-career': 'map',
      'archetype-shadow': 'dial',
      'brand-perception': 'mirror',
    });
    // Every picture is someone's.
    expect(new Set([...INSTRUMENT_KEYS, ...TEST_KEYS].map(testArtFor))).toEqual(new Set(TEST_ART_NAMES));
  });

  it('gives no picture to a test it doesn’t know, nor to a key from the object’s prototype', () => {
    expect(testArtFor('archetype')).toBeNull();
    expect(testArtFor('')).toBeNull();
    expect(testArtFor('toString')).toBeNull();
    expect(testArtFor('__proto__')).toBeNull();
    expect(testArtFor('constructor')).toBeNull();
  });
});

describe('nextCard (#690)', () => {
  it('before any test is begun, marks the first card Start here', () => {
    expect(nextCard(cards('not_started', 'not_started', 'not_started', 'not_started'))).toEqual({
      index: 0,
      mark: 'start-here',
    });
  });

  it('once a test is begun, marks the first card not done as the next test, the one in progress included', () => {
    expect(nextCard(cards('in_progress', 'not_started'))).toEqual({ index: 0, mark: 'next' });
    expect(nextCard(cards('completed', 'not_started', 'not_started'))).toEqual({ index: 1, mark: 'next' });
    expect(nextCard(cards('completed', 'completed', 'in_progress', 'not_started'))).toEqual({ index: 2, mark: 'next' });
  });

  it('skips a done test after an undone one only if it comes first: the order the tests are taken in wins', () => {
    expect(nextCard(cards('not_started', 'completed', 'completed'))).toEqual({ index: 0, mark: 'next' });
  });

  it('marks nothing once every test is done, nor with no test', () => {
    expect(nextCard(cards('completed', 'completed'))).toBeNull();
    expect(nextCard([])).toBeNull();
  });
});
