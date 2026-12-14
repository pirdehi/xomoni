// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHART_GEOMETRY } from './journey-chart-marks';
import {
  CHART_STOPS,
  type ChartPosition,
  EASE,
  MOTION,
  type MotionSpec,
  arcOffset,
  behindOf,
  chartCourse,
  chartLook,
  chartParts,
  clothOn,
  commitLook,
  courseOf,
  cubicBezier,
  isBackwards,
  laneOf,
  lateral,
  planFade,
  planIdle,
  planStep,
  playSpecs,
  redOffset,
  restShip,
  restTraveller,
  shipTransform,
  travelMs,
  travellerTransform,
} from './journey-chart-motion';

/** The board's stages (journey/map.py), as the chart draws them. */
const STAGE = {
  new: { at: 0, done: [], frac: 0 },
  goal: { at: 1, done: [0], frac: 0 },
  t1half: { at: 1, done: [0], frac: 0.5 },
  t1: { at: 2, done: [0, 1], frac: 0 },
  t2: { at: 3, done: [0, 1, 2], frac: 0 },
  skip: { at: 2, done: [0, 1, 3], frac: 0 },
  t3: { at: 4, done: [0, 1, 2, 3], frac: 0 },
  analyses: { at: 7, done: [0, 1, 2, 3, 4, 5, 6], frac: 0 },
  book: { at: 9, done: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], frac: 0 },
} satisfies Record<string, ChartPosition>;

const G = CHART_GEOMETRY;
const specsOf = (specs: readonly MotionSpec[], part: string) => specs.filter((spec) => spec.part === part);
const only = (specs: readonly MotionSpec[], part: string) => {
  const found = specsOf(specs, part);
  expect(found, part).toHaveLength(1);
  return found[0]!;
};

describe('the chart’s course (#736)', () => {
  it('measures as the board measured it: its length and each quay’s distance', () => {
    const course = chartCourse();
    expect(course.length).toBeCloseTo(G.length, 1);
    expect(course.quayDistances).toHaveLength(CHART_STOPS);
    course.quayDistances.forEach((d, k) => {
      expect(d).toBeCloseTo(G.quayDistances[k]!, 1);
      const [x, y] = course.point(d);
      // The 2-unit polyline the board walks (its last piece is shorter) puts each quay within half a unit.
      expect(Math.hypot(x - G.quays[k]![0], y - G.quays[k]![1])).toBeLessThan(0.5);
    });
  });

  it('is measured once', () => {
    expect(chartCourse()).toBe(chartCourse());
  });

  it('clamps a distance off either end to the end', () => {
    const course = chartCourse();
    const start = G.segments[0]![0]!;
    const end = G.segments.at(-1)![3]!;
    expect(course.point(-50)).toEqual(course.point(0));
    expect(course.point(-50)[0]).toBeCloseTo(start[0], 6);
    expect(course.point(course.length + 50)[0]).toBeCloseTo(end[0], 6);
    expect(course.point(course.length + 50)[1]).toBeCloseTo(end[1], 6);
  });

  it('faces the ship the way each mooring does: right up the coast, left on the last bend', () => {
    const course = chartCourse();
    for (const mooring of G.moorings) expect(course.facing(mooring.d)).toBe(mooring.f);
  });

  it('turns only where the course turns back, with a little hysteresis', () => {
    // A straight line left to right: always facing right; right to left: left.
    const right = courseOf([
      [
        [0, 0],
        [10, 0],
        [20, 0],
        [30, 0],
      ],
    ]);
    const left = courseOf([
      [
        [30, 0],
        [20, 0],
        [10, 0],
        [0, 0],
      ],
    ]);
    expect(right.length).toBeCloseTo(30, 5);
    expect(right.facing(15)).toBe(1);
    expect(left.facing(15)).toBe(-1);
    // Straight down, the tangent never passes ±0.3: the facing it started with holds.
    const down = courseOf([
      [
        [0, 0],
        [0, 10],
        [0, 20],
        [0, 30],
      ],
    ]);
    expect(down.facing(15)).toBe(1);
    expect(down.tangent(15)[1]).toBeCloseTo(1, 5);
    expect(courseOf([]).length).toBe(0);
  });
});

