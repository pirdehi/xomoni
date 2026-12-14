import { describe, expect, it } from 'vitest';
import { ACTIVE, ALL_TAKEN, PROFILE, RECORDS } from '@test/fakes/brand';
import { testCards } from './history';
import { FOUR_TESTS, journey } from './journey';
import {
  JOURNEY_SEEN_COOKIE,
  JOURNEY_START,
  JOURNEY_STATUS_LABELS,
  JOURNEY_STOP_COUNT,
  type JourneyPosition,
  journeyMap,
  journeyMotion,
  parsePosition,
  positionKey,
  samePosition,
} from './journey-map';
import { type RoadmapInputs, roadmap } from './roadmap';
import type { TestRecord } from './history';
import type { BrandStage } from './stages';
import type { BrandProfile } from './start';

const at = (stage: BrandStage): BrandProfile => ({ ...PROFILE, stage });
const NOTHING: RoadmapInputs = { cards: null, analyses: null, primary: null };

/** A finished take of `key`, for a test done out of order. */
const done = (key: string, id: string): TestRecord => ({
  id,
  key,
  version: 1,
  status: 'completed',
  startedAt: '2026-12-01T10:00:00Z',
  completedAt: '2026-12-01T10:20:00Z',
  scores: { dimensions: {} },
  progress: null,
});

/** The map of a person at `stage` with `records` as their takes. */
function mapOf(stage: BrandStage | null, records: readonly TestRecord[] | null = null) {
  const cards = records ? testCards(ACTIVE, [...records]) : null;
  const of = journey(stage === null ? null : at(stage), undefined, FOUR_TESTS);
  const map = journeyMap(roadmap(of, { ...NOTHING, cards }));
  if (!map) throw new Error('The four tests have a map.');
  return map;
}

const statuses = (map: ReturnType<typeof mapOf>) => map.stops.map((stop) => stop.status);

describe('Your journey’s map (#736)', () => {
  it('has eleven stops, the start, the four tests, the interview, the analyses, the book, its two parts and content help', () => {
    const map = mapOf(null);
    expect(map.stops).toHaveLength(JOURNEY_STOP_COUNT);
    expect(map.stops.map((stop) => stop.short)).toEqual([
      'Start',
      'Archetypes',
      'Personality',
      'Values',
      'Professional',
      'Interview',
      'Analyses',
      'Brand book',
      'Visual identity',
      '90-day plan',
      'Content help',
    ]);
    expect(map.stops.map((stop) => stop.label)).toEqual([
      'Start',
      ...Array.from({ length: 10 }, (_, i) => `Stop ${String(i + 1)}`),
    ]);
  });

  it('puts a new account’s traveller at the start, with every stop ahead and content help not open', () => {
    const map = mapOf(null);
    expect(map.position).toEqual(JOURNEY_START);
    expect(statuses(map)).toEqual(['here', ...Array<string>(9).fill('ahead'), 'closed']);
    expect(map.behind).toBe(0);
    expect(map.note).toMatchObject({
      eyebrow: 'The start',
      title: 'Your goal and consent',
      action: { label: 'Start your brand book', href: '/brand/start' },
      soon: null,
    });
    // Only the stop to do now leads anywhere yet.
    expect(map.stops.map((stop) => stop.href)).toEqual(['/brand/start', ...Array<null>(10).fill(null)]);
  });

  it('stands the traveller at the next stop, the first not done, once the goal is given', () => {
    const map = mapOf('started', []);
    expect(map.position).toEqual({ at: 1, done: [0], progress: null });
    expect(map.note.eyebrow).toBe('Stop 1 of 10');
    expect(map.note.title).toBe('Archetypes test');
    expect(map.stops[1]?.detail).toBe('12 statements');
    expect(map.stops[4]?.detail).toBe('5 questions');
  });

  it('shows a test in progress on its stop: how far, the in-progress eyebrow, and the take to pick up', () => {
    const map = mapOf('testing', RECORDS);
    expect(map.position).toEqual({ at: 1, done: [0], progress: 0.25 });
    expect(map.note.eyebrow).toBe('Stop 1 of 10 · in progress');
    expect(map.note.text).toBe('3 of 12 answered. Pick up where you stopped: every answer is saved.');
    expect(map.note.action?.href).toMatch(/^\/brand\/tests\/[0-9a-f-]+$/);
    expect(map.stops[1]?.detail).toBe('3 of 12 answered');
  });

  it('seals a test done out of order in its place, and keeps the traveller at the first test still open', () => {
    const map = mapOf('testing', [
      done('archetypes', '00000000-0000-4000-a000-0000000000a1'),
      done('values', '00000000-0000-4000-a000-0000000000a3'),
    ]);
    expect(map.position).toEqual({ at: 2, done: [0, 1, 3], progress: null });
    expect(statuses(map).slice(0, 5)).toEqual(['done', 'done', 'here', 'done', 'ahead']);
    expect(map.behind).toBe(2);
  });

  it('seals all four tests once the tests step is done, and moves on to the interview', () => {
    const map = mapOf('tested', ALL_TAKEN);
    expect(map.position).toEqual({ at: 5, done: [0, 1, 2, 3, 4], progress: null });
    expect(map.note).toMatchObject({ eyebrow: 'Stop 5 of 10', title: 'Interview with the brand AI' });
    expect(map.note.action).toEqual({ label: 'Start your interview', href: '/brand/interview' });
  });

  it('seals the book and its two parts together, and rests the traveller at the 90-day plan once it is ready', () => {
    const map = mapOf('book_ready', ALL_TAKEN);
    expect(map.complete).toBe(true);
    expect(map.position).toEqual({ at: 9, done: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], progress: null });
    expect(statuses(map)).toEqual([...Array<string>(10).fill('done'), 'closed']);
    expect(map.behind).toBe(9);
    expect(map.note.title).toBe('Your brand book is ready');
    expect(map.note.action?.label).toBe('Open your brand book');
  });

  it('has no map on the five tests, which have no island for their fifth test yet', () => {
    const of = journey(at('started'), undefined, { five: true, fiveDone: false });
    expect(journeyMap(roadmap(of, NOTHING))).toBeNull();
  });

  it('names every status in the person’s words', () => {
    expect(JOURNEY_STATUS_LABELS).toEqual({
      done: 'Done',
      here: 'You are here',
      ahead: 'Ahead',
      closed: 'Not open yet',
    });
  });

  it('says *opens soon* instead of a button while the step’s page isn’t in this build', () => {
    const of = journey(at('tested'), { interview: false, analyses: true, book: true, coach: true }, FOUR_TESTS);
    const map = journeyMap(roadmap(of, NOTHING));
    expect(map?.note.action).toBeNull();
    expect(map?.note.soon).toMatch(/opens soon\.$/);
  });
});

