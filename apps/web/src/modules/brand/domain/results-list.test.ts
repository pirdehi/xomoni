import { describe, expect, it } from 'vitest';
import { ALL_TAKEN, TAKEN } from '@test/fakes/brand';
import { latestTakes } from './ai-input';
import { testResultLinks } from './results-list';

describe('every result on My Analyses (#635)', () => {
  it('lists the five tests finished in their order, each with its level, then the four first tests finished', () => {
    const links = testResultLinks(
      [
        { test: 'values-why', level: 'advanced', completedAt: '2026-12-10T09:00:00Z' },
        { test: 'personality', level: 'basic', completedAt: null },
      ],
      latestTakes(ALL_TAKEN),
    );
    expect(links.map((link) => [link.set, link.key, link.levelName])).toEqual([
      ['five', 'personality', 'Basic'],
      ['five', 'values-why', 'Advanced'],
      ['four', 'archetypes', null],
      ['four', 'big-five', null],
      ['four', 'values', null],
      ['four', 'professional', null],
    ]);
    expect(links[0]).toMatchObject({
      name: 'Personality',
      level: 'basic',
      finishedAt: null,
      href: '/brand/tests/v2/personality/results',
    });
    expect(links[1]?.finishedAt).toBe('2026-12-10T09:00:00Z');
    expect(links[2]?.name).toBe('Archetypes');
    expect(links[5]?.href).toBe(`/brand/tests/${TAKEN.professional}/results`);
  });

  it('keeps a person’s four first results when they took none of the five', () => {
    const links = testResultLinks([], latestTakes(ALL_TAKEN));
    expect(links.map((link) => link.set)).toEqual(['four', 'four', 'four', 'four']);
    expect(links.every((link) => link.level === null)).toBe(true);
  });

  it('lists nothing before any result, and never a test in progress', () => {
    expect(testResultLinks([], {})).toEqual([]);
    const open = ALL_TAKEN.map((take) => ({ ...take, status: 'in_progress' as const, completedAt: null }));
    expect(testResultLinks([], latestTakes(open))).toEqual([]);
  });
});