describe('the chart’s timing (MOTION.md)', () => {
  it('sails for 560 ms + 2.4 ms a pixel, never under 900 ms nor over 2600 ms', () => {
    expect(travelMs(0)).toBe(900);
    expect(travelMs(100)).toBe(900);
    expect(travelMs(200)).toBe(1040);
    expect(travelMs(-200)).toBe(1040);
    expect(travelMs(500)).toBe(1760);
    expect(travelMs(5000)).toBe(2600);
  });

  it('solves CSS cubic Béziers as the browser does, and spells them for the Web Animations API', () => {
    const ease = cubicBezier(0.65, 0, 0.35, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(-1)).toBe(0);
    expect(ease(2)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.5, 5);
    expect(ease.css).toBe('cubic-bezier(0.65,0,0.35,1)');
    let last = 0;
    for (let x = 0; x <= 1; x += 0.05) {
      expect(ease(x)).toBeGreaterThanOrEqual(last - 1e-9);
      last = ease(x);
    }
    expect(EASE.settle(0.3)).toBeGreaterThan(0.5);
    expect(EASE.in(0.3)).toBeLessThan(0.3);
  });
});

describe('a position’s look', () => {
  it('draws the traveller on his quay, the ship at its mooring and the red course to his stop', () => {
    const look = chartLook(STAGE.t2, 'to');
    expect(look.get('trav')).toEqual({ transform: restTraveller(3), opacity: '1' });
    expect(look.get('ship')).toEqual({ transform: restShip(3), opacity: '1' });
    expect(look.get('red')).toEqual({ 'stroke-dashoffset': redOffset(3), opacity: '1' });
    expect(restTraveller(3)).toBe(travellerTransform(G.traveller[3]![0], G.traveller[3]![1], G.travellerScale));
    const m = G.moorings[3]!;
    expect(restShip(3)).toBe(shipTransform(m.x, m.y, 0, m.f));
    expect(redOffset(0)).toBe(`${chartCourse().length.toFixed(2)}px`);
    expect(redOffset(9)).toBe('0.00px');
  });

  it('seals each stop done, rings the one he stands at, and leaves the rest ahead', () => {
    const look = chartLook(STAGE.skip, 'to');
    const opacity = (part: string) => look.get(part)?.opacity;
    for (let k = 0; k < CHART_STOPS; k++) {
      const sealed = STAGE.skip.done.includes(k);
      const here = k === STAGE.skip.at;
      expect(opacity(`done:${String(k)}`)).toBe(sealed ? '1' : '0');
      expect(opacity(`wash:${String(k)}`)).toBe(sealed ? '1' : '0');
      expect(opacity(`flag:${String(k)}`)).toBe(sealed ? '1' : '0');
      expect(opacity(`now:${String(k)}`)).toBe(here ? '1' : '0');
      expect(opacity(`ahead:${String(k)}`)).toBe(!sealed && !here ? '1' : '0');
      expect(opacity(`band:${String(k)}`)).toBe(here ? '1' : '0');
    }
    expect(opacity('count:2')).toBe('1');
    expect(opacity('count:3')).toBe('0');
  });

  it('shows the progress as the ring’s arc, only at a stop not yet sealed', () => {
    expect(chartLook(STAGE.t1half, 'to').get('arc:1')).toEqual({ 'stroke-dashoffset': arcOffset(0.5) });
    expect(chartLook(STAGE.goal, 'to').get('arc:1')).toEqual({ 'stroke-dashoffset': arcOffset(0) });
    expect(arcOffset(0)).toBe(`${G.arcLength.toFixed(2)}px`);
    expect(arcOffset(1)).toBe('0.00px');
  });

  it('shows the note of where he was, or of where he is', () => {
    const from = chartLook(STAGE.t1, 'from');
    expect(from.get('note-from')).toMatchObject({ opacity: '1', visibility: '' });
    expect(from.get('note-to')).toMatchObject({ opacity: '0' });
    const to = chartLook(STAGE.t1, 'to');
    expect(to.get('note-from')).toMatchObject({ opacity: '0', visibility: 'hidden' });
    expect(to.get('note-to')).toMatchObject({ opacity: '1' });
  });

  it('counts the stops behind from 1 to 10, the start not among them', () => {
    expect(behindOf(STAGE.new)).toBe(0);
    expect(behindOf(STAGE.goal)).toBe(0);
    expect(behindOf(STAGE.t2)).toBe(2);
    expect(behindOf(STAGE.book)).toBe(9);
  });

  it('colours the dyers’ cloths once the visual identity (stop 8) is sealed', () => {
    expect(clothOn(STAGE.analyses)).toBe(false);
    expect(clothOn(STAGE.book)).toBe(true);
  });
});

