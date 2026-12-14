// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JourneyMap, JourneyNote, JourneyPosition, JourneyStopStatus } from '../domain/journey-map';
import { JourneyChart, chartKey, chartLabel, chartPositionOf, noteOfPosition } from './journey-chart';
import { journeyChartLayers } from './journey-chart-layers';
import { MOTION, arcOffset, restShip, restTraveller } from './journey-chart-motion';
import { JOURNEY_WIDE_QUERY, REDUCED_MOTION_QUERY } from './journey-view';

const ART = journeyChartLayers();

/** Each stop's title, short name and line, as the map gives them. */
const COPY: readonly (readonly [string, string, string])[] = [
  ['Your goal and consent', 'Start', 'About 2 minutes'],
  ['Archetypes test', 'Archetypes', '48 statements'],
  ['Personality test (Big Five)', 'Personality', '50 statements'],
  ['Values test', 'Values', '30 statements'],
  ['Professional profile', 'Professional', '18 questions'],
  ['Interview with the brand AI', 'Interview', 'Five to eight questions · about 10 min'],
  ['Your three analyses', 'Analyses', 'Up to a minute each to make'],
  ['Your 20-section brand book', 'Brand book', 'A few minutes to make'],
  ['Your visual identity', 'Visual identity', 'Colours and fonts, in your book'],
  ['Your goals and 90-day plan', '90-day plan', 'Step by step, in your book'],
  ['Content help on LinkedIn and X', 'Content help', 'Not open yet'],
];

/** The board's stages, as positions. */
const AT = {
  new: { at: 0, done: [], progress: null },
  t1half: { at: 1, done: [0], progress: 0.5 },
  t1: { at: 2, done: [0, 1], progress: null },
  t2: { at: 3, done: [0, 1, 2], progress: null },
  skip: { at: 2, done: [0, 1, 3], progress: null },
  book: { at: 9, done: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], progress: null },
} satisfies Record<string, JourneyPosition>;

/** The map of a person at `position`, with its note (a button to `/brand/tests` unless told otherwise). */
function mapAt(position: JourneyPosition, note: Partial<JourneyNote> = {}, detail?: string): JourneyMap {
  const complete = position.done.includes(9);
  const statusOf = (i: number): JourneyStopStatus =>
    i === 10 ? 'closed' : position.done.includes(i) ? 'done' : i === position.at ? 'here' : 'ahead';
  const stops = COPY.map(([title, short, line], index) => ({
    index,
    label: index === 0 ? 'Start' : `Stop ${String(index)}`,
    title,
    short,
    detail: index === position.at && detail ? detail : line,
    status: statusOf(index),
    href: null,
  }));
  return {
    stops,
    position,
    note: {
      eyebrow: position.at === 0 ? 'The start' : `Stop ${String(position.at)} of 10`,
      title: stops[position.at]!.title,
      text: 'Every answer is saved as you give it.',
      action: { label: 'Continue your tests', href: '/brand/tests' },
      soon: null,
      ...note,
    },
    behind: position.done.filter((i) => i >= 1).length,
    complete,
  };
}

const chart = () => document.querySelector<HTMLElement>('[data-journey-chart]')!;
const part = (name: string, stop?: number) =>
  chart().querySelector<HTMLElement | SVGElement>(
    `[data-part="${name}"]${stop === undefined ? '' : `[data-stop="${String(stop)}"]`}`,
  )!;
const shown = (name: string) =>
  [...chart().querySelectorAll<SVGElement>(`[data-part="${name}"][data-stop]`)]
    .filter((el) => el.style.opacity === '1')
    .map((el) => Number(el.getAttribute('data-stop')));

