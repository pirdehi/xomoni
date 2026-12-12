import { describe, expect, it } from 'vitest';
import {
  BUILT_PAGES,
  FOUR_TESTS,
  JOURNEY_STEP_IDS,
  type LaterPage,
  brandCard,
  journey,
  testsPathOf,
  testsStepDone,
} from './journey';
import { BRAND_STAGES, type BrandStage } from './stages';
import { BRAND_CONSENT_VERSION, type BrandProfile } from './start';

const AGREED: BrandProfile = {
  goal: 'Be known for clear writing',
  role: 'Technical writer',
  careerStage: 'Mid-career',
  stage: 'started',
  consentAt: '2026-12-01T09:00:00Z',
  consentVersion: BRAND_CONSENT_VERSION,
};
const at = (stage: BrandStage): BrandProfile => ({ ...AGREED, stage });
const NONE_BUILT: Record<LaterPage, boolean> = { interview: false, analyses: false, book: false, coach: false };
const ALL_BUILT: Record<LaterPage, boolean> = { interview: true, analyses: true, book: true, coach: true };
const statuses = (of: ReturnType<typeof journey>) => of.steps.map((step) => step.status);

describe('My Brand Book’s journey (#544)', () => {
  it('has the five steps in the PRD’s order', () => {
    expect(JOURNEY_STEP_IDS).toEqual(['start', 'tests', 'interview', 'analyses', 'book']);
    expect(journey(null).steps.map((step) => step.id)).toEqual([...JOURNEY_STEP_IDS]);
  });

  it('starts a person without a profile at the start, with nothing after it to open', () => {
    const fresh = journey(null, ALL_BUILT);
    expect(fresh.stage).toBe('signed_up');
    expect(fresh.started).toBe(false);
    expect(fresh.complete).toBe(false);
    expect(statuses(fresh)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
    expect(fresh.steps.map((step) => step.href)).toEqual(['/brand/start', null, null, null, null]);
    expect(fresh.next).toEqual({
      step: 'start',
      label: 'Start your brand book',
      href: '/brand/start',
      note: expect.stringContaining('agree to how your answers are used'),
    });
  });

  it('treats a profile at signed_up (landed, never started) as not started', () => {
    const landed = journey({ ...AGREED, stage: 'signed_up', consentAt: null, consentVersion: null });
    expect(landed.started).toBe(false);
    expect(landed.next.step).toBe('start');
  });

  it('sends a person who agreed to the current consent on to the tests', () => {
    const started = journey(at('started'));
    expect(started.started).toBe(true);
    expect(statuses(started)).toEqual(['done', 'current', 'upcoming', 'upcoming', 'upcoming']);
    expect(started.next).toMatchObject({ step: 'tests', label: 'Take your tests', href: '/brand/tests' });
    expect(started.steps[0]?.href).toBe('/brand/start');
  });

  it('says Continue once a test is begun', () => {
    expect(journey(at('testing')).next).toMatchObject({ label: 'Continue your tests', href: '/brand/tests' });
  });

  it('asks a person whose consent is out of date to agree again, keeping what they did', () => {
    const old = journey({ ...at('tested'), consentVersion: 'brand-2020-01-01' });
    expect(old.next).toMatchObject({ step: 'start', label: 'Review and agree again', href: '/brand/start' });
    expect(statuses(old)).toEqual(['current', 'done', 'upcoming', 'upcoming', 'upcoming']);
  });

  it('never links a step whose page isn’t in this build: the next step says so instead', () => {
    const tested = journey(at('tested'), NONE_BUILT);
    expect(tested.next).toMatchObject({ step: 'interview', label: 'Start your interview', href: null });
    expect(tested.steps.find((step) => step.id === 'interview')).toMatchObject({ status: 'current', built: false });
    expect(tested.steps.filter((step) => step.href !== null).map((step) => step.id)).toEqual(['start', 'tests']);
  });

  it('links each later step once its page is built', () => {
    expect(journey(at('tested'), ALL_BUILT).next).toMatchObject({ href: '/brand/interview' });
    expect(journey(at('interviewed'), ALL_BUILT).next).toMatchObject({
      step: 'analyses',
      label: 'See your analyses',
      href: '/brand/analyses',
    });
    expect(journey(at('analysed'), ALL_BUILT).next).toMatchObject({
      step: 'book',
      label: 'Make your brand book',
      href: '/brand/book',
    });
  });

  it('marks every step done once the book is ready, and opens the book next', () => {
    for (const stage of ['book_ready', 'book_edited'] as const) {
      const done = journey(at(stage), ALL_BUILT);
      expect(done.complete).toBe(true);
      expect(statuses(done)).toEqual(['done', 'done', 'done', 'done', 'done']);
      expect(done.next).toMatchObject({ step: 'book', label: 'Open your brand book', href: '/brand/book' });
    }
    expect(journey(at('book_ready'), NONE_BUILT).next.href).toBeNull();
  });

  it('moves the current step forward with every stage, and never back', () => {
    const current = BRAND_STAGES.map((stage) =>
      journey(stage === 'signed_up' ? null : at(stage)).steps.findIndex((s) => s.status === 'current'),
    );
    // signed_up, started, testing, tested, interviewed, analysed, book_ready, book_edited.
    expect(current).toEqual([0, 1, 1, 2, 3, 4, -1, -1]);
  });

  it('reads a stage it doesn’t know as signed_up', () => {
    expect(journey({ ...AGREED, stage: 'mystery' }).stage).toBe('signed_up');
  });

  it('uses this build’s pages by default', () => {
    expect(journey(at('tested')).next.href).toBe(BUILT_PAGES.interview ? '/brand/interview' : null);
  });
});

describe('the dashboard’s card (#544)', () => {
  it('offers the brand book to a person who never started, and their next step to one who did', () => {
    expect(brandCard(journey(null))).toMatchObject({ started: false, next: { label: 'Start your brand book' } });
    expect(brandCard(journey(at('testing')))).toMatchObject({ started: true, next: { label: 'Continue your tests' } });
  });

  it('goes once the brand book is ready', () => {
    expect(brandCard(journey(at('book_ready')))).toBeNull();
  });
});

describe('the journey on the five tests (#635)', () => {
  const FIVE = { five: true, fiveDone: false } as const;
  const FIVE_DONE = { five: true, fiveDone: true } as const;

  it('stays on the four tests by default and while the five are off', () => {
    const of = journey(at('started'));
    expect(of.testSet).toBe('four');
    expect(of.steps[1]).toMatchObject({ id: 'tests', title: 'Four short tests', href: '/brand/tests' });
    expect(journey(at('started'), BUILT_PAGES, FOUR_TESTS)).toEqual(of);
  });

  it('makes step 2 the five tests, leading to their overview, while they are on', () => {
    const of = journey(at('started'), BUILT_PAGES, FIVE);
    expect(of.testSet).toBe('five');
    expect(of.steps[1]).toMatchObject({ id: 'tests', title: 'Five tests', status: 'current', href: '/brand/tests/v2' });
    expect(of.next).toMatchObject({ step: 'tests', label: 'Take your tests', href: '/brand/tests/v2' });
    expect(of.next.note).toMatch(/Five tests, each with a free basic level/);
    expect(journey(at('testing'), BUILT_PAGES, FIVE).next).toMatchObject({
      label: 'Continue your tests',
      href: '/brand/tests/v2',
    });
  });

  it('counts the tests done once each of the five has a finished level, though the stage stays testing', () => {
    const of = journey(at('testing'), BUILT_PAGES, FIVE_DONE);
    expect(statuses(of)).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming']);
    expect(of.next).toMatchObject({ step: 'interview', label: 'Start your interview', href: '/brand/interview' });
  });

  it('keeps the tests done for a person who took the four first tests before the switch', () => {
    const of = journey(at('tested'), BUILT_PAGES, FIVE);
    expect(statuses(of)).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming']);
    expect(statuses(journey(at('book_ready'), BUILT_PAGES, FIVE)).every((status) => status === 'done')).toBe(true);
  });

  it('still asks for the consent first, the five done or not', () => {
    const stale = { ...at('testing'), consentVersion: 'older' };
    expect(statuses(journey(stale, BUILT_PAGES, FIVE_DONE))).toEqual([
      'current',
      'done',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    expect(journey(null, BUILT_PAGES, FIVE_DONE).next.step).toBe('start');
  });
});

describe('the journey’s tests step, one rule (#680)', () => {
  const five = { five: true, fiveDone: false };

  it('is done at `tested` or later on the four, and never before', () => {
    for (const stage of BRAND_STAGES)
      expect(testsStepDone(stage)).toBe(
        ['tested', 'interviewed', 'analysed', 'book_ready', 'book_edited'].includes(stage),
      );
    expect(testsStepDone('nonsense')).toBe(false);
  });

  it('is done on the five once each has a finished level, whatever the stage, or at `tested` as before', () => {
    expect(testsStepDone('started', five)).toBe(false);
    expect(testsStepDone('started', { five: true, fiveDone: true })).toBe(true);
    expect(testsStepDone('signed_up', { five: true, fiveDone: true })).toBe(true);
    expect(testsStepDone('tested', five)).toBe(true);
    expect(testsStepDone('started', { five: false, fiveDone: true })).toBe(false);
  });

  it('leads to the five’s overview on the five, else the four’s page', () => {
    expect(testsPathOf(five)).toBe('/brand/tests/v2');
    expect(testsPathOf(FOUR_TESTS)).toBe('/brand/tests');
  });

  it('says on the dashboard’s card which tests the journey is on', () => {
    expect(brandCard(journey(null))?.testSet).toBe('four');
    expect(brandCard(journey(null, BUILT_PAGES, five))?.testSet).toBe('five');
  });
});