describe('a step forward', () => {
  it('is a step only when nothing sealed is lost and he doesn’t go back', () => {
    expect(isBackwards(STAGE.t1, STAGE.t2)).toBe(false);
    expect(isBackwards(STAGE.t1, STAGE.skip)).toBe(false);
    expect(isBackwards(STAGE.goal, STAGE.t1half)).toBe(false);
    expect(isBackwards(STAGE.t2, STAGE.t1)).toBe(true);
    expect(isBackwards(STAGE.skip, STAGE.t1)).toBe(true);
    expect(isBackwards(STAGE.t1half, STAGE.goal)).toBe(true);
  });

  it('new → test 2 done: seals the start where he stands, then stops 1 and 2 as he sails past them', () => {
    const plan = planStep(STAGE.new, STAGE.t2, true);
    expect(plan.stamps.map((stamp) => stamp.stop)).toEqual([0, 1, 2]);
    expect(plan.stamps[0]!.impact).toBe(MOTION.HOLD + MOTION.IMPACT);
    const voyage = plan.voyage!;
    expect(voyage.depart).toBe(MOTION.HOLD + MOTION.IMPACT + 300);
    expect(voyage.sail).toBe(voyage.depart + MOTION.HOP);
    expect(voyage.arrive - voyage.sail).toBe(travelMs((G.moorings[3]!.d - G.moorings[0]!.d) * G.pxPerUnit));
    expect(voyage.landed).toBe(voyage.arrive + MOTION.HOP);
    // Each stamp lands as the red ink reaches its quay: in order, while he sails.
    const [, one, two] = plan.stamps;
    expect(one!.impact).toBeGreaterThan(voyage.sail);
    expect(two!.impact).toBeGreaterThan(one!.impact);
    expect(two!.impact).toBeLessThan(voyage.arrive);
    // He lands at stop 3: its ring comes in as he arrives, the banderole unfurls after he has landed.
    expect(only(plan.specs, 'now:3').delay).toBe(voyage.arrive);
    expect(only(plan.specs, 'band:3').delay).toBe(voyage.landed + 80);
    expect(only(plan.specs, 'band:0').delay).toBe(voyage.depart);
    // The note swaps and the counter ticks from 0 to 2 as he arrives.
    expect(only(plan.specs, 'body-from').delay).toBe(voyage.arrive);
    expect(only(plan.specs, 'count:0').delay).toBe(voyage.arrive);
    expect(only(plan.specs, 'count:2').delay).toBe(voyage.arrive);
    expect(plan.total).toBeLessThan(6000);
  });

  it('starts and ends every moving part exactly at its rest, so nothing jumps', () => {
    for (const [a, b] of [
      [STAGE.new, STAGE.t2],
      [STAGE.t1, STAGE.t2],
      [STAGE.analyses, STAGE.book],
      [STAGE.skip, STAGE.t3],
    ] as const) {
      const plan = planStep(a, b, true);
      const ship = only(plan.specs, 'ship').keyframes;
      expect(ship[0]).toMatchObject({ offset: 0, transform: restShip(a.at) });
      expect(ship.at(-1)).toMatchObject({ offset: 1, transform: restShip(b.at) });
      const trav = only(plan.specs, 'trav').keyframes;
      expect(trav[0]).toMatchObject({ offset: 0, transform: restTraveller(a.at) });
      expect(trav.at(-1)).toMatchObject({ offset: 1, transform: restTraveller(b.at) });
      const red = only(plan.specs, 'red').keyframes;
      expect(red[0]).toMatchObject({ offset: 0, strokeDashoffset: redOffset(a.at) });
      expect(red.at(-1)).toMatchObject({ offset: 1, strokeDashoffset: redOffset(b.at) });
      // Offsets only ever grow, from 0 to 1.
      for (const keyframes of [ship, trav, red]) {
        const offsets = keyframes.map((frame) => frame.offset ?? 0);
        expect(offsets.every((v, i) => v >= 0 && v <= 1 && (i === 0 || v >= offsets[i - 1]!))).toBe(true);
      }
    }
  });

  it('test 1 → tests 1 and 3: no voyage; the seal beyond him lands after the hold, and the note swaps with it', () => {
    const plan = planStep(STAGE.t1, STAGE.skip, true);
    expect(plan.voyage).toBeNull();
    expect(plan.stamps).toEqual([{ stop: 3, impact: MOTION.HOLD + MOTION.IMPACT }]);
    expect(specsOf(plan.specs, 'trav')).toHaveLength(0);
    expect(only(plan.specs, 'body-from').delay).toBe(MOTION.HOLD + MOTION.IMPACT);
    expect(only(plan.specs, 'count:1').delay).toBe(MOTION.HOLD + MOTION.IMPACT);
    expect(only(plan.specs, 'count:2').delay).toBe(MOTION.HOLD + MOTION.IMPACT);
    // Stop 3 was ahead: its waiting seal goes as the stamp lands.
    expect(only(plan.specs, 'ahead:3').delay).toBe(MOTION.HOLD + MOTION.IMPACT);
  });

  it('analyses → book ready: seals 7 where he stands, 8 as he passes, 9 as he lands, and colours the cloths', () => {
    const plan = planStep(STAGE.analyses, STAGE.book, true);
    expect(plan.stamps.map((stamp) => stamp.stop)).toEqual([7, 8, 9]);
    const voyage = plan.voyage!;
    expect(plan.stamps[2]!.impact).toBe(voyage.landed);
    expect(plan.stamps[1]!.impact).toBeLessThan(voyage.landed);
    expect(only(plan.specs, 'cloth').delay).toBe(plan.stamps[1]!.impact);
    // Stop 9 is stamped as he lands, never ringed in: its waiting seal goes as the stamp lands.
    expect(specsOf(plan.specs, 'now:9')).toEqual([]);
    expect(only(plan.specs, 'ahead:9').delay).toBe(plan.stamps[2]!.impact);
    expect(only(plan.specs, 'done:9').delay).toBe(plan.stamps[2]!.impact - MOTION.IMPACT);
    expect(only(plan.specs, 'count:6').delay).toBe(voyage.arrive);
    expect(only(plan.specs, 'count:9').delay).toBe(voyage.arrive);
  });

  it('goal → test 1 half done: no voyage, no seal; the progress arc grows', () => {
    const plan = planStep(STAGE.goal, STAGE.t1half, false);
    expect(plan.voyage).toBeNull();
    expect(plan.stamps).toEqual([]);
    const arc = only(plan.specs, 'arc:1');
    expect(arc.keyframes).toEqual([{ strokeDashoffset: arcOffset(0) }, { strokeDashoffset: arcOffset(0.5) }]);
    expect(arc.duration).toBe(MOTION.ARC);
    expect(specsOf(plan.specs, 'note-from')).toHaveLength(0);
    expect(plan.total).toBe(MOTION.HOLD + MOTION.ARC);
  });

  it('lands with the arc at its progress when he arrives at a stop in progress', () => {
    const plan = planStep(STAGE.new, { at: 1, done: [0], frac: 0.25 }, false);
    const arc = only(plan.specs, 'arc:1');
    expect(arc.keyframes.at(-1)).toEqual({ strokeDashoffset: arcOffset(0.25) });
    expect(arc.delay).toBe(plan.voyage!.arrive + MOTION.RING_IN);
  });

  it('sails each leg for TRAVEL of its length on the chart', () => {
    const ship = only(planStep(STAGE.t1, STAGE.t2, false).specs, 'ship');
    expect(ship.duration).toBe(travelMs((G.moorings[3]!.d - G.moorings[2]!.d) * G.pxPerUnit));
    const long = only(planStep(STAGE.new, { at: 5, done: [0, 1, 2, 3, 4], frac: 0 }, false).specs, 'ship');
    expect(long.duration).toBe(travelMs((G.moorings[5]!.d - G.moorings[0]!.d) * G.pxPerUnit));
  });
});

