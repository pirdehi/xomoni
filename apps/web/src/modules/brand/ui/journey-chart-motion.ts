// The motion of Your journey's chart on a computer (#736), as the design library's round4/MOTION.md writes it and the
// approved board plays it (round4/final_desktop.js): a step forward holds, seals the stop the traveller stands on,
// folds the banderole, sails him along the course with a stamp on each stop he passes, lands him, unfurls the banderole,
// swaps the note and ticks the counter; a step back, and every move for someone who asked for less motion, is a 240 ms
// cross-fade. The pure part turns two positions into a list of Web Animations (`planMove`, `planIdle`); the DOM part
// finds the chart's parts by `data-part` inside its own root, plays the list, and writes a look into inline styles
// (`playSpecs`, `commitLook`), so the settled page looks exactly like the last frame.
import { CHART_GEOMETRY } from './journey-chart-marks';

/** Where the traveller is, as the chart draws it: the stop he stands at, the stops sealed, how far into his stop (0–1). */
export interface ChartPosition {
  readonly at: number;
  readonly done: readonly number[];
  readonly frac: number;
}

/** The stops a person can reach: 0 (the start) to 9 (the 90-day plan); 10, content help, stays in the fog. */
export const CHART_STOPS = 10;

/** MOTION.md's durations, in milliseconds. `IMPACT` is the stamp's 55% point; `IDLE_DELAY` the rest before idle life. */
export const MOTION = {
  HOLD: 450,
  STAMP: 520,
  IMPACT: 286,
  INK: 450,
  WASH: 700,
  FLAG: 320,
  RING_OUT: 200,
  RING_IN: 420,
  BAND_FOLD: 220,
  BAND_UNFURL: 420,
  HOP: 260,
  TICK: 360,
  XFADE: 240,
  ARC: 700,
  NOTE_OUT: 180,
  NOTE_IN: 260,
  NOTE_SETTLE: 260,
  IDLE_DELAY: 1200,
} as const;

/** An easing: progress in time to progress in value, with its CSS spelling for the Web Animations API. */
export interface Easing {
  (x: number): number;
  readonly css: string;
}

/** A CSS `cubic-bezier()` as a function, solved by bisection as the board solves it, so sampled paths match it. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Easing {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const xOf = (t: number) => ((ax * t + bx) * t + cx) * t;
  const yOf = (t: number) => ((ay * t + by) * t + cy) * t;
  const tOfX = (x: number) => {
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 48; i++) {
      const v = xOf(t);
      if (Math.abs(v - x) < 1e-7) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };
  const f = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : yOf(tOfX(x)));
  return Object.assign(f, { css: `cubic-bezier(${String(x1)},${String(y1)},${String(x2)},${String(y2)})` });
}

/**
 * MOTION.md's easings: `travel` for a step of one leg, `travelLong` for a step that passes three stops or more, `settle`
 * for things that arrive, `out` for things that fade, and `in`, the board's ease-in for the banderole's fold and the
 * stamp's fall.
 */
export const EASE = {
  travel: cubicBezier(0.65, 0, 0.35, 1),
  travelLong: cubicBezier(0.45, 0, 0.55, 1),
  settle: cubicBezier(0.22, 1, 0.36, 1),
  out: cubicBezier(0.33, 1, 0.68, 1),
  in: cubicBezier(0.55, 0, 1, 0.45),
} as const;

/** TRAVEL: how long the ship sails `lengthPx` board pixels, `clamp(560 + 2.4·len, 900, 2600)` ms, rounded. */
export function travelMs(lengthPx: number): number {
  return Math.round(Math.min(2600, Math.max(900, 560 + 2.4 * Math.abs(lengthPx))));
}

// ------------------------------------------------------------------ the course

type Point = readonly [number, number];

/** The course the ship sails, measured as the board measures it (round4/final_desktop.py and its script). */
export interface ChartCourse {
  /** Its length, in chart units. */
  readonly length: number;
  /** Each quay's distance along it, stops 0 to 9. */
  readonly quayDistances: readonly number[];
  /** The point at distance `d`, from the course sampled every 2 units (the script's polyline). */
  point(d: number): Point;
  /** The unit tangent at `d`, from the points 3 units either side. */
  tangent(d: number): Point;
  /** Which way a ship at `d` faces: 1 right, -1 left, with the board's hysteresis where the course turns. */
  facing(d: number): number;
}

const STEP = 2;

function bezierAt(s: readonly Point[], t: number): Point {
  const [p0, p1, p2, p3] = [s[0] ?? [0, 0], s[1] ?? [0, 0], s[2] ?? [0, 0], s[3] ?? [0, 0]];
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const e = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + e * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + e * p3[1]];
}

