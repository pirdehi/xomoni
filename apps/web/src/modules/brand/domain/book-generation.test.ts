import { describe, expect, it } from 'vitest';
import { BOOK_SECTION_KEYS } from './book';
import {
  RUNNING_STALE_MS,
  SECTION_ERRORS,
  type SectionInput,
  callsNeeded,
  fitSectionInput,
  generationProgress,
  isSectionError,
  isStale,
  jobStart,
  nextSection,
  orderedJobs,
  sectionErrorOf,
  sectionsBefore,
  stepBeforeBook,
} from './book-generation';
import { BRAND_CONSENT_VERSION, type BrandProfile } from './start';
import { job, jobs, sampleBook, sampleSection } from '@test/fakes/brand-book';

const NOW = new Date('2026-12-02T09:10:00Z');
const at = (msAgo: number) => new Date(NOW.getTime() - msAgo).toISOString();

describe('a section job’s errors (#543)', () => {
  it('keeps the gateway’s failure kind as a code, and anything else as failed', () => {
    for (const kind of ['rate_limited', 'timeout', 'budget_exhausted', 'invalid_output', 'unsafe_output'])
      expect(sectionErrorOf(kind)).toBe(kind);
    expect(sectionErrorOf('You have clinical depression')).toBe('failed');
    expect(sectionErrorOf('')).toBe('failed');
    expect(SECTION_ERRORS).toContain('invalid_section');
    expect(isSectionError('quota_exhausted')).toBe(true);
    expect(isSectionError(42)).toBe(false);
  });
});

describe('whether a section may start (#543)', () => {
  it('starts a queued or failed section, keeps a done one, and waits for one running elsewhere', () => {
    expect(jobStart(job('story', 'queued'), NOW)).toBe('start');
    expect(jobStart(job('story', 'failed', { error: 'timeout' }), NOW)).toBe('start');
    expect(jobStart(job('story', 'done'), NOW)).toBe('done');
    expect(jobStart(job('story', 'running', { updatedAt: at(10_000) }), NOW)).toBe('busy');
  });

  it('starts a running section again only once it was abandoned', () => {
    expect(isStale(job('story', 'running', { updatedAt: at(RUNNING_STALE_MS - 1) }), NOW)).toBe(false);
    expect(isStale(job('story', 'running', { updatedAt: at(RUNNING_STALE_MS) }), NOW)).toBe(true);
    expect(jobStart(job('story', 'running', { updatedAt: at(RUNNING_STALE_MS + 5) }), NOW)).toBe('start');
    expect(isStale(job('story', 'running', { updatedAt: 'not a time' }), NOW)).toBe(true);
    expect(isStale(job('story', 'queued', { updatedAt: at(RUNNING_STALE_MS * 9) }), NOW)).toBe(false);
  });

  it('waits longer than the gateway’s deadline for a section, so a section being made is never made twice', () => {
    expect(RUNNING_STALE_MS).toBeGreaterThan(120_000);
  });
});

describe('the book’s progress and its next section (#543)', () => {
  it('puts the jobs in the book’s order, whatever order they came in', () => {
    const shuffled = [...jobs(3)].reverse();
    expect(orderedJobs(shuffled).map((found) => found.key)).toEqual(BOOK_SECTION_KEYS);
  });

  it('counts what is done and names the first section to make', () => {
    expect(generationProgress(jobs(0))).toEqual({ done: 0, total: 20, failed: [], next: 'cover', complete: false });
    const some = generationProgress(jobs(7));
    expect(some).toMatchObject({ done: 7, next: 'strengths', complete: false });
    expect(generationProgress(jobs(20))).toEqual({ done: 20, total: 20, failed: [], next: null, complete: true });
  });

  it('lists the failed sections, in order', () => {
    const list = jobs(2).map((found) =>
      found.key === 'voice' || found.key === 'story' ? { ...found, status: 'failed' as const } : found,
    );
    expect(generationProgress(list).failed).toEqual(['story', 'voice']);
  });

  it('treats a section with no job as not done', () => {
    expect(generationProgress(jobs(20).slice(1))).toMatchObject({ done: 19, next: 'cover', complete: false });
    expect(generationProgress([])).toMatchObject({ done: 0, next: 'cover', complete: false });
  });

  it('goes on from the first section not done, skipping one being made elsewhere', () => {
    expect(nextSection(jobs(5), NOW)).toBe('personality');
    const list = jobs(5).map((found) =>
      found.key === 'personality' ? { ...found, status: 'running' as const, updatedAt: at(1_000) } : found,
    );
    expect(nextSection(list, NOW)).toBe('values');
    expect(nextSection(jobs(20), NOW)).toBeNull();
  });

  it('counts the requests the rest of the book needs', () => {
    expect(callsNeeded([])).toBe(20);
    expect(callsNeeded(jobs(15))).toBe(5);
    expect(callsNeeded(jobs(20))).toBe(0);
  });
});

