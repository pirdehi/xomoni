import { describe, expect, it } from 'vitest';
import { BOOK_SECTIONS, BOOK_SECTION_KEYS } from './book';
import { OUTLINE_STEP_NAMES, OUTLINE_STEP_SHORT, SECTION_STEPS, bookOutline } from './book-outline';
import { BUILT_PAGES, FOUR_TESTS, type JourneyTests, journey } from './journey';
import { BRAND_CONSENT_VERSION, type BrandProfile } from './start';

/** A profile at `stage`, with the current consent, or with an earlier one when `current` is false. */
function profileAt(stage: string, current = true): BrandProfile {
  return {
    stage,
    goal: 'Be known for product design',
    role: 'Designer',
    careerStage: 'mid',
    consentAt: '2026-12-01T10:00:00.000Z',
    consentVersion: current ? BRAND_CONSENT_VERSION : 'an earlier version',
  };
}

const FIVE: JourneyTests = { five: true, fiveDone: false };

/** The outline for a person at `stage`, on the four tests unless `tests` says otherwise. */
const outlineAt = (stage: string | null, tests: JourneyTests = FOUR_TESTS, finished: number | null = null) =>
  bookOutline(journey(stage === null ? null : profileAt(stage), BUILT_PAGES, tests), finished);

describe('which step each section of the book waits for (#760)', () => {
  it('names a step for every one of the twenty sections, and only the four that give the book its inputs', () => {
    expect(Object.keys(SECTION_STEPS).sort()).toEqual([...BOOK_SECTION_KEYS].sort());
    expect(new Set(Object.values(SECTION_STEPS))).toEqual(new Set(['start', 'tests', 'interview', 'analyses']));
  });

  it('gives the goal the cover and the story, the tests the self, the interview the position, the analyses the rest', () => {
    const by = (step: string) =>
      BOOK_SECTIONS.filter((section) => SECTION_STEPS[section.key] === step).map((s) => s.key);
    expect(by('start')).toEqual(['cover', 'story']);
    expect(by('tests')).toEqual(['primary-archetype', 'secondary-archetype', 'personality', 'values', 'strengths']);
    expect(by('interview')).toEqual(['identity-prism', 'audience', 'positioning', 'promise-proof']);
    expect(by('analyses')).toHaveLength(9);
  });

  it('calls each step by the menu’s name where it has a place, and marks a section with a short one', () => {
    expect(OUTLINE_STEP_NAMES).toEqual({
      start: 'Goal and consent',
      tests: 'Discovery',
      interview: 'Interview',
      analyses: 'Analysis',
      book: 'Write your book',
    });
    expect(Object.keys(OUTLINE_STEP_SHORT)).toEqual(['start', 'tests', 'interview', 'analyses']);
  });
});

describe('your brand book’s outline (#760)', () => {
  it('for a person who never started: the goal is the step to do now, and no section is ready', () => {
    const outline = outlineAt(null);
    expect(outline.steps.map((step) => [step.id, step.status])).toEqual([
      ['start', 'current'],
      ['tests', 'upcoming'],
      ['interview', 'upcoming'],
      ['analyses', 'upcoming'],
      ['book', 'upcoming'],
    ]);
    expect(outline.ready).toBe(0);
    expect(outline.total).toBe(20);
    expect(outline.steps[0]?.action).toEqual({ label: 'Start your brand book', href: '/start' });
    expect(outline.sections.filter((section) => section.next).map((section) => section.key)).toEqual([
      'cover',
      'story',
    ]);
  });

  it('once the goal and consent are given: two sections ready, the tests next, with their way on', () => {
    const outline = outlineAt('started');
    expect(outline.ready).toBe(2);
    expect(outline.sections.filter((section) => section.ready).map((section) => section.key)).toEqual([
      'cover',
      'story',
    ]);
    const [start, tests, interview] = outline.steps;
    expect(start).toMatchObject({ status: 'done', state: 'Done', action: null, fills: 2 });
    expect(tests).toMatchObject({
      name: 'Discovery',
      status: 'current',
      state: 'Next',
      fills: 5,
      action: { label: 'Take your tests', href: '/tests' },
    });
    expect(interview).toMatchObject({ status: 'upcoming', state: 'Waiting', action: null });
  });

  it('counts the sections ready as each step is done, and writing the book writes all twenty', () => {
    expect(outlineAt('tested').ready).toBe(7);
    expect(outlineAt('interviewed').ready).toBe(11);
    const analysed = outlineAt('analysed');
    expect(analysed.ready).toBe(20);
    expect(analysed.steps.at(-1)).toMatchObject({ id: 'book', name: 'Write your book', status: 'current', fills: 20 });
  });

  it('lists the sections in the book’s order, numbered from 1, each with the step it waits for', () => {
    const { sections } = outlineAt('started');
    expect(sections.map((section) => section.title)).toEqual(BOOK_SECTIONS.map((section) => section.title));
    expect(sections.map((section) => section.number)).toEqual(BOOK_SECTIONS.map((_, index) => index + 1));
    expect(sections[1]).toMatchObject({ key: 'at-a-glance', ready: false, waitsFor: 'analyses', next: false });
    expect(sections[3]).toMatchObject({ key: 'primary-archetype', ready: false, waitsFor: 'tests', next: true });
  });

  it('on the five tests: Discovery says how many are finished, and leads to the five', () => {
    const tests = outlineAt('started', FIVE, 2).steps[1];
    expect(tests).toMatchObject({
      state: '2 of 5 tests finished',
      action: { label: 'Take your tests', href: '/tests/v2' },
    });
    expect(tests?.summary).toMatch(/^Five tests/);
    expect(outlineAt('started', FIVE, 0).steps[1]?.state).toBe('Next');
    expect(outlineAt('started', FIVE, null).steps[1]?.state).toBe('Next');
  });

  it('never counts the four tests, which have no count of their own', () => {
    const tests = outlineAt('started', FOUR_TESTS, 3).steps[1];
    expect(tests?.state).toBe('Next');
    expect(tests?.summary).toMatch(/^Four short tests/);
  });

  it('asks a person whose consent is out of date to agree again: the cover and story wait, the tests stay done', () => {
    const outline = bookOutline(journey(profileAt('tested', false), BUILT_PAGES, FOUR_TESTS));
    expect(outline.steps[0]).toMatchObject({
      status: 'current',
      action: { label: 'Review and agree again', href: '/start' },
    });
    expect(outline.steps[1]).toMatchObject({ status: 'done' });
    expect(outline.ready).toBe(5);
    expect(outline.sections.find((section) => section.key === 'cover')).toMatchObject({ ready: false, next: true });
  });

  it('offers no way on to a page this build lacks', () => {
    const lacking = { ...BUILT_PAGES, interview: false };
    const outline = bookOutline(journey(profileAt('tested'), lacking, FOUR_TESTS));
    expect(outline.steps[2]).toMatchObject({ id: 'interview', status: 'current', action: null });
  });
});
