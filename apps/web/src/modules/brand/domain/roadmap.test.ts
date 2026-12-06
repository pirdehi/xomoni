import { describe, expect, it } from 'vitest';
import {
  ACTIVE,
  ALL_TAKEN,
  ANALYSES,
  DONE_SESSION,
  OPEN_SESSION,
  PROFILE,
  QUESTIONS_SESSION,
  RECORDS,
  SESSIONS,
  analysisSummary,
} from '@test/fakes/brand';
import { testCards } from './history';
import type { BrandProfile } from './start';
import { journey } from './journey';
import {
  ROADMAP_COPY,
  ROADMAP_STATUS_LABELS,
  ROADMAP_STEP_IDS,
  type RoadmapInputs,
  latestArchetypeTake,
  primaryArchetype,
  roadmap,
  roadmapAnalyses,
  roadmapTests,
} from './roadmap';
import type { BrandStage } from './stages';

const at = (stage: BrandStage): BrandProfile => ({ ...PROFILE, stage });
const NOTHING: RoadmapInputs = { cards: null, analyses: null, primary: null };
const statuses = (of: ReturnType<typeof roadmap>) => of.steps.map((step) => step.status);

describe('the brand roadmap (#565)', () => {
  it('has the eight steps in the issue’s order, numbered 1 to 8, each with what it gives and how long it takes', () => {
    const map = roadmap(journey(null), NOTHING);
    expect(map.steps.map((step) => step.id)).toEqual([...ROADMAP_STEP_IDS]);
    expect(map.steps.map((step) => step.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const step of map.steps) {
      expect(step.title, step.id).not.toBe('');
      expect(step.gives, step.id).toMatch(/\.$/);
      // Every step to take says how long it takes; what comes next isn't one.
      if (step.id !== 'content') expect(step.time, step.id).toMatch(/\S/);
    }
    expect(map.steps.map((step) => step.title)).toEqual([
      'Your goal and consent',
      'Four tests',
      'The interview with the brand AI',
      'Your analyses',
      'Your 20-section brand book',
      'Your visual identity: colour palette and fonts',
      'Your goals and 90-day plan',
      'Coming next: content help on LinkedIn and X',
    ]);
  });

  it('starts a person who never started at step 1, now, with every later step next and content help not open', () => {
    const map = roadmap(journey(null), NOTHING);
    expect(map.started).toBe(false);
    expect(map.complete).toBe(false);
    expect(statuses(map)).toEqual(['now', 'next', 'next', 'next', 'next', 'next', 'next', 'not_open']);
    expect(map.nowNumber).toBe(1);
    expect(map.now).toMatchObject({ step: 'start', label: 'Start your brand book', href: '/brand/start' });
    // Nothing after the step to do now is a link yet.
    expect(map.steps.map((step) => step.href)).toEqual(['/brand/start', null, null, null, null, null, null, null]);
    expect(map.glance).toBeNull();
  });

  it('follows the stored stage: done, now, then next, with one button for the step to do now', () => {
    const cases: [BrandStage, number, string][] = [
      ['started', 2, 'Take your tests'],
      ['testing', 2, 'Continue your tests'],
      ['tested', 3, 'Start your interview'],
      ['interviewed', 4, 'See your analyses'],
      ['analysed', 5, 'Make your brand book'],
    ];
    for (const [stage, number, label] of cases) {
      const map = roadmap(journey(at(stage)), NOTHING);
      expect(map.nowNumber, stage).toBe(number);
      expect(map.now.label, stage).toBe(label);
      expect(
        map.steps.filter((step) => step.status === 'now'),
        stage,
      ).toHaveLength(1);
      expect(
        map.steps.slice(0, number - 1).every((step) => step.status === 'done'),
        stage,
      ).toBe(true);
      expect(
        map.steps.slice(number, 7).every((step) => step.status === 'next'),
        stage,
      ).toBe(true);
    }
  });

  it('shows the two milestones as what the book will give until it is ready, with no link', () => {
    const map = roadmap(journey(at('analysed')), NOTHING);
    for (const id of ['visual', 'plan'] as const) {
      const step = map.steps.find((one) => one.id === id);
      expect(step).toMatchObject({ status: 'next', href: null, links: [], milestone: true });
      expect(step?.time).toBe('Part of your brand book');
    }
  });

  it('once the book is ready: every step done, the milestones linking the book’s sections, and the glance', () => {
    const map = roadmap(journey(at('book_ready')), {
      cards: testCards(ACTIVE, ALL_TAKEN),
      analyses: [analysisSummary('archetype'), analysisSummary('personality'), analysisSummary('professional')],
      primary: { name: 'The Fox', description: 'Quick and curious.' },
    });
    expect(map.complete).toBe(true);
    expect(map.nowNumber).toBeNull();
    expect(statuses(map)).toEqual(['done', 'done', 'done', 'done', 'done', 'done', 'done', 'not_open']);
    expect(map.now).toMatchObject({ label: 'Open your brand book', href: '/brand/book' });
    expect(map.steps.find((step) => step.id === 'visual')).toMatchObject({
      href: '/brand/book#section-visual',
      links: [{ label: 'See your visual identity', href: '/brand/book#section-visual' }],
    });
    expect(map.steps.find((step) => step.id === 'plan')).toMatchObject({
      href: '/brand/book#section-plan-90',
      links: [{ label: 'See your 90-day plan', href: '/brand/book#section-plan-90' }],
    });
    expect(map.glance).toEqual({
      primary: { name: 'The Fox', description: 'Quick and curious.' },
      archetypeAnalysis: `/brand/analyses/${ANALYSES.archetype}`,
      visual: '/brand/book#section-visual',
      plan: '/brand/book#section-plan-90',
      book: '/brand/book',
    });
  });

  it('keeps the glance when the archetype or the analyses couldn’t be read, without them', () => {
    const map = roadmap(journey(at('book_edited')), NOTHING);
    expect(map.glance).toMatchObject({ primary: null, archetypeAnalysis: null, book: '/brand/book' });
  });

  it('never opens content help: not open at every stage, with no link and no button', () => {
    for (const stage of ['signed_up', 'tested', 'book_ready', 'book_edited'] as const) {
      const step = roadmap(journey(at(stage)), NOTHING).steps.find((one) => one.id === 'content');
      expect(step, stage).toMatchObject({ status: 'not_open', href: null, links: [], time: null });
    }
    expect(ROADMAP_COPY.content.gives).toContain('isn’t open yet');
  });

  it('asks a person whose consent changed to agree again, at step 1, while their tests stay done', () => {
    const changed = { ...at('tested'), consentVersion: 'brand-2020-01-01' };
    const map = roadmap(journey(changed), { ...NOTHING, cards: testCards(ACTIVE, ALL_TAKEN) });
    expect(map.nowNumber).toBe(1);
    expect(map.now.label).toBe('Review and agree again');
    const tests = map.steps.find((step) => step.id === 'tests')?.tests ?? [];
    expect(tests.map((test) => test.state)).toEqual(['done', 'done', 'done', 'done']);
    // A retake needs the current consent first.
    expect(tests.some((test) => test.retake)).toBe(false);
  });

  it('never presents a later step whose page this build lacks as open', () => {
    const built = { interview: true, analyses: false, book: false, coach: true };
    const map = roadmap(journey(at('testing'), built), NOTHING);
    expect(statuses(map).slice(0, 5)).toEqual(['done', 'now', 'next', 'not_open', 'not_open']);
  });

  it('says every status in the person’s words', () => {
    expect(ROADMAP_STATUS_LABELS).toEqual({ done: 'Done', now: 'Now', next: 'Next', not_open: 'Not open yet' });
  });

  it('never presents a step that isn’t open as now', () => {
    for (const stage of ['signed_up', 'started', 'testing', 'tested', 'interviewed', 'analysed', 'book_ready'] as const)
      expect(roadmap(journey(at(stage)), NOTHING).steps.find((s) => s.status === 'now')?.id ?? 'none', stage).not.toBe(
        'content',
      );
  });
});

describe('the four tests as sub-steps (#565)', () => {
  it('lists the four tests in order, by their short names, even before any is read or taken', () => {
    const tests = roadmapTests([], true);
    expect(tests.map((test) => [test.key, test.name, test.state])).toEqual([
      ['archetypes', 'Archetypes', 'not_started'],
      ['big-five', 'Personality (Big Five)', 'not_started'],
      ['values', 'Values', 'not_started'],
      ['professional', 'Professional', 'not_started'],
    ]);
    expect(tests.every((test) => !test.retake && test.results === null && test.resume === null)).toBe(true);
  });

  it('shows a retake in progress with its progress, and the latest result, but no retake while one is open', () => {
    const [archetypes, , , professional] = roadmapTests(testCards(ACTIVE, RECORDS), true);
    expect(archetypes).toMatchObject({
      state: 'in_progress',
      progress: { answered: 3, total: 12 },
      resume: `/brand/tests/${OPEN_SESSION.id}`,
      results: `/brand/tests/${DONE_SESSION.id}/results`,
      doneAt: DONE_SESSION.completedAt,
      retake: false,
    });
    expect(professional).toMatchObject({
      state: 'in_progress',
      progress: { answered: 1, total: 3 },
      resume: `/brand/tests/${QUESTIONS_SESSION.id}`,
      results: null,
    });
  });

  it('offers a retake of a finished test only with the current consent', () => {
    const cards = testCards(ACTIVE, ALL_TAKEN);
    expect(roadmapTests(cards, true).map((test) => test.retake)).toEqual([true, true, true, true]);
    expect(roadmapTests(cards, false).map((test) => test.retake)).toEqual([false, false, false, false]);
  });

  it('leaves the sub-steps out when the tests couldn’t be read, rather than showing them all as not started', () => {
    const map = roadmap(journey(at('testing')), NOTHING);
    expect(map.steps.find((step) => step.id === 'tests')?.tests).toBeNull();
    const read = roadmap(journey(at('testing')), { ...NOTHING, cards: testCards(ACTIVE, RECORDS) });
    expect(read.steps.find((step) => step.id === 'tests')?.tests).toHaveLength(4);
    expect(read.steps.filter((step) => step.tests !== null).map((step) => step.id)).toEqual(['tests']);
  });
});

describe('the three analyses as sub-steps (#565)', () => {
  it('lists the three, each made or not, the newest of a kind linked', () => {
    const older = analysisSummary('archetype', { id: ANALYSES.older, createdAt: '2026-11-30T09:00:00Z' });
    expect(roadmapAnalyses([older, analysisSummary('archetype'), analysisSummary('professional')])).toEqual([
      { kind: 'archetype', name: 'Archetype analysis', href: `/brand/analyses/${ANALYSES.archetype}` },
      { kind: 'personality', name: 'Personality analysis', href: null },
      { kind: 'professional', name: 'Professional analysis', href: `/brand/analyses/${ANALYSES.professional}` },
    ]);
  });

  it('are only on step 4, and left out when they couldn’t be read', () => {
    const map = roadmap(journey(at('analysed')), { ...NOTHING, analyses: [] });
    expect(map.steps.filter((step) => step.analyses !== null).map((step) => step.id)).toEqual(['analyses']);
    expect(roadmap(journey(at('analysed')), NOTHING).steps.find((s) => s.id === 'analyses')?.analyses).toBeNull();
  });
});

describe('the primary archetype (#565)', () => {
  it('names the primary of a finished archetype take, from the test as taken', () => {
    expect(primaryArchetype(DONE_SESSION)).toEqual({ name: 'The Fox', description: 'Quick and curious.' });
  });

  it('is none for a take in progress, another test, a primary the test doesn’t have, or no take', () => {
    expect(primaryArchetype(OPEN_SESSION)).toBeNull();
    expect(primaryArchetype(QUESTIONS_SESSION)).toBeNull();
    expect(primaryArchetype({ ...DONE_SESSION, scores: { dimensions: {}, primary: 'lynx' } })).toBeNull();
    expect(primaryArchetype(null)).toBeNull();
  });

  it('is read from the latest finished archetype take', () => {
    expect(latestArchetypeTake(testCards(ACTIVE, RECORDS))).toBe(SESSIONS.second);
    expect(latestArchetypeTake(testCards(ACTIVE, []))).toBeNull();
    expect(latestArchetypeTake(null)).toBeNull();
  });
});