describe('the sections the brand AI is told about (#543)', () => {
  const written = sampleBook().map((section) => ({ key: section.key, section }));

  it('sends the sections written before this one, in order, and none after it', () => {
    expect(sectionsBefore(written, 'personality').map((section) => section.key)).toEqual([
      'at-a-glance',
      'story',
      'primary-archetype',
      'secondary-archetype',
    ]);
    expect(sectionsBefore(written, 'at-a-glance')).toEqual([]);
  });

  it('never sends the cover, which holds the name the person puts on their book', () => {
    const named = [{ key: 'cover', section: sampleSection('cover', 'Ada Lovelace') }, ...written.slice(1)];
    const sent = sectionsBefore(named, 'guardrails');
    expect(sent.map((section) => section.key)).not.toContain('cover');
    expect(JSON.stringify(sent)).not.toContain('Ada Lovelace');
  });

  it('skips a stored section that isn’t valid, or isn’t a section of the book', () => {
    const odd = [
      { key: 'story', section: { key: 'story', title: '<b>x</b>', blocks: [] } },
      { key: 'nonsense', section: sampleSection('story') },
      { key: 'at-a-glance', section: sampleSection('story') },
      { key: 'primary-archetype', section: sampleSection('primary-archetype') },
    ];
    expect(sectionsBefore(odd, 'values').map((section) => section.key)).toEqual(['primary-archetype']);
  });

  it('shortens the earliest sections to their titles until the input fits', () => {
    const long = sampleBook()
      .slice(1, 6)
      .map((section) => ({ ...section, blocks: [{ type: 'paragraph' as const, text: 'x'.repeat(1_900) }] }));
    const input: SectionInput = {
      profile: { goal: 'Be known' },
      scores: {},
      answers: { professional: {} },
      analyses: {},
      book: long,
    };
    const fitted = fitSectionInput(input, 6_000);
    expect(JSON.stringify(fitted).length).toBeLessThanOrEqual(6_000);
    expect(fitted.book.map((section) => section.key)).toEqual(long.map((section) => section.key));
    expect(fitted.book[0]?.blocks).toEqual([]);
    expect(fitted.book[4]?.blocks).toHaveLength(1);
    expect(fitSectionInput(input)).toEqual(input);
  });
});

describe('where a person goes before their book (#543)', () => {
  const profile = (stage: string, consent = true): BrandProfile => ({
    goal: 'g',
    role: 'r',
    careerStage: 'c',
    stage,
    consentAt: consent ? '2026-12-01T09:00:00Z' : null,
    consentVersion: consent ? BRAND_CONSENT_VERSION : null,
  });

  it('sends them to the step they are on', () => {
    expect(stepBeforeBook(null)).toBe('/brand/start');
    expect(stepBeforeBook(profile('analysed', false))).toBe('/brand/start');
    expect(stepBeforeBook(profile('started'))).toBe('/brand/tests');
    expect(stepBeforeBook(profile('testing'))).toBe('/brand/tests');
    expect(stepBeforeBook(profile('tested'))).toBe('/brand/interview');
    expect(stepBeforeBook(profile('interviewed'))).toBe('/brand/analyses');
    expect(stepBeforeBook(profile('a stage from the future'))).toBe('/brand/tests');
  });

  it('lets them have their book from `analysed` on', () => {
    for (const stage of ['analysed', 'book_ready', 'book_edited']) expect(stepBeforeBook(profile(stage))).toBeNull();
  });

  it('sends them to the five tests while they are on, until each has a finished level (#680)', () => {
    const five = { five: true, fiveDone: false };
    expect(stepBeforeBook(profile('started'), five)).toBe('/brand/tests/v2');
    expect(stepBeforeBook(profile('testing'), five)).toBe('/brand/tests/v2');
    expect(stepBeforeBook(profile('a stage from the future'), five)).toBe('/brand/tests/v2');
    // Each of the five finished: the interview next, though the stage never reached `tested`.
    expect(stepBeforeBook(profile('started'), { five: true, fiveDone: true })).toBe('/brand/interview');
    // A person who finished the four before keeps their journey.
    expect(stepBeforeBook(profile('tested'), five)).toBe('/brand/interview');
    expect(stepBeforeBook(profile('interviewed'), five)).toBe('/brand/analyses');
    expect(stepBeforeBook(profile('analysed'), five)).toBeNull();
    // The consent comes first whatever the tests.
    expect(stepBeforeBook(profile('started', false), { five: true, fiveDone: true })).toBe('/brand/start');
  });

  it('keeps the four’s page while the five are off or a sample (#680)', () => {
    expect(stepBeforeBook(profile('started'), { five: false, fiveDone: false })).toBe('/brand/tests');
  });
});