/** The course of `segments` (cubic Béziers end to end): sampled 400 times a segment, then every 2 units. */
export function courseOf(segments: readonly (readonly Point[])[]): ChartCourse {
  const first = segments[0]?.[0] ?? [0, 0];
  const dense: Point[] = [first];
  const cum: number[] = [0];
  const quays: number[] = [0];
  for (const s of segments) {
    for (let k = 1; k <= 400; k++) {
      const p = bezierAt(s, k / 400);
      const q = dense[dense.length - 1] ?? p;
      cum.push((cum[cum.length - 1] ?? 0) + Math.hypot(p[0] - q[0], p[1] - q[1]));
      dense.push(p);
    }
    quays.push(cum[cum.length - 1] ?? 0);
  }
  const length = cum[cum.length - 1] ?? 0;
  const atDist = (dist: number): Point => {
    const d = Math.max(0, Math.min(length, dist));
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((cum[mid] ?? 0) <= d) lo = mid;
      else hi = mid;
    }
    const c0 = cum[lo] ?? 0;
    const c1 = cum[hi] ?? 0;
    const t = c1 === c0 ? 0 : (d - c0) / (c1 - c0);
    const a = dense[lo] ?? first;
    const b = dense[hi] ?? first;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const unit = (a: Point, b: Point): Point => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const m = Math.hypot(dx, dy) || 1;
    return [dx / m, dy / m];
  };
  const poly: Point[] = [];
  for (let i = 0; i <= Math.floor(length / STEP); i++) poly.push(atDist(i * STEP));
  poly.push(atDist(length));
  const faces: number[] = [];
  let face = 1;
  for (let i = 0; i < poly.length; i++) {
    const d = Math.min(length, i * STEP);
    const [tx] = unit(atDist(d - 3), atDist(d + 3));
    if (tx < -0.3) face = -1;
    else if (tx > 0.3) face = 1;
    faces.push(face);
  }
  const point = (d: number): Point => {
    const n = poly.length;
    const f = Math.max(0, Math.min(n - 1, d / STEP));
    const i = Math.min(n - 2, Math.floor(f));
    const t = f - i;
    const a = poly[i] ?? first;
    const b = poly[i + 1] ?? a;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  return {
    length,
    quayDistances: quays,
    point,
    tangent: (d) => unit(point(d - 3), point(d + 3)),
    facing: (d) => faces[Math.max(0, Math.min(faces.length - 1, Math.round(d / STEP)))] ?? 1,
  };
}

let course: ChartCourse | null = null;

/** The approved chart's course, measured once. */
export function chartCourse(): ChartCourse {
  course ??= courseOf(CHART_GEOMETRY.segments);
  return course;
}

// ------------------------------------------------------------------ looks

const G = CHART_GEOMETRY;
const fixed = (v: number, digits: number) => v.toFixed(digits);

/** The traveller's transform: his group at `x`, `y`, at scale `s`. */
export function travellerTransform(x: number, y: number, s: number): string {
  return `translate(${fixed(x, 2)}px,${fixed(y, 2)}px) scale(${fixed(s, 4)})`;
}

/** The ship's transform: at `x`, `y`, tilted `r` degrees, facing `sx` (1 right, -1 left, between while it turns). */
export function shipTransform(x: number, y: number, r: number, sx: number): string {
  return `translate(${fixed(x, 2)}px,${fixed(y, 2)}px) rotate(${fixed(r, 3)}deg) scale(${fixed(sx * 0.95, 4)},.95)`;
}

function mooring(at: number) {
  return G.moorings[at] ?? { d: 0, h: 0, x: 0, y: 0, f: 1 };
}

function stand(at: number): Point {
  return G.traveller[at] ?? [0, 0];
}

/** The traveller at rest on the quay of stop `at`. */
export function restTraveller(at: number): string {
  const [x, y] = stand(at);
  return travellerTransform(x, y, G.travellerScale);
}

/** The ship at rest, moored by stop `at`. */
export function restShip(at: number): string {
  const m = mooring(at);
  return shipTransform(m.x, m.y, 0, m.f);
}

const px = (v: number) => `${v.toFixed(2)}px`;

/** The red course's dash offset when it ends at stop `at`. */
export function redOffset(at: number): string {
  const c = chartCourse();
  return px(c.length - (c.quayDistances[at] ?? 0));
}

/** The progress arc's dash offset at `frac` (0 shows none of it, 1 all of it). */
export function arcOffset(frac: number): string {
  return px(G.arcLength * (1 - frac));
}

/** How many stops of 1 to 10 are behind: *N of 10 stops behind you*. */
export function behindOf(position: ChartPosition): number {
  return position.done.filter((i) => i >= 1).length;
}

/** One part's inline style in a look, in CSS spelling. An empty string removes the property. */
export type PartStyle = Readonly<Partial<Record<'opacity' | 'transform' | 'stroke-dashoffset' | 'visibility', string>>>;

/**
 * Everything a position draws, part by part (`done:3`, `trav`, `count:2`…): which seal look each stop wears, the washes,
 * flags and banderoles, the red course, the traveller and the ship, the counter's number, and which note shows (`from`,
 * the note of where the traveller was, or `to`, the note of where he is). The first render and the end of every move
 * write exactly this, so nothing jumps.
 */
export function chartLook(position: ChartPosition, note: 'from' | 'to'): ReadonlyMap<string, PartStyle> {
  const look = new Map<string, PartStyle>();
  const o = (v: boolean) => (v ? '1' : '0');
  for (let k = 0; k < CHART_STOPS; k++) {
    const sealed = position.done.includes(k);
    const here = k === position.at;
    look.set(`ahead:${String(k)}`, { opacity: o(!sealed && !here) });
    look.set(`now:${String(k)}`, { opacity: o(!sealed && here), transform: '' });
    look.set(`done:${String(k)}`, { opacity: o(sealed), transform: '' });
    look.set(`ink:${String(k)}`, { opacity: '0', transform: '' });
    look.set(`glow:${String(k)}`, { opacity: '.35' });
    look.set(`arc:${String(k)}`, { 'stroke-dashoffset': arcOffset(here && !sealed ? position.frac : 0) });
    look.set(`wash:${String(k)}`, { opacity: o(sealed) });
    look.set(`flag:${String(k)}`, { opacity: o(sealed), transform: '' });
    look.set(`band:${String(k)}`, { opacity: o(here), transform: '' });
  }
  look.set('red', { 'stroke-dashoffset': redOffset(position.at), opacity: '1' });
  look.set('trav', { transform: restTraveller(position.at), opacity: '1' });
  look.set('shadow', { opacity: '1' });
  look.set('ship', { transform: restShip(position.at), opacity: '1' });
  look.set('wake', { opacity: '0' });
  const toShows = note === 'to';
  look.set('note-from', { opacity: o(!toShows), transform: 'rotate(-1.8deg)', visibility: toShows ? 'hidden' : '' });
  look.set('note-to', { opacity: o(toShows), transform: 'rotate(-1.8deg)' });
  for (const side of ['from', 'to']) {
    look.set(`body-${side}`, { opacity: '1' });
    look.set(`lift-${side}`, { opacity: '0' });
    look.set(`pin-${side}`, { transform: '' });
  }
  const behind = behindOf(position);
  for (let n = 0; n <= CHART_STOPS; n++) look.set(`count:${String(n)}`, { opacity: o(n === behind), transform: '' });
  return look;
}

