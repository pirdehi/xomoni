// Your journey's map (#736): the roadmap (`roadmap.ts`) as the stops of the chart the founder chose on 2026-12-14, the
// archipelago on a computer and the pocket atlas of cards on a phone. Eleven stops: the start, the four tests one by one,
// the interview, the analyses, the brand book, its visual identity and its 90-day plan, and content help, which isn't
// open. The traveller stands at the next stop, the first one not done, so the map shows where the person is going; a
// stop done out of order is sealed where it is. Once the book is ready the traveller rests at the last stop open and
// every stop but content help is sealed. Where the traveller was when the person last saw the map (`JourneyPosition`,
// kept in their browser) decides what moves when they come back: forward, the road from there; back (a retake, a new
// consent), a quiet change. The map is the four tests' for now; on the five tests (#635) there is no map yet and the
// roadmap's list stands alone. Pure.
import { type Roadmap, type RoadmapStep, type RoadmapTest } from './roadmap';

/** How many stops the map has: 0, the start, to 10, content help. */
export const JOURNEY_STOP_COUNT = 11;

/** The last stop the traveller can reach: the 90-day plan. Content help (10) stays in the fog. */
export const LAST_OPEN_STOP = 9;

/** How many stops count as the road ahead of the start, as *2 of 10 stops behind you* says it. */
export const JOURNEY_ROAD_STOPS = 10;

/** Where a person is with a stop, as the map draws it. */
export type JourneyStopStatus = 'done' | 'here' | 'ahead' | 'closed';

/** Each status in the person's words, as a card's chip and the list say it. */
export const JOURNEY_STATUS_LABELS: Readonly<Record<JourneyStopStatus, string>> = {
  done: 'Done',
  here: 'You are here',
  ahead: 'Ahead',
  closed: 'Not open yet',
};

/** One stop of the map. */
export interface JourneyStop {
  /** 0 (the start) to 10 (content help). */
  readonly index: number;
  /** *Start* or *Stop 3*: how the map numbers it. */
  readonly label: string;
  /** Its full title, as a card says it: *Values test*. */
  readonly title: string;
  /** A short name for the chart and the strip: *Values*. */
  readonly short: string;
  /** One line under the title: how long it takes, or how far the person is with it. */
  readonly detail: string | null;
  readonly status: JourneyStopStatus;
  /** Its page, once the stop is done or the one to do now and the page exists; null otherwise, never a dead link. */
  readonly href: string | null;
}

/**
 * Where the traveller is: what moves when the person comes back. `at` is the stop the traveller stands at, `done` the
 * stops sealed, in order, and `progress` how far into the stop's test the person is (0 to 1), while one is going on.
 */
export interface JourneyPosition {
  readonly at: number;
  readonly done: readonly number[];
  readonly progress: number | null;
}

/** The note beside the traveller: where they are, what this stop is, and the one button. */
export interface JourneyNote {
  /** *Stop 3 of 10*, *Stop 1 of 10 · in progress*, *The start*. */
  readonly eyebrow: string;
  readonly title: string;
  readonly text: string;
  /** The one primary button; null while the step's page isn't in this build. */
  readonly action: { readonly label: string; readonly href: string } | null;
  /** What the note says instead of a button while the page isn't open (*Soon*). */
  readonly soon: string | null;
}

/** The map: every stop, where the traveller is, the note, and how much of the road is behind. */
export interface JourneyMap {
  readonly stops: readonly JourneyStop[];
  readonly position: JourneyPosition;
  readonly note: JourneyNote;
  /** Stops 1 to 10 done, for *N of 10 stops behind you*. */
  readonly behind: number;
  /** Whether the brand book is ready. */
  readonly complete: boolean;
}

/** The position of a new account: at the start, nothing done. */
export const JOURNEY_START: JourneyPosition = { at: 0, done: [], progress: null };

interface StopCopy {
  readonly title: string;
  readonly short: string;
  readonly detail: string | null;
}

/** Each stop but the tests: its words. The tests' come from the person's tests (`testStop`). */
const STOP_COPY: Readonly<
  Record<'start' | 'interview' | 'analyses' | 'book' | 'visual' | 'plan' | 'content', StopCopy>
> = {
  start: { title: 'Your goal and consent', short: 'Start', detail: 'About 2 minutes' },
  interview: {
    title: 'Interview with the brand AI',
    short: 'Interview',
    detail: 'Five to eight questions · about 10 min',
  },
  analyses: { title: 'Your three analyses', short: 'Analyses', detail: 'Up to a minute each to make' },
  book: { title: 'Your 20-section brand book', short: 'Brand book', detail: 'A few minutes to make' },
  visual: { title: 'Your visual identity', short: 'Visual identity', detail: 'Colours and fonts, in your book' },
  plan: { title: 'Your goals and 90-day plan', short: '90-day plan', detail: 'Step by step, in your book' },
  content: { title: 'Content help on LinkedIn and X', short: 'Content help', detail: 'Not open yet' },
};