describe('the position kept in the browser (#736)', () => {
  const positions: JourneyPosition[] = [
    JOURNEY_START,
    { at: 1, done: [0], progress: 0.5 },
    { at: 2, done: [0, 1, 3], progress: null },
    { at: 9, done: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], progress: null },
  ];

  it('is written in a cookie’s characters and read back the same', () => {
    expect(JOURNEY_SEEN_COOKIE).toMatch(/^[a-z_]+$/);
    for (const position of positions) {
      const key = positionKey(position);
      expect(key).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(parsePosition(key)).toEqual(position);
    }
    expect(positionKey({ at: 2, done: [0, 1], progress: 0.333 })).toBe('v1_2_0-1_333');
  });

  it('refuses anything this build doesn’t write, so a forged cookie never moves the map', () => {
    for (const bad of [
      null,
      undefined,
      '',
      'v2_1_0_n',
      'v1_10_0_n',
      'v1_1_0-10_n',
      'v1_3_2-1_n',
      'v1_3_1-1_n',
      'v1_1_0_1001',
      'v1_1__n',
      'v1_1_0_n;path=/',
      '<script>',
    ])
      expect(parsePosition(bad), String(bad)).toBeNull();
  });

  it('compares two positions by what they draw', () => {
    expect(samePosition({ at: 1, done: [0], progress: null }, { at: 1, done: [0], progress: null })).toBe(true);
    expect(samePosition({ at: 1, done: [0], progress: null }, { at: 1, done: [0], progress: 0.1 })).toBe(false);
  });
});

describe('what moves when the map opens (#736)', () => {
  const t1: JourneyPosition = { at: 2, done: [0, 1], progress: null };
  const t2: JourneyPosition = { at: 3, done: [0, 1, 2], progress: null };

  it('moves nothing when nothing changed, or on a new account’s first visit', () => {
    expect(journeyMotion(t2, t2)).toBeNull();
    expect(journeyMotion(null, JOURNEY_START)).toBeNull();
  });

  it('plays the whole road from the start on any other first visit', () => {
    expect(journeyMotion(null, t2)).toEqual({ from: JOURNEY_START, direction: 'forward' });
  });

  it('moves forward from where the traveller was last seen', () => {
    expect(journeyMotion(t1, t2)).toEqual({ from: t1, direction: 'forward' });
    // A test done out of order: the traveller stays, a seal lands further on.
    expect(journeyMotion(t1, { at: 2, done: [0, 1, 3], progress: null })?.direction).toBe('forward');
    // Further into the same test.
    expect(journeyMotion({ at: 1, done: [0], progress: 0.25 }, { at: 1, done: [0], progress: 0.5 })?.direction).toBe(
      'forward',
    );
  });

  it('goes back quietly when a seal was lost or the traveller went back', () => {
    expect(journeyMotion(t2, t1)).toEqual({ from: t2, direction: 'back' });
    expect(journeyMotion({ at: 1, done: [0], progress: 0.5 }, { at: 1, done: [0], progress: 0.25 })?.direction).toBe(
      'back',
    );
    expect(journeyMotion(t2, JOURNEY_START)?.direction).toBe('back');
  });
});