/** Whether the dyers' cloths (stop 8, the visual identity) wear their colours. */
export function clothOn(position: ChartPosition): boolean {
  return position.done.includes(8);
}

// ------------------------------------------------------------------ moves

/** One Web Animation of a move: the part it moves (`done:3`), its keyframes and timing. Fill is `both` unless given. */
export interface MotionSpec {
  readonly part: string;
  readonly keyframes: readonly Keyframe[];
  readonly delay: number;
  readonly duration: number;
  readonly easing: string;
  readonly iterations?: number;
  readonly fill?: FillMode;
}

/** A move's plan: its animations, when each stamp lands (its impact), and the voyage's timing when the ship sails. */
export interface MovePlan {
  readonly specs: readonly MotionSpec[];
  readonly stamps: readonly { readonly stop: number; readonly impact: number }[];
  readonly voyage: {
    readonly depart: number;
    readonly sail: number;
    readonly arrive: number;
    readonly landed: number;
  } | null;
  /** When the last animation ends, in ms from the start. */
  readonly total: number;
}

/** Whether going from `a` to `b` loses a seal or goes back: that move is a cross-fade, never a step. */
export function isBackwards(a: ChartPosition, b: ChartPosition): boolean {
  if (a.done.some((k) => !b.done.includes(k))) return true;
  return b.at < a.at || (b.at === a.at && b.frac < a.frac);
}

const smooth = (x: number) => {
  const q = Math.max(0, Math.min(1, x));
  return q * q * (3 - 2 * q);
};

interface Lane {
  readonly knots: readonly Point[];
  readonly slopes: readonly number[];
}

/**
 * The ship's lane from stop `a` to stop `b`: how far it holds off the course, to its right, as a monotone cubic through
 * the mooring it casts off from, each quay it goes by (round4/sail_desk.py tuned each), and the mooring it arrives at.
 */
export function laneOf(a: number, b: number): Lane {
  const mA = mooring(a);
  const mB = mooring(b);
  const quays = chartCourse().quayDistances;
  const knots: Point[] = [[mA.d, mA.h]];
  for (let j = a; j <= b; j++) {
    const q = quays[j] ?? 0;
    if (q > mA.d + G.near && q < mB.d - G.near) knots.push([q, G.pass[j] ?? 0]);
  }
  knots.push([mB.d, mB.h]);
  const n = knots.length - 1;
  const dl: number[] = [];
  const slopes = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const [x0, y0] = knots[i] ?? [0, 0];
    const [x1, y1] = knots[i + 1] ?? [0, 0];
    dl.push((y1 - y0) / (x1 - x0));
  }
  for (let i = 1; i < n; i++) {
    const d0 = dl[i - 1] ?? 0;
    const d1 = dl[i] ?? 0;
    if (d0 * d1 > 0) {
      const h0 = (knots[i]?.[0] ?? 0) - (knots[i - 1]?.[0] ?? 0);
      const h1 = (knots[i + 1]?.[0] ?? 0) - (knots[i]?.[0] ?? 0);
      const w1 = 2 * h1 + h0;
      const w2 = h1 + 2 * h0;
      slopes[i] = (w1 + w2) / (w1 / d0 + w2 / d1);
    }
  }
  return { knots, slopes };
}

/** The lane's offset at distance `d` along the course. */
export function lateral(d: number, lane: Lane): number {
  const { knots, slopes } = lane;
  const first = knots[0] ?? [0, 0];
  if (d <= first[0]) return first[1];
  for (let i = 0; i < knots.length - 1; i++) {
    const [x0, y0] = knots[i] ?? [0, 0];
    const [x1, y1] = knots[i + 1] ?? [0, 0];
    if (d <= x1 || i === knots.length - 2) {
      const hh = x1 - x0;
      const t = Math.max(0, Math.min(1, (d - x0) / hh));
      const t2 = t * t;
      const t3 = t2 * t;
      return (
        (2 * t3 - 3 * t2 + 1) * y0 +
        (t3 - 2 * t2 + t) * hh * (slopes[i] ?? 0) +
        (-2 * t3 + 3 * t2) * y1 +
        (t3 - t2) * hh * (slopes[i + 1] ?? 0)
      );
    }
  }
  return knots[knots.length - 1]?.[1] ?? 0;
}