/** The roadmap's step behind each stop but the tests (1 to 4), by index. */
const STOP_IDS: Readonly<Partial<Record<number, keyof typeof STOP_COPY>>> = {
  0: 'start',
  5: 'interview',
  6: 'analyses',
  7: 'book',
  8: 'visual',
  9: 'plan',
  10: 'content',
};

/** The four tests' titles and short names on the map, in the order they are taken (stops 1 to 4). */
const TEST_COPY: readonly { readonly title: string; readonly short: string }[] = [
  { title: 'Archetypes test', short: 'Archetypes' },
  { title: 'Personality test (Big Five)', short: 'Personality' },
  { title: 'Values test', short: 'Values' },
  { title: 'Professional profile', short: 'Professional' },
];

/** What a test's line says: how far a take in progress is, when it was done, else how many items it has. */
function testDetail(test: RoadmapTest | undefined): string | null {
  if (!test) return null;
  if (test.state === 'in_progress' && test.progress)
    return `${String(test.progress.answered)} of ${String(test.progress.total)} answered`;
  if (test.state === 'in_progress') return 'In progress';
  if (test.items === null) return null;
  return `${String(test.items)} ${test.kind === 'likert' ? 'statements' : 'questions'}`;
}

/** The stop's page when the person may go there: done or the one to do now. */
function hrefOf(status: JourneyStopStatus, href: string | null): string | null {
  return status === 'done' || status === 'here' ? href : null;
}

/**
 * The map of `roadmap`, or null on the five tests (#635), which have no map yet. Stops 1 to 4 are the four tests,
 * each done when its latest take is finished or when the tests step is, so a test done out of order is sealed in its
 * place; the traveller stands at the first stop not done, and once the book is ready at the 90-day plan.
 */
export function journeyMap(roadmap: Roadmap): JourneyMap | null {
  if (roadmap.testSet !== 'four') return null;
  const step = (id: RoadmapStep['id']): RoadmapStep | undefined => roadmap.steps.find((one) => one.id === id);
  const isDone = (id: RoadmapStep['id']) => step(id)?.status === 'done';
  const testsStep = step('tests');
  const tests = testsStep?.tests ?? null;
  const testsDone = isDone('tests');

  const doneAt: boolean[] = [
    isDone('start'),
    ...TEST_COPY.map((_, i) => testsDone || tests?.[i]?.state === 'done'),
    isDone('interview'),
    isDone('analyses'),
    roadmap.complete,
    roadmap.complete,
    roadmap.complete,
    false,
  ];
  const firstOpen = doneAt.findIndex((done, i) => !done && i <= LAST_OPEN_STOP);
  const at = firstOpen === -1 ? LAST_OPEN_STOP : firstOpen;
  const done = doneAt.flatMap((sealed, i) => (sealed ? [i] : []));
  const testHere = at >= 1 && at <= 4 ? tests?.[at - 1] : undefined;
  const progress =
    testHere?.state === 'in_progress' && testHere.progress && testHere.progress.total > 0
      ? Math.min(1, testHere.progress.answered / testHere.progress.total)
      : null;

  const statusOf = (i: number): JourneyStopStatus => {
    if (i === JOURNEY_STOP_COUNT - 1) return 'closed';
    if (doneAt[i]) return 'done';
    return i === at ? 'here' : 'ahead';
  };
  const copyOf = (i: number): StopCopy & { href: string | null } => {
    if (i >= 1 && i <= 4) {
      const test = tests?.[i - 1];
      const names = TEST_COPY[i - 1] ?? { title: 'Test', short: 'Test' };
      return { ...names, detail: testDetail(test), href: test?.resume ?? test?.results ?? testsStep?.href ?? null };
    }
    const id = STOP_IDS[i] ?? 'content';
    return { ...STOP_COPY[id], href: step(id)?.href ?? null };
  };
  const stops: JourneyStop[] = Array.from({ length: JOURNEY_STOP_COUNT }, (_, i) => {
    const copy = copyOf(i);
    const status = statusOf(i);
    return {
      index: i,
      label: i === 0 ? 'Start' : `Stop ${String(i)}`,
      title: copy.title,
      short: copy.short,
      detail: copy.detail,
      status,
      href: hrefOf(status, copy.href),
    };
  });

  return {
    stops,
    position: { at, done, progress },
    note: noteOf(roadmap, stops, at, testHere),
    behind: done.filter((i) => i >= 1).length,
    complete: roadmap.complete,
  };
}

