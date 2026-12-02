import { describe, expect, it } from 'vitest';
import { BUILT_PAGES, JOURNEY_STEP_IDS, type LaterPage, brandCard, brandTabs, journey } from './journey';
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

describe('My Brand Book’s tabs (#544)', () => {
  it('are the overview, the brand book, the tests, the analyses and the coach, linking only what is built', () => {
    expect(brandTabs(NONE_BUILT)).toEqual([
      { id: 'overview', label: 'Overview', href: '/brand' },
      { id: 'book', label: 'Brand book', href: null },
      { id: 'tests', label: 'Tests', href: '/brand/tests' },
      { id: 'analyses', label: 'Analyses', href: null },
      { id: 'coach', label: 'Brand coach', href: null },
    ]);
    expect(brandTabs(ALL_BUILT).map((tab) => tab.href)).toEqual([
      '/brand',
      '/brand/book',
      '/brand/tests',
      '/brand/analyses',
      '/brand/coach',
    ]);
    expect(brandTabs().map((tab) => tab.id)).toEqual(['overview', 'book', 'tests', 'analyses', 'coach']);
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