/** The ship's facing at each sample: it turns over 240 ms where the course turns back, inside the voyage. */
function facings(samples: readonly { tau: number; f: number }[], ms: number, fA: number, fB: number): number[] {
  const switches: { t: number; from: number; to: number }[] = [];
  let cur = fA;
  for (const s of samples)
    if (s.f !== cur) {
      switches.push({ t: s.tau * ms, from: cur, to: s.f });
      cur = s.f;
    }
  if (cur !== fB) switches.push({ t: ms, from: cur, to: fB });
  const ramps = switches.map((s) => {
    let a = s.t - 120;
    let b = s.t + 120;
    if (a < 0) {
      b -= a;
      a = 0;
    }
    if (b > ms) {
      a -= b - ms;
      b = ms;
    }
    return { a: Math.max(0, a), b, from: s.from, to: s.to };
  });
  return samples.map((s) => {
    const t = s.tau * ms;
    let v = fA;
    for (const q of ramps) {
      if (t >= q.b) v = q.to;
      else if (t > q.a) v = q.from + ((q.to - q.from) * (t - q.a)) / (q.b - q.a);
    }
    return v;
  });
}

interface Voyage {
  readonly specs: MotionSpec[];
  readonly sail: number;
  readonly arrive: number;
  readonly landed: number;
  passAt(d: number): number;
}

/** The voyage from stop `a` to stop `b`, leaving at `depart`: the hop aboard, the sail, the hop ashore, the red ink. */
function voyage(a: number, b: number, depart: number): Voyage {
  const T = MOTION;
  const c = chartCourse();
  const mA = mooring(a);
  const mB = mooring(b);
  const ease = b - a - 1 >= 3 ? EASE.travelLong : EASE.travel;
  const ms = travelMs((mB.d - mA.d) * G.pxPerUnit);
  const sail = depart + T.HOP;
  const arrive = sail + ms;
  const landed = arrive + T.HOP;
  const n = Math.max(8, Math.ceil(ms / 16));
  const lane = laneOf(a, b);
  const raw: { tau: number; x: number; y: number; f: number; ty: number }[] = [];
  for (let j = 0; j <= n; j++) {
    const tau = j / n;
    const d = mA.d + (mB.d - mA.d) * ease(tau);
    const h = lateral(d, lane);
    const p = c.point(d);
    const tg = c.tangent(d);
    raw.push({ tau, x: p[0] - tg[1] * h, y: p[1] + tg[0] * h, f: c.facing(d), ty: tg[1] });
  }
  // both ends pinned to the moorings, so the ship neither jumps as it casts off nor as it settles
  const r0 = raw[0] ?? { x: 0, y: 0 };
  const rN = raw[n] ?? r0;
  const e0x = mA.x - r0.x;
  const e0y = mA.y - r0.y;
  const e1x = mB.x - rN.x;
  const e1y = mB.y - rN.y;
  for (const r of raw) {
    r.x += e0x * (1 - r.tau) + e1x * r.tau;
    r.y += e0y * (1 - r.tau) + e1y * r.tau;
  }
  const sx = facings(raw, ms, mA.f, mB.f);
  const ship: Keyframe[] = [];
  const deck: { tau: number; x: number; y: number }[] = [];
  raw.forEach((r, j) => {
    const face = sx[j] ?? 1;
    const ramp = smooth(Math.min(r.tau, 1 - r.tau) / 0.15);
    const tilt = Math.max(-5, Math.min(5, 6 * r.ty * (face >= 0 ? 1 : -1))) * ramp;
    ship.push({ offset: r.tau, transform: shipTransform(r.x, r.y, tilt, face) });
    const rad = (tilt * Math.PI) / 180;
    const cs = Math.cos(rad);
    const sn = Math.sin(rad);
    const lx = G.deck[0] * face * 0.95;
    const ly = G.deck[1] * 0.95;
    deck.push({
      tau: r.tau,
      x: r.x + lx * cs - ly * sn + 20 * G.deckScale,
      y: r.y + lx * sn + ly * cs + 0.6 * G.deckScale,
    });
  });
  ship[0] = { offset: 0, transform: restShip(a) };
  ship[n] = { offset: 1, transform: restShip(b) };
  const specs: MotionSpec[] = [{ part: 'ship', keyframes: ship, delay: sail, duration: ms, easing: 'linear' }];

  const total = landed - depart;
  const tk = G.travellerScale;
  const sd = G.deckScale;
  const trav: Keyframe[] = [];
  // a hop is an arc, 14 units high, higher for a longer hop so it still reads as a jump
  const hop = (from: Point, to: Point, s0: number, s1: number, t0: number, first: boolean) => {
    const lift = Math.max(14, 0.22 * Math.hypot(to[0] - from[0], to[1] - from[1]));
    for (let j = first ? 0 : 1; j <= 12; j++) {
      const q = j / 12;
      const e = q * q * (3 - 2 * q);
      trav.push({
        offset: Math.min(1, (t0 + q * T.HOP) / total),
        transform: travellerTransform(
          from[0] + (to[0] - from[0]) * e,
          from[1] + (to[1] - from[1]) * e - lift * Math.sin(Math.PI * q),
          s0 + (s1 - s0) * e,
        ),
      });
    }
  };
  const d0 = deck[0] ?? { tau: 0, x: 0, y: 0 };
  const dN = deck[n] ?? d0;
  hop(stand(a), [d0.x, d0.y], tk, sd, 0, true);
  for (let j = 1; j <= n; j++) {
    const dj = deck[j] ?? dN;
    trav.push({ offset: (T.HOP + dj.tau * ms) / total, transform: travellerTransform(dj.x, dj.y, sd) });
  }
  hop([dN.x, dN.y], stand(b), sd, tk, T.HOP + ms, false);
  trav[0] = { ...trav[0], offset: 0 };
  trav[trav.length - 1] = { ...trav[trav.length - 1], offset: 1 };
  specs.push({ part: 'trav', keyframes: trav, delay: depart, duration: total, easing: 'linear' });
  specs.push({
    part: 'shadow',
    keyframes: [
      { offset: 0, opacity: 1 },
      { offset: (T.HOP * 0.6) / total, opacity: 0 },
      { offset: (T.HOP + ms + T.HOP * 0.4) / total, opacity: 0 },
      { offset: 1, opacity: 1 },
    ],
    delay: depart,
    duration: total,
    easing: 'linear',
  });
  specs.push({
    part: 'wake',
    keyframes: [
      { offset: 0, opacity: 0 },
      { offset: 0.15, opacity: 0.75 },
      { offset: 0.8, opacity: 0.75 },
      { offset: 1, opacity: 0 },
    ],
    delay: sail,
    duration: ms,
    easing: 'linear',
  });
  // the red ink ends where he is: through his hop aboard, along with the ship, through his hop ashore
  const qA = c.quayDistances[a] ?? 0;
  const qB = c.quayDistances[b] ?? 0;
  const red0 = Math.max(qA, Math.min(qB, mA.d));
  const red1 = Math.min(qB, Math.max(qA, mB.d));
  const red: [number, number][] = [];
  for (let j = 0; j <= 16; j++) red.push([(j / 16) * T.HOP, qA + (red0 - qA) * smooth(j / 16)]);
  for (let j = 1; j <= n; j++) {
    const d = mA.d + (mB.d - mA.d) * ease(j / n);
    red.push([T.HOP + (j / n) * ms, Math.min(qB, Math.max(qA, d))]);
  }
  for (let j = 1; j <= 16; j++) red.push([T.HOP + ms + (j / 16) * T.HOP, red1 + (qB - red1) * smooth(j / 16)]);
  specs.push({
    part: 'red',
    keyframes: red.map(([t, d], j) => ({
      offset: j === red.length - 1 ? 1 : t / total,
      strokeDashoffset: px(c.length - d),
    })),
    delay: depart,
    duration: total,
    easing: 'linear',
  });
  // when the ink reaches distance `dk`: the moment he passes it
  const passAt = (dk: number) => {
    for (let j = 1; j < red.length; j++) {
      const [t0, v0] = red[j - 1] ?? [0, 0];
      const [t1, v1] = red[j] ?? [0, 0];
      if (v1 >= dk && v1 > v0) return depart + t0 + ((t1 - t0) * (dk - v0)) / (v1 - v0);
    }
    return landed;
  };
  return { specs, sail, arrive, landed, passAt };
}