/** The note for the traveller's stop: the roadmap's one button, said for this stop. */
function noteOf(
  roadmap: Roadmap,
  stops: readonly JourneyStop[],
  at: number,
  test: RoadmapTest | undefined,
): JourneyNote {
  const stop = stops[at];
  const action = roadmap.now.href ? { label: roadmap.now.label, href: test?.resume ?? roadmap.now.href } : null;
  const soon = action ? null : `${roadmap.now.label}: opens soon.`;
  if (roadmap.complete)
    return {
      eyebrow: `Stop ${String(LAST_OPEN_STOP)} of ${String(JOURNEY_ROAD_STOPS)} · the road so far`,
      title: 'Your brand book is ready',
      text: 'Your visual identity and 90-day plan are in it. Content help on LinkedIn and X opens next.',
      action,
      soon,
    };
  if (at === 0)
    return {
      eyebrow: 'The start',
      title: stop?.title ?? STOP_COPY.start.title,
      text: 'Say what you want your brand to do for you and what you do, and agree to how your answers are used. About 2 minutes.',
      action,
      soon,
    };
  const inProgress = test?.state === 'in_progress';
  const eyebrow = `Stop ${String(at)} of ${String(JOURNEY_ROAD_STOPS)}${inProgress ? ' · in progress' : ''}`;
  if (test) {
    const text = inProgress
      ? test.progress
        ? `${String(test.progress.answered)} of ${String(test.progress.total)} answered. Pick up where you stopped: every answer is saved.`
        : 'Pick up where you stopped: every answer is saved.'
      : `${stop?.detail ? `${stop.detail}. ` : ''}Every answer is saved as you give it.`;
    return { eyebrow, title: stop?.title ?? 'Your tests', text, action, soon };
  }
  return { eyebrow, title: stop?.title ?? '', text: roadmap.now.note, action, soon };
}

/**
 * The cookie that keeps where the traveller was last seen, in this browser, so the server draws the start of the move
 * and nothing flashes: the position only, nothing about the person. First party, read on `/journey` only.
 */
export const JOURNEY_SEEN_COOKIE = 'xomoni_journey_seen';

/**
 * How a position is kept: `v1_<at>_<done, dash separated, or x>_<progress in thousandths, or n>`, in the characters a
 * cookie's value may hold.
 */
export function positionKey(position: JourneyPosition): string {
  const done = position.done.length > 0 ? position.done.join('-') : 'x';
  const progress = position.progress === null ? 'n' : String(Math.round(position.progress * 1000));
  return `v1_${String(position.at)}_${done}_${progress}`;
}

/** A kept position read back; null for anything that isn't one this build writes, so a bad value is never trusted. */
export function parsePosition(value: string | null | undefined): JourneyPosition | null {
  if (!value) return null;
  const match = /^v1_(\d{1,2})_(x|\d{1,2}(?:-\d{1,2}){0,10})_(n|\d{1,4})$/.exec(value);
  if (!match) return null;
  const at = Number(match[1]);
  const done = match[2] === 'x' ? [] : (match[2] ?? '').split('-').map(Number);
  const inRange = (i: number) => i >= 0 && i <= LAST_OPEN_STOP;
  if (!inRange(at) || !done.every(inRange)) return null;
  if (done.some((i, k) => k > 0 && i <= (done[k - 1] ?? -1))) return null;
  const thousandths = match[3] === 'n' ? null : Number(match[3]);
  if (thousandths !== null && thousandths > 1000) return null;
  return { at, done, progress: thousandths === null ? null : thousandths / 1000 };
}

/** Whether two positions draw the same map. */
export function samePosition(a: JourneyPosition, b: JourneyPosition): boolean {
  return positionKey(a) === positionKey(b);
}

/**
 * What moves when the map opens, from where the traveller was last seen (`seen`, null on a first visit in this browser)
 * to where they are (`now`): nothing when nothing changed or on a new account's first visit; the whole road from the
 * start on any other first visit; forward when nothing sealed was lost and the traveller didn't go back; else back, a
 * quiet change.
 */
export function journeyMotion(
  seen: JourneyPosition | null,
  now: JourneyPosition,
): { readonly from: JourneyPosition; readonly direction: 'forward' | 'back' } | null {
  const from = seen ?? JOURNEY_START;
  if (samePosition(from, now)) return null;
  const kept = from.done.every((i) => now.done.includes(i));
  const further = now.at > from.at || now.done.length > from.done.length;
  const sameStopOn = now.at === from.at && (now.progress ?? 0) >= (from.progress ?? 0);
  const forward = kept && (further || sameStopOn);
  return { from, direction: forward ? 'forward' : 'back' };
}