describe('Your journey’s chart, standing still (#736)', () => {
  it('draws a new account at the start: nothing sealed, the ring at the start, the note’s one button', () => {
    render(<JourneyChart map={mapAt(AT.new)} from={null} direction={null} art={ART} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Your journey: 0 of 10 stops behind you; you are at the start, Your goal and consent',
    );
    expect(shown('done')).toEqual([]);
    expect(shown('now')).toEqual([0]);
    expect(shown('band')).toEqual([0]);
    expect(part('trav').style.transform).toBe(restTraveller(0));
    expect(part('ship').style.transform).toBe(restShip(0));
    expect(screen.getByRole('heading', { level: 2, name: 'Your goal and consent' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue your tests' })).toHaveAttribute('href', '/brand/tests');
    expect(screen.getByText('0 of 10 stops behind you')).toBeInTheDocument();
  });

  it('test 2 done: three seals, their washes and flags, the traveller on the quay of stop 3', () => {
    render(<JourneyChart map={mapAt(AT.t2)} from={null} direction={null} art={ART} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Your journey: 2 of 10 stops behind you; you are at stop 3, Values',
    );
    expect(shown('done')).toEqual([0, 1, 2]);
    expect(shown('wash')).toEqual([0, 1, 2]);
    expect(shown('flag')).toEqual([0, 1, 2]);
    expect(shown('ahead')).toEqual([4, 5, 6, 7, 8, 9]);
    expect(shown('now')).toEqual([3]);
    expect(shown('count')).toEqual([2]);
    expect(part('trav').style.transform).toBe(restTraveller(3));
    expect(screen.getByText('2 of 10 stops behind you')).toBeInTheDocument();
  });

  it('a test done out of order is sealed where it is, the traveller waits at the first stop not done', () => {
    render(<JourneyChart map={mapAt(AT.skip)} from={null} direction={null} art={ART} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Your journey: 2 of 10 stops behind you; you are at stop 2, Personality',
    );
    expect(shown('done')).toEqual([0, 1, 3]);
    expect(shown('now')).toEqual([2]);
    expect(shown('ahead')).toEqual([4, 5, 6, 7, 8, 9]);
    expect(part('trav').style.transform).toBe(restTraveller(2));
  });

  it('a test in progress shows as the ring’s arc, and the label says how far', () => {
    const map = mapAt(AT.t1half, { eyebrow: 'Stop 1 of 10 · in progress' }, '24 of 48 answered');
    render(<JourneyChart map={map} from={null} direction={null} art={ART} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Your journey: 0 of 10 stops behind you; you are at stop 1, Archetypes, 24 of 48 answered',
    );
    expect(part('arc', 1).style.strokeDashoffset).toBe(arcOffset(0.5));
    expect(part('arc', 2).style.strokeDashoffset).toBe(arcOffset(0));
    expect(screen.getByText('Stop 1 of 10 · in progress')).toBeInTheDocument();
  });

  it('the brand book ready: every stop to the plan sealed, the cloths coloured, content help in the fog', () => {
    const map = mapAt(AT.book, {
      eyebrow: 'Stop 9 of 10 · the road so far',
      title: 'Your brand book is ready',
      action: { label: 'Open your brand book', href: '/brand/book' },
    });
    render(<JourneyChart map={map} from={null} direction={null} art={ART} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Your journey: 9 of 10 stops behind you; your brand book is ready, and content help opens next',
    );
    expect(shown('done')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(shown('now')).toEqual([]);
    expect(shown('band')).toEqual([9]);
    expect(chart()).toHaveAttribute('data-cloth', '1');
    expect(part('trav').style.transform).toBe(restTraveller(9));
    expect(screen.getByRole('link', { name: 'Open your brand book' })).toHaveAttribute('href', '/brand/book');
  });

  it('says when the step’s page opens instead of a button while it isn’t open', () => {
    const map = mapAt(AT.t2, { action: null, soon: 'Take your tests: opens soon.' });
    render(<JourneyChart map={map} from={null} direction={null} art={ART} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Take your tests: opens soon.')).toBeInTheDocument();
  });

  it('only the chart’s base is a picture for screen readers; its other layers are hidden', () => {
    render(<JourneyChart map={mapAt(AT.t2)} from={null} direction={null} art={ART} />);
    const svgs = [...chart().querySelectorAll(':scope svg[viewBox]')].filter((svg) => !svg.closest('a'));
    expect(svgs.filter((svg) => svg.getAttribute('role') === 'img')).toHaveLength(1);
    for (const svg of svgs.filter((one) => one.getAttribute('role') !== 'img'))
      expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(chart()).toHaveAttribute('data-cloth', '0');
  });

  it('sets the page’s heading beside the counter when given', () => {
    render(<JourneyChart map={mapAt(AT.t2)} from={null} direction={null} art={ART} heading={<h1>Your journey</h1>} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your journey' })).toBeInTheDocument();
  });

  it('draws where the traveller was first, with the old note under the new, hidden and inert', () => {
    // Without the Web Animations API (as in this test's DOM) the chart goes to its end at once.
    const settled = vi.fn();
    render(<JourneyChart map={mapAt(AT.t2)} from={AT.t1} direction="forward" art={ART} onSettled={settled} />);
    const old = part('note-from');
    expect(old).toHaveAttribute('aria-hidden', 'true');
    expect(old).toHaveAttribute('inert');
    expect(old).toHaveTextContent('Personality test (Big Five)');
    expect(old.querySelector('a')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(part('trav').style.transform).toBe(restTraveller(3));
    expect(old.style.visibility).toBe('hidden');
  });
});

describe('the chart without its art', () => {
  it('says how to mount it rather than draw an empty sea', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<JourneyChart map={mapAt(AT.new)} from={null} direction={null} />)).toThrow(
      /WithJourneyChartArt/,
    );
  });
});

describe('the chart’s words and positions', () => {
  it('keeps a position on the chart: the stop within 0 to 9, the seals once each and in order, progress 0 to 1', () => {
    expect(chartPositionOf({ at: 12, done: [3, 1, 1, 11, -1, 2.5], progress: 1.5 })).toEqual({
      at: 9,
      done: [1, 3],
      frac: 1,
    });
    expect(chartPositionOf({ at: -3, done: [], progress: null })).toEqual({ at: 0, done: [], frac: 0 });
    expect(chartPositionOf({ at: Number.NaN, done: [], progress: Number.NaN })).toEqual({ at: 0, done: [], frac: 0 });
    expect(chartPositionOf({ at: 1.4, done: [0], progress: 0.25 })).toEqual({ at: 1, done: [0], frac: 0.25 });
  });

  it('keys a position by what it draws', () => {
    expect(chartKey({ at: 2, done: [0, 1], frac: 0 })).toBe('2|0,1|0');
    expect(chartKey(chartPositionOf(AT.t1))).not.toBe(chartKey(chartPositionOf(AT.skip)));
  });

  it('labels the chart from the map, not from where the move starts', () => {
    expect(chartLabel(mapAt(AT.t1))).toBe('Your journey: 1 of 10 stops behind you; you are at stop 2, Personality');
  });

  it('words the old note from the stop the traveller stood at', () => {
    const map = mapAt(AT.t2);
    expect(noteOfPosition(map, chartPositionOf(AT.new), false)).toEqual({
      eyebrow: 'The start',
      title: 'Your goal and consent',
      text: 'About 2 minutes',
    });
    expect(noteOfPosition(map, chartPositionOf(AT.t1half), true)).toMatchObject({
      eyebrow: 'Stop 1 of 10 · in progress',
      title: 'Archetypes test',
    });
    expect(noteOfPosition(map, chartPositionOf(AT.book), false)).toMatchObject({
      eyebrow: 'Stop 9 of 10 · the road so far',
      title: 'Your brand book is ready',
    });
  });
});

// ---------------------------------------------------------------- moving

interface FakeAnimation {
  readonly part: string;
  readonly keyframes: readonly Keyframe[];
  readonly options: KeyframeAnimationOptions;
  playState: AnimationPlayState;
  readonly finished: Promise<void>;
  readonly pause: () => void;
  readonly play: () => void;
  readonly cancel: ReturnType<typeof vi.fn>;
  readonly finish: () => void;
}

interface FakeMedia {
  matches: boolean;
  readonly media: string;
  readonly listeners: Set<() => void>;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

/** A page with the Web Animations API (each animation waits for the test) and the given screen and motion settings. */
function moving({ wide = true, reduced = false } = {}) {
  const animations: FakeAnimation[] = [];
  const media = new Map<string, FakeMedia>();
  const list = (query: string): FakeMedia => {
    const kept = media.get(query);
    if (kept) return kept;
    const made: FakeMedia = {
      matches: query === JOURNEY_WIDE_QUERY ? wide : query === REDUCED_MOTION_QUERY ? reduced : false,
      media: query,
      listeners: new Set(),
      addEventListener: (_, listener) => made.listeners.add(listener),
      removeEventListener: (_, listener) => made.listeners.delete(listener),
    };
    media.set(query, made);
    return made;
  };
  vi.stubGlobal('matchMedia', list);
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: function animate(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      let resolve: () => void = () => undefined;
      let reject: (reason: unknown) => void = () => undefined;
      const finished = new Promise<void>((yes, no) => {
        resolve = yes;
        reject = no;
      });
      const stop = this.getAttribute('data-stop');
      const animation: FakeAnimation = {
        part: `${this.getAttribute('data-part') ?? ''}${stop === null ? '' : `:${stop}`}`,
        keyframes,
        options,
        playState: 'running',
        finished,
        pause: () => {
          animation.playState = 'paused';
        },
        play: () => {
          animation.playState = 'running';
        },
        cancel: vi.fn(() => {
          if (animation.playState !== 'finished') reject(new DOMException('Cancelled', 'AbortError'));
          animation.playState = 'idle';
        }),
        finish: () => {
          animation.playState = 'finished';
          resolve();
        },
      };
      animations.push(animation);
      return animation;
    },
  });
  const flush = () =>
    act(async () => {
      await new Promise((done) => setTimeout(done, 0));
    });
  return {
    animations,
    /** Flips a media query, as the system would, and tells its listeners. */
    change: (query: string, matches: boolean) => {
      const one = list(query);
      one.matches = matches;
      for (const listener of one.listeners) listener();
    },
    /** Lets every animation started so far finish, and the chart hear of it. */
    finishAll: async () => {
      for (const animation of animations) if (animation.playState !== 'idle') animation.finish();
      await flush();
    },
    flush,
  };
}

function hidden(value: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(value);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Your journey’s chart, moving (round4/MOTION.md)', () => {
  it('a step forward plays the whole choreography, then settles once, writes the end and lets nothing linger', async () => {
    const page = moving();
    const settled = vi.fn();
    const { rerender } = render(
      <JourneyChart map={mapAt(AT.t2)} from={AT.t1} direction="forward" art={ART} onSettled={settled} />,
    );
    const step = [...page.animations];
    expect(step.length).toBeGreaterThan(20);
    const trav = step.find((a) => a.part === 'trav')!;
    // He seals stop 2 where he stands, then sails to stop 3 (not sealed: its ring comes in).
    expect(step.filter((a) => a.part === 'done:2')).toHaveLength(1);
    expect(trav.options.delay).toBe(MOTION.HOLD + MOTION.IMPACT + 300);
    expect(Number(trav.options.duration)).toBeGreaterThan(900);
    expect(step.filter((a) => a.part === 'done:3')).toHaveLength(0);
    expect(step.filter((a) => a.part === 'now:3')).toHaveLength(1);
    // The first frame is where he was; the end is written only when the step ends.
    expect(part('trav').style.transform).toBe(restTraveller(2));
    expect(chart().style.getPropertyValue('will-change')).toBe('contents');
    expect(settled).not.toHaveBeenCalled();

    await page.finishAll();
    expect(settled).toHaveBeenCalledTimes(1);
    expect(part('trav').style.transform).toBe(restTraveller(3));
    expect(part('ship').style.transform).toBe(restShip(3));
    expect(shown('done')).toEqual([0, 1, 2]);
    expect(shown('count')).toEqual([2]);
    expect(part('note-from').style.visibility).toBe('hidden');
    for (const animation of step) expect(animation.cancel).toHaveBeenCalled();

    // Idle life: once, after its rest, 5 s at most, then the fog stays where it drifted.
    const idle = page.animations.slice(step.length);
    expect(idle.map((a) => a.part).sort()).toEqual(['fog', 'glow:3', 'ship']);
    for (const animation of idle) {
      expect(animation.options.delay).toBe(MOTION.IDLE_DELAY);
      expect(Number(animation.options.duration) * (animation.options.iterations ?? 1)).toBeLessThanOrEqual(5000);
    }
    await page.finishAll();
    expect(part('fog').style.transform).toBe('translateX(8.00px)');
    for (const animation of idle) expect(animation.cancel).toHaveBeenCalled();
    expect(chart().style.getPropertyValue('will-change')).toBe('');

    // A new callback, the same place: nothing moves and nothing is reported again.
    const again = vi.fn();
    rerender(<JourneyChart map={mapAt(AT.t2)} from={AT.t1} direction="forward" art={ART} onSettled={again} />);
    await page.flush();
    expect(page.animations).toHaveLength(step.length + idle.length);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(again).not.toHaveBeenCalled();
  });

  it('a step back is a 240 ms cross-fade', async () => {
    const page = moving();
    const settled = vi.fn();
    render(<JourneyChart map={mapAt(AT.t1)} from={AT.t2} direction="back" art={ART} onSettled={settled} />);
    expect(page.animations.length).toBeGreaterThan(0);
    for (const animation of page.animations) {
      expect(animation.options.duration).toBe(MOTION.XFADE);
      expect(animation.options.delay).toBe(0);
    }
    await page.finishAll();
    expect(settled).toHaveBeenCalledTimes(1);
    expect(part('trav').style.transform).toBe(restTraveller(2));
    expect(shown('done')).toEqual([0, 1]);
  });

  it('with less motion asked, even a step forward is the cross-fade, and nothing idles after', async () => {
    const page = moving({ reduced: true });
    const settled = vi.fn();
    render(<JourneyChart map={mapAt(AT.t2)} from={AT.new} direction="forward" art={ART} onSettled={settled} />);
    const fade = [...page.animations];
    for (const animation of fade) expect(animation.options.duration).toBe(MOTION.XFADE);
    await page.finishAll();
    expect(settled).toHaveBeenCalledTimes(1);
    expect(page.animations).toHaveLength(fade.length);
    expect(part('trav').style.transform).toBe(restTraveller(3));
  });

  it('when the chart isn’t the layout on screen it jumps to the end at once', () => {
    const page = moving({ wide: false });
    const settled = vi.fn();
    render(<JourneyChart map={mapAt(AT.t2)} from={AT.new} direction="forward" art={ART} onSettled={settled} />);
    expect(page.animations).toHaveLength(0);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(part('trav').style.transform).toBe(restTraveller(3));
    expect(shown('done')).toEqual([0, 1, 2]);
  });

  it('with nothing to move it settles at once and only idles', () => {
    const page = moving();
    const settled = vi.fn();
    render(<JourneyChart map={mapAt(AT.t2)} from={null} direction={null} art={ART} onSettled={settled} />);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(page.animations.every((a) => a.options.delay === MOTION.IDLE_DELAY)).toBe(true);
  });

  it('waits while the page is hidden, starts when it shows, and pauses when it hides again', () => {
    const page = moving();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const settled = vi.fn();
    render(<JourneyChart map={mapAt(AT.t2)} from={AT.t1} direction="forward" art={ART} onSettled={settled} />);
    expect(page.animations).toHaveLength(0);
    expect(part('trav').style.transform).toBe(restTraveller(2));
    hidden(false);
    expect(page.animations.length).toBeGreaterThan(20);
    hidden(true);
    expect(page.animations.every((a) => a.playState === 'paused')).toBe(true);
    hidden(false);
    expect(page.animations.every((a) => a.playState === 'running')).toBe(true);
    expect(settled).not.toHaveBeenCalled();
  });

  it('a focus inside the chart ends the move at once', async () => {
    const page = moving();
    const settled = vi.fn();
    render(<JourneyChart map={mapAt(AT.t2)} from={AT.t1} direction="forward" art={ART} onSettled={settled} />);
    const step = [...page.animations];
    fireEvent.focus(screen.getByRole('link', { name: 'Continue your tests' }));
    expect(settled).toHaveBeenCalledTimes(1);
    expect(part('trav').style.transform).toBe(restTraveller(3));
    for (const animation of step) expect(animation.cancel).toHaveBeenCalled();
    await page.flush();
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('asking for less motion mid-move ends it, and stops the idle life', async () => {
    const page = moving();
    const settled = vi.fn();
    render(<JourneyChart map={mapAt(AT.t2)} from={AT.t1} direction="forward" art={ART} onSettled={settled} />);
    act(() => {
      page.change(REDUCED_MOTION_QUERY, true);
    });
    expect(settled).toHaveBeenCalledTimes(1);
    expect(part('trav').style.transform).toBe(restTraveller(3));
    await page.flush();
    expect(page.animations.every((a) => a.playState === 'idle')).toBe(true);
  });

  it('unmounting mid-move cancels everything and reports nothing', async () => {
    const page = moving();
    const settled = vi.fn();
    const { unmount } = render(
      <JourneyChart map={mapAt(AT.t2)} from={AT.t1} direction="forward" art={ART} onSettled={settled} />,
    );
    unmount();
    for (const animation of page.animations) expect(animation.cancel).toHaveBeenCalled();
    await page.flush();
    hidden(false);
    expect(settled).not.toHaveBeenCalled();
  });

  it('a new position later moves on from the one it settled at', async () => {
    const page = moving();
    const settled = vi.fn();
    const { rerender } = render(
      <JourneyChart map={mapAt(AT.t1)} from={null} direction={null} art={ART} onSettled={settled} />,
    );
    expect(settled).toHaveBeenCalledTimes(1);
    const before = page.animations.length;
    rerender(<JourneyChart map={mapAt(AT.t2)} from={null} direction={null} art={ART} onSettled={settled} />);
    const step = page.animations.slice(before);
    expect(step.find((a) => a.part === 'trav')?.keyframes[0]).toMatchObject({ transform: restTraveller(2) });
    await page.finishAll();
    expect(settled).toHaveBeenCalledTimes(2);
    expect(part('trav').style.transform).toBe(restTraveller(3));
  });
});