type Was = 'done' | 'now' | 'ahead';

function stampSpecs(k: number, start: number, was: Was): MotionSpec[] {
  const T = MOTION;
  const impact = start + T.IMPACT;
  const s = String(k);
  const out: MotionSpec[] = [
    {
      part: `done:${s}`,
      keyframes: [
        { offset: 0, opacity: 0, transform: 'scale(1.7) rotate(-14deg)', easing: EASE.in.css },
        { offset: 0.55, opacity: 1, transform: 'scale(.92) rotate(3deg)', easing: EASE.out.css },
        { offset: 0.78, opacity: 1, transform: 'scale(1.04) rotate(0deg)', easing: 'ease-in-out' },
        { offset: 1, opacity: 1, transform: 'scale(1) rotate(0deg)' },
      ],
      delay: start,
      duration: T.STAMP,
      easing: 'linear',
    },
    {
      part: `ink:${s}`,
      keyframes: [
        { offset: 0, opacity: 0, transform: 'scale(.8)' },
        { offset: 0.002, opacity: 0.5, transform: 'scale(.8)' },
        { offset: 1, opacity: 0, transform: 'scale(1.6)' },
      ],
      delay: impact,
      duration: T.INK,
      easing: EASE.out.css,
    },
    {
      part: `wash:${s}`,
      keyframes: [{ opacity: 0 }, { opacity: 1 }],
      delay: impact,
      duration: T.WASH,
      easing: EASE.out.css,
    },
    {
      part: `flag:${s}`,
      keyframes: [
        { offset: 0, opacity: 0, transform: 'scaleY(0)' },
        { offset: 0.002, opacity: 1, transform: 'scaleY(0)' },
        { offset: 1, opacity: 1, transform: 'scaleY(1)' },
      ],
      delay: impact + 120,
      duration: T.FLAG,
      easing: EASE.settle.css,
    },
  ];
  if (was !== 'done')
    out.push({
      part: `${was}:${s}`,
      keyframes: [{ opacity: 1 }, { opacity: 0 }],
      delay: impact,
      duration: T.RING_OUT,
      easing: 'linear',
    });
  if (k === 8)
    out.push({
      part: 'cloth',
      keyframes: [{ opacity: 0 }, { opacity: 1 }],
      delay: impact,
      duration: T.WASH,
      easing: EASE.out.css,
    });
  return out;
}

function ringInSpecs(k: number, t: number, was: Was, frac: number): MotionSpec[] {
  const T = MOTION;
  const s = String(k);
  const out: MotionSpec[] = [
    {
      part: `now:${s}`,
      keyframes: [
        { offset: 0, opacity: 0, transform: 'scale(.6)' },
        { offset: 0.6, opacity: 1, transform: 'scale(1.08)' },
        { offset: 1, opacity: 1, transform: 'scale(1)' },
      ],
      delay: t,
      duration: T.RING_IN,
      easing: EASE.settle.css,
    },
  ];
  if (was === 'ahead')
    out.push({
      part: `ahead:${s}`,
      keyframes: [{ opacity: 1 }, { opacity: 0 }],
      delay: t,
      duration: T.RING_OUT,
      easing: 'linear',
    });
  if (frac > 0)
    out.push({
      part: `arc:${s}`,
      keyframes: [{ strokeDashoffset: arcOffset(0) }, { strokeDashoffset: arcOffset(frac) }],
      delay: t + T.RING_IN,
      duration: T.ARC,
      easing: EASE.out.css,
    });
  return out;
}