describe('the ship’s lane', () => {
  it('passes through each knot: its mooring offsets at either end', () => {
    for (const [a, b] of [
      [0, 3],
      [2, 3],
      [7, 9],
    ] as const) {
      const lane = laneOf(a, b);
      expect(lane.knots[0]).toEqual([G.moorings[a]!.d, G.moorings[a]!.h]);
      expect(lane.knots.at(-1)).toEqual([G.moorings[b]!.d, G.moorings[b]!.h]);
      for (const [d, h] of lane.knots) expect(lateral(d, lane)).toBeCloseTo(h, 6);
      expect(lateral(-10, lane)).toBe(G.moorings[a]!.h);
    }
  });
});

describe('the quiet change (back, or less motion)', () => {
  it('cross-fades every part that differs in 240 ms, all at once', () => {
    const plan = planFade(STAGE.t2, STAGE.t1, true);
    expect(plan.total).toBe(MOTION.XFADE);
    expect(plan.stamps).toEqual([]);
    expect(plan.voyage).toBeNull();
    for (const spec of plan.specs) {
      expect(spec.delay).toBe(0);
      expect(spec.duration).toBe(MOTION.XFADE);
    }
    expect(only(plan.specs, 'done:2').keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(only(plan.specs, 'now:2').keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    // The traveller, the ship and the red course fade out, change while unseen, and fade back in.
    const trav = specsOf(plan.specs, 'trav');
    expect(trav).toHaveLength(2);
    expect(trav[1]!.keyframes[0]).toMatchObject({ transform: restTraveller(3) });
    expect(trav[1]!.keyframes.at(-1)).toMatchObject({ transform: restTraveller(2) });
    expect(specsOf(plan.specs, 'note-to')).toHaveLength(1);
    expect(specsOf(plan.specs, 'count:2')).toHaveLength(1);
    expect(specsOf(plan.specs, 'count:3')).toHaveLength(0);
  });

  it('leaves the note alone when asked, and moves nothing that stays', () => {
    const plan = planFade(STAGE.t1, STAGE.skip, false);
    expect(specsOf(plan.specs, 'note-to')).toHaveLength(0);
    expect(specsOf(plan.specs, 'trav')).toHaveLength(0);
    expect(plan.specs.map((spec) => spec.part).sort()).toEqual(
      ['ahead:3', 'count:1', 'count:2', 'done:3', 'flag:3', 'wash:3'].sort(),
    );
  });

  it('cross-fades the cloths and the progress arc', () => {
    expect(specsOf(planFade(STAGE.book, STAGE.analyses, false).specs, 'cloth')).toHaveLength(1);
    expect(only(planFade(STAGE.t1half, STAGE.goal, false).specs, 'arc:1').keyframes).toEqual([
      { strokeDashoffset: arcOffset(0.5) },
      { strokeDashoffset: arcOffset(0) },
    ]);
  });
});

describe('idle life', () => {
  it('lasts 5 s at most after its rest, once, then rests', () => {
    for (const position of [STAGE.t1, STAGE.book]) {
      const { specs } = planIdle(position, 0);
      for (const spec of specs) {
        expect(spec.delay).toBe(MOTION.IDLE_DELAY);
        expect(Number.isFinite(spec.iterations ?? 1)).toBe(true);
        expect(spec.duration * (spec.iterations ?? 1)).toBeLessThanOrEqual(5000);
      }
    }
  });

  it('breathes the ring’s glow only at a stop not sealed, bobs the ship at its mooring and drifts the fog', () => {
    const here = planIdle(STAGE.t1, 0);
    expect(only(here.specs, 'glow:2').iterations).toBe(2);
    const ship = only(here.specs, 'ship');
    expect(ship.keyframes[0]).toMatchObject({ transform: restShip(2) });
    expect(ship.keyframes.at(-1)).toMatchObject({ transform: restShip(2) });
    expect(ship.fill).toBe('none');
    expect(specsOf(planIdle(STAGE.book, 0).specs, 'glow:9')).toHaveLength(0);
  });

  it('drifts the fog 8 px and, the next time, back', () => {
    const there = planIdle(STAGE.t1, 0);
    expect(there.fogTo).toBe(8);
    expect(only(there.specs, 'fog').keyframes).toEqual([
      { transform: 'translateX(0px)' },
      { transform: 'translateX(8px)' },
    ]);
    expect(planIdle(STAGE.t1, 8).fogTo).toBe(0);
  });
});

/** A Web Animation that does nothing until the test finishes or cancels it. */
function fakeAnimation(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  let resolve: () => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const finished = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const animation = {
    keyframes,
    options,
    playState: 'running' as AnimationPlayState,
    finished,
    pause: vi.fn(() => {
      animation.playState = 'paused';
    }),
    play: vi.fn(() => {
      animation.playState = 'running';
    }),
    cancel: vi.fn(() => {
      animation.playState = 'idle';
      reject(new DOMException('Cancelled', 'AbortError'));
    }),
    finish: () => {
      animation.playState = 'finished';
      resolve();
    },
  };
  return animation;
}

describe('the chart’s parts in the page', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  /** A root with the parts a test needs, and one outside it that must never be touched. */
  function chart() {
    const part = (name: string, stop?: number) => {
      const el = document.createElement('span');
      el.setAttribute('data-part', name);
      if (stop !== undefined) el.setAttribute('data-stop', String(stop));
      return el;
    };
    const outside = part('trav');
    const root = document.createElement('div');
    root.append(part('trav'), part('done', 3), part('cloth'));
    document.body.append(outside, root);
    return { root, outside };
  }

  it('finds parts by name and stop inside its own root only', () => {
    const { root } = chart();
    const parts = chartParts(root);
    expect(parts.get('trav')).toHaveLength(1);
    expect(parts.get('done:3')).toHaveLength(1);
    expect(parts.get('cloth')).toHaveLength(1);
    expect(parts.has('done')).toBe(false);
  });

  it('writes a look into inline styles, and an empty value removes the property', () => {
    const { root, outside } = chart();
    const parts = chartParts(root);
    const trav = parts.get('trav')![0]!;
    trav.style.setProperty('visibility', 'hidden');
    commitLook(
      parts,
      new Map([
        ['trav', { transform: restTraveller(2), opacity: '1', visibility: '' }],
        ['done:3', { opacity: '0' }],
        ['missing', { opacity: '1' }],
      ]),
    );
    expect(trav.style.getPropertyValue('transform')).toBe(restTraveller(2));
    expect(trav.style.getPropertyValue('opacity')).toBe('1');
    expect(trav.style.getPropertyValue('visibility')).toBe('');
    expect(parts.get('done:3')![0]!.style.getPropertyValue('opacity')).toBe('0');
    expect(outside.style.getPropertyValue('transform')).toBe('');
  });

  it('plays each spec on its parts, holding both ends unless told otherwise, and skips parts it hasn’t', async () => {
    const { root } = chart();
    const parts = chartParts(root);
    const made: ReturnType<typeof fakeAnimation>[] = [];
    const animate = vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      const animation = fakeAnimation(keyframes, options);
      made.push(animation);
      return animation as unknown as Animation;
    });
    for (const list of parts.values()) for (const el of list) Object.assign(el, { animate });
    const handle = playSpecs(parts, [
      { part: 'trav', keyframes: [{ opacity: 0 }, { opacity: 1 }], delay: 10, duration: 100, easing: 'linear' },
      {
        part: 'done:3',
        keyframes: [{ opacity: 0 }, { opacity: 1 }],
        delay: 0,
        duration: 50,
        easing: 'linear',
        iterations: 2,
        fill: 'none',
      },
      { part: 'nowhere', keyframes: [{ opacity: 0 }], delay: 0, duration: 50, easing: 'linear' },
    ]);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(made[0]!.options).toEqual({ delay: 10, duration: 100, easing: 'linear', iterations: 1, fill: 'both' });
    expect(made[1]!.options).toMatchObject({ iterations: 2, fill: 'none' });
    handle.pause();
    expect(made.every((a) => a.playState === 'paused')).toBe(true);
    handle.play();
    expect(made.every((a) => a.playState === 'running')).toBe(true);
    for (const a of made) a.finish();
    await expect(handle.finished).resolves.toBe(true);
    const named = { part: 'trav', keyframes: [{ opacity: 1 }], delay: 0, duration: 1, easing: 'linear' };
    playSpecs(parts, [named], 'journey-idle');
    expect(made[2]!.options).toMatchObject({ id: 'journey-idle' });
  });

  it('says a move didn’t finish when it was cancelled', async () => {
    const { root } = chart();
    const parts = chartParts(root);
    const animate = vi.fn(
      (keyframes: Keyframe[], options: KeyframeAnimationOptions) =>
        fakeAnimation(keyframes, options) as unknown as Animation,
    );
    for (const list of parts.values()) for (const el of list) Object.assign(el, { animate });
    const handle = playSpecs(parts, [
      { part: 'trav', keyframes: [{ opacity: 0 }, { opacity: 1 }], delay: 0, duration: 100, easing: 'linear' },
    ]);
    handle.cancel();
    await expect(handle.finished).resolves.toBe(false);
  });
});