/**
 * NOTE: the old words fade out in 180 ms while the card lifts (4 px; a deeper shadow fades in; the pin rises); the new
 * card's paper comes in over the old one, its words fade in over 260 ms, then it settles over 260 ms as its pin presses.
 */
function noteSpecs(t: number): MotionSpec[] {
  const T = MOTION;
  const lift = 'translateY(-4px) rotate(-1.8deg)';
  const rest = 'translateY(0px) rotate(-1.8deg)';
  const t1 = t + T.NOTE_OUT;
  const t2 = t1 + T.NOTE_IN;
  const span = t2 - t;
  return [
    {
      part: 'body-from',
      keyframes: [{ opacity: 1 }, { opacity: 0 }],
      delay: t,
      duration: T.NOTE_OUT,
      easing: EASE.out.css,
    },
    {
      part: 'note-from',
      keyframes: [
        { offset: 0, opacity: 1, transform: rest, easing: EASE.out.css },
        { offset: T.NOTE_OUT / span, opacity: 1, transform: lift },
        { offset: (T.NOTE_OUT + 140) / span, opacity: 1, transform: lift },
        { offset: 1, opacity: 0, transform: lift },
      ],
      delay: t,
      duration: span,
      easing: 'linear',
    },
    {
      part: 'lift-from',
      keyframes: [{ opacity: 0 }, { opacity: 1 }],
      delay: t,
      duration: T.NOTE_OUT,
      easing: EASE.out.css,
    },
    {
      part: 'pin-from',
      keyframes: [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }],
      delay: t,
      duration: T.NOTE_OUT,
      easing: EASE.out.css,
    },
    {
      part: 'note-to',
      keyframes: [
        { offset: 0, opacity: 0, transform: lift },
        { offset: 120 / (T.NOTE_IN + T.NOTE_SETTLE), opacity: 1, transform: lift },
        { offset: T.NOTE_IN / (T.NOTE_IN + T.NOTE_SETTLE), opacity: 1, transform: lift, easing: EASE.settle.css },
        { offset: 1, opacity: 1, transform: rest },
      ],
      delay: t1,
      duration: T.NOTE_IN + T.NOTE_SETTLE,
      easing: 'linear',
    },
    {
      part: 'body-to',
      keyframes: [{ opacity: 0 }, { opacity: 1 }],
      delay: t1,
      duration: T.NOTE_IN,
      easing: 'ease-in-out',
    },
    {
      part: 'lift-to',
      keyframes: [{ opacity: 1 }, { opacity: 0 }],
      delay: t2,
      duration: T.NOTE_SETTLE,
      easing: EASE.settle.css,
    },
    {
      part: 'pin-to',
      keyframes: [{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
      delay: t2,
      duration: T.NOTE_SETTLE,
      easing: EASE.settle.css,
    },
  ];
}

function tickSpecs(na: number, nb: number, t: number): MotionSpec[] {
  if (na === nb) return [];
  return [
    {
      part: `count:${String(na)}`,
      keyframes: [
        { opacity: 1, transform: 'translateY(0px)' },
        { opacity: 0, transform: 'translateY(-8px)' },
      ],
      delay: t,
      duration: MOTION.TICK,
      easing: EASE.out.css,
    },
    {
      part: `count:${String(nb)}`,
      keyframes: [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'translateY(0px)' },
      ],
      delay: t,
      duration: MOTION.TICK,
      easing: EASE.out.css,
    },
  ];
}

/**
 * A step forward from `a` to `b` (MOTION.md, *A step forward*): hold; stamp the stop he stands on if `b` seals it; fold
 * the banderole; sail to `b.at`, stamping each stop newly sealed as he passes it; ring in (or stamp) the stop he lands
 * at; unfurl the banderole; swap the note (when `swapNote`) and tick the counter; stamp the stops sealed out of order
 * beyond him, 160 ms apart. With no travel, the progress arc grows instead.
 */
export function planStep(a: ChartPosition, b: ChartPosition, swapNote: boolean): MovePlan {
  const T = MOTION;
  const c = chartCourse();
  const newly = b.done.filter((k) => !a.done.includes(k));
  const was = (k: number): Was => (a.done.includes(k) ? 'done' : k === a.at ? 'now' : 'ahead');
  const specs: MotionSpec[] = [];
  const stamps: { stop: number; impact: number }[] = [];
  const stamped = new Set<number>();
  const stamp = (k: number, start: number) => {
    specs.push(...stampSpecs(k, start, was(k)));
    stamps.push({ stop: k, impact: start + T.IMPACT });
    stamped.add(k);
  };
  const t: number = T.HOLD;
  let depart = t;
  let after = t;
  let noteAt = t;
  let trip: MovePlan['voyage'] = null;
  if (newly.includes(a.at)) {
    stamp(a.at, t);
    depart = t + T.IMPACT + 300;
    noteAt = t + T.IMPACT;
    after = t + T.IMPACT + 160;
  }
  if (b.at !== a.at) {
    specs.push({
      part: `band:${String(a.at)}`,
      keyframes: [
        { opacity: 1, transform: 'scaleX(1)' },
        { opacity: 0, transform: 'scaleX(0)' },
      ],
      delay: depart,
      duration: T.BAND_FOLD,
      easing: EASE.in.css,
    });
    if (was(a.at) === 'now' && !stamped.has(a.at)) {
      const s = String(a.at);
      specs.push({
        part: `now:${s}`,
        keyframes: [{ opacity: 1 }, { opacity: 0 }],
        delay: depart,
        duration: T.RING_OUT,
        easing: 'linear',
      });
      specs.push({
        part: `ahead:${s}`,
        keyframes: [{ opacity: 0 }, { opacity: 1 }],
        delay: depart,
        duration: T.RING_OUT,
        easing: 'linear',
      });
    }
    const v = voyage(a.at, b.at, depart);
    specs.push(...v.specs);
    for (const k of newly) if (k > a.at && k < b.at) stamp(k, v.passAt(c.quayDistances[k] ?? 0) - T.IMPACT);
    if (newly.includes(b.at)) stamp(b.at, v.landed - T.IMPACT);
    else specs.push(...ringInSpecs(b.at, v.arrive, was(b.at), b.frac));
    specs.push({
      part: `band:${String(b.at)}`,
      keyframes: [
        { offset: 0, opacity: 0, transform: 'scaleX(0)', easing: EASE.settle.css },
        { offset: 0.4, opacity: 1 },
        { offset: 0.7, transform: 'scaleX(1.04)', easing: EASE.out.css },
        { offset: 1, opacity: 1, transform: 'scaleX(1)' },
      ],
      delay: v.landed + 80,
      duration: T.BAND_UNFURL,
      easing: 'linear',
    });
    noteAt = v.arrive;
    after = v.landed;
    trip = { depart, sail: v.sail, arrive: v.arrive, landed: v.landed };
  } else if (a.frac !== b.frac && was(a.at) === 'now') {
    specs.push({
      part: `arc:${String(a.at)}`,
      keyframes: [{ strokeDashoffset: arcOffset(a.frac) }, { strokeDashoffset: arcOffset(b.frac) }],
      delay: t,
      duration: T.ARC,
      easing: EASE.out.css,
    });
  }
  // seals beyond him (done out of order) land after he has
  let j = 0;
  let firstRemote: number | null = null;
  for (const k of newly) {
    if (stamped.has(k)) continue;
    const start = after + 160 * j;
    stamp(k, start);
    firstRemote ??= start + T.IMPACT;
    j++;
  }
  if (b.at === a.at && firstRemote !== null && !newly.includes(a.at)) noteAt = firstRemote;
  if (swapNote) specs.push(...noteSpecs(noteAt));
  specs.push(...tickSpecs(behindOf(a), behindOf(b), noteAt));
  return { specs, stamps, voyage: trip, total: endOf(specs) };
}

/**
 * The quiet change (a step back, or any move for someone who asked for less motion): every part that differs
 * cross-fades to `b` in 240 ms; the red course, the traveller and the ship fade out, change, and fade back in; the note
 * of `b` fades in over the old one (when `swapNote`), and the counter cross-fades.
 */
export function planFade(a: ChartPosition, b: ChartPosition, swapNote: boolean): MovePlan {
  const X = MOTION.XFADE;
  const la = chartLook(a, 'from');
  const lb = chartLook(b, 'to');
  const specs: MotionSpec[] = [];
  const fade = (part: string) => {
    const va = la.get(part)?.opacity ?? '0';
    const vb = lb.get(part)?.opacity ?? '0';
    if (va !== vb)
      specs.push({
        part,
        keyframes: [{ opacity: Number(va) }, { opacity: Number(vb) }],
        delay: 0,
        duration: X,
        easing: 'linear',
      });
  };
  for (let k = 0; k < CHART_STOPS; k++) {
    for (const p of ['ahead', 'now', 'done', 'wash', 'flag', 'band']) fade(`${p}:${String(k)}`);
    const arcA = la.get(`arc:${String(k)}`)?.['stroke-dashoffset'] ?? '';
    const arcB = lb.get(`arc:${String(k)}`)?.['stroke-dashoffset'] ?? '';
    if (arcA !== arcB)
      specs.push({
        part: `arc:${String(k)}`,
        keyframes: [{ strokeDashoffset: arcA }, { strokeDashoffset: arcB }],
        delay: 0,
        duration: X,
        easing: 'linear',
      });
  }
  if (clothOn(a) !== clothOn(b))
    specs.push({
      part: 'cloth',
      keyframes: [{ opacity: clothOn(a) ? 1 : 0 }, { opacity: clothOn(b) ? 1 : 0 }],
      delay: 0,
      duration: X,
      easing: 'linear',
    });
  const via = (part: string, prop: 'transform' | 'strokeDashoffset', va: string, vb: string) => {
    if (va === vb) return;
    specs.push({
      part,
      keyframes: [{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }],
      delay: 0,
      duration: X,
      easing: 'linear',
    });
    specs.push({
      part,
      keyframes: [
        { offset: 0, [prop]: va },
        { offset: 0.5, [prop]: va, easing: 'steps(1, start)' },
        { offset: 1, [prop]: vb },
      ],
      delay: 0,
      duration: X,
      easing: 'linear',
    });
  };
  via('red', 'strokeDashoffset', redOffset(a.at), redOffset(b.at));
  via('trav', 'transform', restTraveller(a.at), restTraveller(b.at));
  via('ship', 'transform', restShip(a.at), restShip(b.at));
  if (swapNote) {
    // the new card lies on top: it fades in over the whole cross-fade; the old one under it stays opaque to half-way
    specs.push({
      part: 'note-to',
      keyframes: [{ opacity: 0 }, { opacity: 1 }],
      delay: 0,
      duration: X,
      easing: 'linear',
    });
    specs.push({
      part: 'note-from',
      keyframes: [
        { offset: 0, opacity: 1 },
        { offset: 0.5, opacity: 1 },
        { offset: 1, opacity: 0 },
      ],
      delay: 0,
      duration: X,
      easing: 'linear',
    });
  }
  const na = behindOf(a);
  const nb = behindOf(b);
  if (na !== nb) {
    specs.push({
      part: `count:${String(na)}`,
      keyframes: [{ opacity: 1 }, { opacity: 0 }],
      delay: 0,
      duration: X,
      easing: 'linear',
    });
    specs.push({
      part: `count:${String(nb)}`,
      keyframes: [{ opacity: 0 }, { opacity: 1 }],
      delay: 0,
      duration: X,
      easing: 'linear',
    });
  }
  return { specs, stamps: [], voyage: null, total: endOf(specs) };
}

function endOf(specs: readonly MotionSpec[]): number {
  return specs.reduce((m, s) => Math.max(m, s.delay + s.duration * (s.iterations ?? 1)), 0);
}

/**
 * Idle life after a settle (MOTION.md: 5 s in all, once, then rest): after `MOTION.IDLE_DELAY`, the gold ring's glow
 * breathes twice (unless his stop is sealed), the moored ship bobs once, and the fog drifts 8 px one way from `fogFrom`
 * (back to 0 if it had drifted). Glow and ship return to rest; the fog's end is written by the caller.
 */
export function planIdle(position: ChartPosition, fogFrom: number): { specs: MotionSpec[]; fogTo: number } {
  const m = mooring(position.at);
  const delay = MOTION.IDLE_DELAY;
  const specs: MotionSpec[] = [];
  if (!position.done.includes(position.at))
    specs.push({
      part: `glow:${String(position.at)}`,
      keyframes: [{ opacity: 0.35, easing: 'ease-in-out' }, { opacity: 0.8, easing: 'ease-in-out' }, { opacity: 0.35 }],
      delay,
      duration: 2500,
      iterations: 2,
      easing: 'linear',
      fill: 'none',
    });
  specs.push({
    part: 'ship',
    keyframes: [
      { offset: 0, transform: shipTransform(m.x, m.y, 0, m.f), easing: 'ease-in-out' },
      { offset: 0.25, transform: shipTransform(m.x, m.y - 0.75, -0.8, m.f), easing: 'ease-in-out' },
      { offset: 0.5, transform: shipTransform(m.x, m.y - 1.5, 0, m.f), easing: 'ease-in-out' },
      { offset: 0.75, transform: shipTransform(m.x, m.y - 0.75, 0.8, m.f), easing: 'ease-in-out' },
      { offset: 1, transform: shipTransform(m.x, m.y, 0, m.f) },
    ],
    delay,
    duration: 4200,
    easing: 'linear',
    fill: 'none',
  });
  const fogTo = fogFrom > 4 ? 0 : 8;
  specs.push({
    part: 'fog',
    keyframes: [{ transform: `translateX(${String(fogFrom)}px)` }, { transform: `translateX(${String(fogTo)}px)` }],
    delay,
    duration: 5000,
    easing: 'ease-in-out',
  });
  return { specs, fogTo };
}

// ------------------------------------------------------------------ the DOM side

type Styled = Element & ElementCSSInlineStyle;

const isStyled = (el: Element): el is Styled => 'style' in el;

/** The chart's parts by name (`done:3`, `cloth`…), found inside `root` only, by their `data-part` and `data-stop`. */
export function chartParts(root: Element): Map<string, Styled[]> {
  const parts = new Map<string, Styled[]>();
  for (const el of root.querySelectorAll('[data-part]')) {
    if (!isStyled(el)) continue;
    const stop = el.getAttribute('data-stop');
    const key = `${el.getAttribute('data-part') ?? ''}${stop === null ? '' : `:${stop}`}`;
    const list = parts.get(key);
    if (list) list.push(el);
    else parts.set(key, [el]);
  }
  return parts;
}

/** Writes `look` into the parts' inline styles (an empty value removes the property). */
export function commitLook(parts: ReadonlyMap<string, readonly Styled[]>, look: ReadonlyMap<string, PartStyle>): void {
  for (const [key, style] of look)
    for (const el of parts.get(key) ?? [])
      for (const [prop, value] of Object.entries(style)) {
        if (value === '') el.style.removeProperty(prop);
        else el.style.setProperty(prop, value);
      }
}

/** A move or idle life being played: its animations, a promise of whether all of them finished, and its controls. */
export interface MotionHandle {
  readonly animations: readonly Animation[];
  /** True once every animation finished; false if any was cancelled. */
  readonly finished: Promise<boolean>;
  pause(): void;
  play(): void;
  cancel(): void;
}

/**
 * Plays `specs` on the parts they name; a spec whose part isn't in the chart is skipped. `id` names the animations (in
 * the browser's tools and `document.getAnimations()`): `journey-step` or `journey-idle`.
 */
export function playSpecs(
  parts: ReadonlyMap<string, readonly Styled[]>,
  specs: readonly MotionSpec[],
  id?: string,
): MotionHandle {
  const animations: Animation[] = [];
  for (const spec of specs)
    for (const el of parts.get(spec.part) ?? [])
      animations.push(
        el.animate([...spec.keyframes], {
          delay: spec.delay,
          duration: spec.duration,
          easing: spec.easing,
          iterations: spec.iterations ?? 1,
          fill: spec.fill ?? 'both',
          ...(id === undefined ? {} : { id }),
        }),
      );
  return {
    animations,
    finished: Promise.all(animations.map((a) => a.finished)).then(
      () => true,
      () => false,
    ),
    pause: () => {
      for (const a of animations) if (a.playState === 'running') a.pause();
    },
    play: () => {
      for (const a of animations) if (a.playState === 'paused') a.play();
    },
    cancel: () => {
      for (const a of animations) a.cancel();
    },
  };
}
