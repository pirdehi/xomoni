// The pocket atlas's motion (#736): the cards' part of the design library's round4/MOTION.md, ported from the approved
// phone board's script (round4/final_phone.py) to the website. Every look a stage can have is drawn by the component
// (`journey-cards.tsx`); this engine only shows, hides, moves and fades it, with the Web Animations API, inside the
// component's own root: it finds the parts by their data attributes there and nowhere else.
//
// A step forward holds, stamps the stop left (if it was sealed), turns the carousel (sampled into keyframes every 16 ms)
// while the gold ring moves along the road strip, stamps every stop sealed on the way as it passes it, and arrives: the
// gold ring pops and the chip changes. Since 2026-12-17 the strip has no traveller and no counter: the parts the engine
// looks for and doesn't find are left alone. Back, and for a person
// who asked for less motion, it is a 240 ms cross-fade. When a step ends its final look is written into the DOM and its
// animations are cancelled in the same frame, so nothing is left with `fill: 'forwards'`. Then the gold ring's glow
// breathes twice (5 s in all) and everything rests. Inside a card's map nothing animates opacity or transform (a
// leaning card cut into layers would shift its line art by a pixel): seals stamp through their geometry and fade
// through their fill and stroke alpha, as the board does.
import type { JourneyPosition } from '../domain/journey-map';
import { CARDS_GEOMETRY as G } from './journey-cards-geometry';

/** How many cards and stops the atlas has. */
export const CARD_COUNT = 11;

/** A stage as the motion sees it: where the traveller stands, the stops sealed, and how far into his stop he is. */
export interface CardsStage {
  readonly at: number;
  readonly done: ReadonlySet<number>;
  /** 0 to 1: how much of the stop's test is answered (its gold ring's arc). */
  readonly prog: number;
}

/** A stop's mark: sealed, the gold ring of the stop the traveller stands at, or a numbered circle ahead. */
export type MarkLook = 'done' | 'now' | 'ahead';

/** A card's chip: a mark's look, or content help's *Not open yet*. */
export type ChipLook = MarkLook | 'closed';

/** The motion's timings and curves (MOTION.md's tokens), in ms. */
export const TIMING = {
  hold: 450,
  stamp: 520,
  impact: 286,
  ink: 450,
  wash: 700,
  ringOut: 200,
  ringIn: 420,
  label: 240,
  tick: 360,
  gap: 160,
  fade: 240,
  walkOut: 300,
  walkIn: 360,
  pop: 260,
  arc: 700,
  breath: 2500,
  breaths: 2,
  settle: 'cubic-bezier(.22,1,.36,1)',
  out: 'cubic-bezier(.33,1,.68,1)',
  drop: 'cubic-bezier(.55,0,.85,.35)',
  walkAway: 'cubic-bezier(.32,0,.67,0)',
  travel: [0.65, 0, 0.35, 1],
  gentle: [0.45, 0, 0.55, 1],
  glide: [0.22, 1, 0.36, 1],
} as const;

/** The stamp's frames: scale and turn about the stop (opacity rides with them, see `stampFx`). */
const STAMP_FRAMES: readonly GeoFrame[] = [
  { o: 0, s: 1.7, a: -14, e: TIMING.drop },
  { o: 0.55, s: 0.92, a: 3, e: TIMING.out },
  { o: 0.78, s: 1.04, a: 0, e: TIMING.out },
  { o: 1, s: 1, a: 0 },
];

/** The gold ring's arrival: .6 → 1.08 → 1. */
const RING_FRAMES: readonly GeoFrame[] = [
  { o: 0, s: 0.6, a: 0, e: TIMING.settle },
  { o: 0.6, s: 1.08, a: 0, e: TIMING.settle },
  { o: 1, s: 1, a: 0 },
];

/** How far the glow breathes: from its alpha at rest (.35 on MOTION.md's scale) to .8. */
const IDLE_PEAK = 0.8 / 0.35;

/** A stage from a map's position. */
export function stageOf(position: JourneyPosition): CardsStage {
  return { at: position.at, done: new Set(position.done), prog: position.progress ?? 0 };
}

/** How stop `i` looks at `stage`. */
export function lookOf(stage: CardsStage, i: number): MarkLook {
  if (stage.done.has(i)) return 'done';
  return i === stage.at ? 'now' : 'ahead';
}

/** Card `j`'s chip at `stage`: content help (10) is never open. */
export function chipOf(stage: CardsStage, j: number): ChipLook {
  return j === CARD_COUNT - 1 ? 'closed' : lookOf(stage, j);
}

/** *N of 10 stops behind you*: the stops sealed past the start. */
export function countOf(stage: CardsStage): number {
  return [...stage.done].filter((i) => i >= 1).length;
}

/** A card's lean at carousel position `s` (in cards): its transform, opacity, stacking and its parts' fades. */
export interface Lean {
  readonly t: string;
  readonly op: number;
  readonly z: number;
  /** The map's slide inside the card's window. */
  readonly shift: string;
  /** The text the middle card shows, and the side cards' shorter text on either side. */
  readonly big: number;
  readonly before: number;
  readonly after: number;
  /** The lifted card's shadow. */
  readonly lift: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * Card `j`'s lean when the carousel stands at `s`, as the sketch has it: a neighbour is 200 px wide (scale .847),
 * turned 4° and 9.5 px lower; cards further out slide in behind it and fade.
 */
export function lean(j: number, s: number): Lean {
  const d = j - s;
  const a = Math.abs(d);
  const u = Math.min(a, 1);
  const sg = d < 0 ? -1 : 1;
  const far = Math.max(0, a - 1);
  const tx = -sg * 85 * Math.min(far, 2);
  const side = clamp01((a - 0.32) / 0.4);
  return {
    t: `translate(${tx.toFixed(2)}px, ${(9.5 * u).toFixed(2)}px) rotate(${(4 * Math.max(-1, Math.min(1, d))).toFixed(3)}deg) scale(${(1 - 0.153 * u).toFixed(4)})`,
    op: clamp01(1 - far / 0.6),
    z: Math.round(100 - a * 10),
    shift: `translateX(${(d < 0 ? -43 * u : 86 * u).toFixed(2)}px)`,
    big: 1 - clamp01((a - 0.12) / 0.4),
    before: d < 0 ? side : 0,
    after: d > 0 ? side : 0,
    lift: 1 - u,
  };
}

/** Dot `k`'s width when the carousel stands at `s`: 7 px, 18 px for the card in the middle. */
export function dotWidth(k: number, s: number): number {
  return 7 + 11 * Math.max(0, 1 - Math.abs(s - k));
}

/** Dot `k`'s colour when the carousel stands at `s`: pale, ink for the card in the middle. */
export function dotColour(k: number, s: number): string {
  const w = Math.max(0, 1 - Math.abs(s - k));
  const from = [201, 207, 218];
  const to = [22, 27, 61];
  return `rgb(${from.map((x, i) => Math.round(x + ((to[i] ?? x) - x) * w)).join(', ')})`;
}

/** Where along the chart's road position `p` (in stops, fractional while he walks) is, 0 to 1. */
export function fracAt(p: number): number {
  const f = G.frac;
  if (p <= 0) return f[0];
  if (p >= 9) return f[9];
  const i = Math.floor(p);
  const lo = f[i] ?? 0;
  const hi = f[i + 1] ?? lo;
  return lo + (hi - lo) * (p - i);
}

/** The strip's red road's dash offset (pathLength 1000) with the traveller at `p`. */
export function stripRoad(p: number): number {
  return 1000 - (1000 * Math.min(Math.max(p, 0), 9)) / 9;
}

/** A card's red road's dash offset (pathLength 1000) with the traveller at `p`. */
export function cardRoad(p: number): number {
  return 1000 * (1 - fracAt(p));
}

/** The strip traveller's transform at `p`, lifted by `bob` px (negative is up). */
export function stripTransform(p: number, bob = 0): string {
  return `translate(${(G.strip.dx * p).toFixed(2)}px, ${(bob === 0 ? 0 : bob).toFixed(2)}px)`;
}

/** A cubic-bezier easing as a function of progress (0 to 1), as CSS draws it. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const fx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const fy = (t: number) => ((ay * t + by) * t + cy) * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 48; i++) {
      const v = fx(t);
      if (Math.abs(v - x) < 1e-7) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return fy(t);
  };
}

/** The progress (0 to 1) at which an increasing easing reaches `y`: when the traveller passes a stop. */
export function invertEase(ease: (x: number) => number, y: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (ease(mid) < y) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** How long the traveller walks `stops` stops: MOTION.md's TRAVEL, `clamp(560 + 2.4·px, 900, 2600)` ms. */
export function travelDuration(stops: number): number {
  return Math.min(2600, Math.max(900, 560 + 2.4 * Math.abs(stops) * G.pitch));
}

/**
 * A path drawn with M, L, H, V, Q, C and Z (absolute) scaled by `s` and turned by `a` degrees about the origin (the
 * stop), with H and V written as L so every frame of a stamp has the same commands. Throws for any other command.
 */
export function transformPath(d: string, s: number, a: number): string {
  const c = Math.cos((a * Math.PI) / 180) * s;
  const sn = Math.sin((a * Math.PI) / 180) * s;
  const P = (x: number, y: number) => `${(c * x - sn * y).toFixed(3)} ${(sn * x + c * y).toFixed(3)}`;
  const tok = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: string[] = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let x0 = 0;
  let y0 = 0;
  const nx = () => Number(tok[i++]);
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i] ?? '')) cmd = tok[i++] ?? '';
    if (cmd === 'M') {
      x = nx();
      y = nx();
      x0 = x;
      y0 = y;
      out.push(`M${P(x, y)}`);
      cmd = 'L';
    } else if (cmd === 'L') {
      x = nx();
      y = nx();
      out.push(`L${P(x, y)}`);
    } else if (cmd === 'H') {
      x = nx();
      out.push(`L${P(x, y)}`);
    } else if (cmd === 'V') {
      y = nx();
      out.push(`L${P(x, y)}`);
    } else if (cmd === 'Q') {
      const ax = nx();
      const ay = nx();
      x = nx();
      y = nx();
      out.push(`Q${P(ax, ay)} ${P(x, y)}`);
    } else if (cmd === 'C') {
      const ax = nx();
      const ay = nx();
      const bx = nx();
      const by = nx();
      x = nx();
      y = nx();
      out.push(`C${P(ax, ay)} ${P(bx, by)} ${P(x, y)}`);
    } else if (cmd === 'Z' || cmd === 'z') {
      out.push('Z');
      x = x0;
      y = y0;
    } else throw new Error(`transformPath can't follow "${cmd}" in "${d}".`);
  }
  return out.join('');
}

/** Whether a title takes two lines in a card's text box at 25 px, by its characters' measured advances. */
export function titleLines(title: string): 1 | 2 {
  const widths: Readonly<Record<string, number>> = G.titleWidths;
  const space = widths[' '] ?? 6;
  let line = 0;
  for (const word of title.split(' ')) {
    let w = 0;
    for (const ch of word) w += widths[ch] ?? 13;
    if (line > 0 && line + space + w > G.titleBox) return 2;
    line += (line > 0 ? space : 0) + w;
  }
  return 1;
}

/** One frame of a geometric change: at offset `o`, scale `s` and turn `a`, eased by `e` to the next. */
interface GeoFrame {
  readonly o: number;
  readonly s: number;
  readonly a: number;
  readonly e?: string;
}

type Styled = HTMLElement | SVGElement;
type StyleMap = Map<Styled, Record<string, string | number>>;
type Add = (e: Styled | null | undefined, kf: Keyframe[], delay: number, dur: number, easing?: string) => void;

interface Part {
  readonly e: SVGElement;
  readonly k: 'c' | 'p' | 't';
  readonly r: number;
  readonly cx: number;
  readonly cy: number;
  readonly sw: number;
  readonly d: string;
  readonly fs: number;
  readonly y: number;
}
interface Mark {
  readonly e: SVGElement;
  readonly card: number;
  readonly stop: number;
  readonly look: MarkLook;
  readonly glow: SVGElement | null;
  parts: Part[] | null;
}
interface Ink {
  readonly e: SVGElement;
  readonly stop: number;
  readonly r: number;
  readonly sw: number;
}
interface ByStop {
  readonly e: Styled;
  readonly stop: number;
}
interface Glow extends ByStop {
  readonly r: number;
}
interface ByLook {
  readonly e: Styled;
  readonly card: number;
  readonly look: string;
}
interface Elements {
  readonly scroller: HTMLElement;
  readonly track: HTMLElement;
  readonly cards: (Styled | undefined)[];
  readonly lift: (Styled | undefined)[];
  readonly shift: (Styled | undefined)[];
  readonly text: { big?: Styled; before?: Styled; after?: Styled }[];
  readonly marks: Mark[];
  readonly inks: Ink[];
  readonly arcs: ByStop[];
  readonly glows: Glow[];
  readonly washes: ByStop[];
  readonly d8: Styled[];
  readonly roads: { readonly e: Styled; readonly strip: boolean; readonly card: number }[];
  readonly roadS: Styled | null;
  readonly ghost: Styled | null;
  readonly stripTrav: Styled | null;
  readonly ctrav: (Styled | undefined)[];
  readonly chips: ByLook[];
  readonly side: ByLook[];
  readonly count: { readonly e: Styled; readonly n: number }[];
  readonly hint: Styled | null;
  readonly back: HTMLElement | null;
  readonly dots: (Styled | undefined)[];
  readonly views: (Styled | undefined)[];
}

/** What the engine tells its component. */
export interface CardsMotionHooks {
  /** Whether the person asked for less motion (read live). */
  readonly reduced: () => boolean;
  /** Whether the cards are the layout on screen (read live): no idle life while they aren't. */
  readonly shown: () => boolean;
  /** The map shows `stage` and nothing moves but the idle life. */
  readonly onSettle: (stage: CardsStage) => void;
  /** The card in the middle changed. */
  readonly onView: (card: number) => void;
}

/** How a move plays: the whole choreography, or a 240 ms cross-fade. */
export type CardsMove = 'forward' | 'fade';

const kebab = (k: string) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** Whether the browser has the Web Animations API; without it every move jumps to its end. */
const canAnimate = (e: Element) => typeof (e as Partial<Pick<Element, 'animate'>>).animate === 'function';

/**
 * The cards' motion, bound to one component's root. `init` takes over the look the component drew; `go` plays a move
 * to a stage, `jumpTo` shows one at once; the pointer, wheel, key and scroll handlers move the carousel by hand.
 * `destroy` cancels everything it started.
 */
export class CardsMotion {
  private readonly root: HTMLElement;
  private readonly hooks: CardsMotionHooks;
  private el: Elements | null = null;
  private cur: CardsStage | null = null;
  private step: { readonly to: CardsStage; readonly anims: Animation[] } | null = null;
  private idle: Animation[] = [];
  private readonly views = new Map<Styled, Animation>();
  private viewed = -1;
  private raf = 0;
  private tween = 0;
  private drag: {
    id: number;
    mouse: boolean;
    x: number;
    left: number;
    moved: boolean;
    t: number;
    lastX: number;
    v: number;
    card: number;
  } | null = null;
  private suppress = 0;
  private tapped = 0;

  /** An engine for the cards drawn under `root`. */
  constructor(root: HTMLElement, hooks: CardsMotionHooks) {
    this.root = root;
    this.hooks = hooks;
  }

  /** The stage on show (or being moved to). */
  get stage(): CardsStage | null {
    return this.step?.to ?? this.cur;
  }

  /** Finds the parts again (after the component drew something new) without changing what shows. */
  collect(): void {
    const r = this.root;
    const all = <T extends Element = Styled>(s: string) => Array.from(r.querySelectorAll<T & Element>(s));
    const num = (v: string | undefined) => (v === undefined ? -1 : Number(v));
    const one = (s: string) => r.querySelector<Styled>(s);
    const oneHtml = (s: string) => r.querySelector<HTMLElement>(s);
    const scroller = oneHtml('[data-scroller]');
    const track = oneHtml('[data-track]');
    if (!scroller || !track) throw new Error('The cards have no carousel to move.');
    const indexed = (s: string, key: string): (Styled | undefined)[] => {
      const out: (Styled | undefined)[] = [];
      for (const e of all(s)) out[num(e.dataset[key])] = e;
      return out;
    };
    const text: Elements['text'] = [];
    for (const e of all('[data-text]')) {
      const j = num(e.dataset.in);
      const slot = (text[j] ??= {});
      const which = e.dataset.text;
      if (which === 'big' || which === 'before' || which === 'after') slot[which] = e;
    }
    const looks = new Set<string>(['done', 'now', 'ahead']);
    this.el = {
      scroller,
      track,
      cards: indexed('[data-card]', 'card'),
      lift: indexed('[data-lift]', 'lift'),
      shift: indexed('[data-shift]', 'shift'),
      text,
      marks: all<SVGElement>('[data-m]').flatMap((e) =>
        looks.has(e.dataset.look ?? '')
          ? [
              {
                e,
                card: num(e.dataset.in),
                stop: num(e.dataset.stop),
                look: e.dataset.look as MarkLook,
                glow: e.querySelector<SVGElement>('[data-glow]'),
                parts: null,
              },
            ]
          : [],
      ),
      inks: all<SVGElement>('[data-ink]').map((e) => ({
        e,
        stop: num(e.dataset.stop),
        r: Number(e.getAttribute('r')),
        sw: Number(e.getAttribute('stroke-width')),
      })),
      arcs: all('[data-arc]').map((e) => ({ e, stop: num(e.dataset.stop) })),
      glows: all('[data-glow]').map((e) => ({ e, stop: num(e.dataset.stop), r: Number(e.dataset.r) })),
      washes: all('[data-wash]').map((e) => ({ e, stop: num(e.dataset.wash) })),
      d8: all('[data-d8]'),
      roads: all('[data-road]').map((e) => ({ e, strip: e.dataset.road === 's', card: num(e.dataset.in) })),
      roadS: one('[data-road="s"]'),
      ghost: one('[data-ghost]'),
      stripTrav: one('[data-trav="s"]'),
      ctrav: indexed('[data-trav="c"]', 'in'),
      chips: all('[data-chip]').map((e) => ({ e, card: num(e.dataset.in), look: e.dataset.chip ?? '' })),
      side: all('[data-side]').map((e) => ({ e, card: num(e.dataset.in), look: e.dataset.side ?? '' })),
      count: all('[data-count]').map((e) => ({ e, n: num(e.dataset.count) })),
      hint: one('[data-hint]'),
      back: oneHtml('[data-back]'),
      dots: indexed('[data-dot]', 'dot'),
      views: indexed('[data-view]', 'view'),
    };
  }

  /** Takes over the look the component drew for `stage`: writes it, centres its card and turns snapping on. */
  init(stage: CardsStage): void {
    this.collect();
    this.cur = stage;
    this.apply(stage, stage.at);
    this.snapOn();
  }

  // ---------------------------------------------------------------- what a stage looks like
  /** Where the carousel stands, in cards. */
  viewPos(): number {
    return this.el ? this.el.scroller.scrollLeft / G.pitch : 0;
  }

  /** Every part's settled style for `st`, with the carousel at `s` and its track shifted by `trackShift` px. */
  private styleMap(st: CardsStage, s: number, trackShift = 0): StyleMap {
    const el = this.need();
    const m: StyleMap = new Map();
    const put = (e: Styled | null | undefined, k: string, v: string | number) => {
      if (!e) return;
      let o = m.get(e);
      if (!o) {
        o = {};
        m.set(e, o);
      }
      o[k] = v;
    };
    for (const x of el.marks) {
      const v = x.look === lookOf(st, x.stop) ? 1 : 0;
      put(x.e, 'fillOpacity', v);
      put(x.e, 'strokeOpacity', v);
    }
    for (const x of el.glows) put(x.e, 'fillOpacity', lookOf(st, x.stop) === 'now' ? x.r : 0);
    for (const x of el.inks) put(x.e, 'strokeOpacity', 0);
    for (const x of el.arcs) put(x.e, 'strokeDashoffset', x.stop === st.at ? 100 - 100 * st.prog : 100);
    for (const x of el.washes) {
      const on = st.done.has(x.stop);
      put(x.e, 'fillOpacity', on ? G.washFill : 0);
      put(x.e, 'strokeOpacity', on ? G.washStroke : 0);
    }
    for (const e of el.d8) {
      const v = st.done.has(8) ? 1 : 0;
      put(e, 'fillOpacity', v);
      put(e, 'strokeOpacity', v);
    }
    for (const x of el.roads) put(x.e, 'strokeDashoffset', x.strip ? stripRoad(st.at) : cardRoad(st.at));
    put(el.stripTrav, 'transform', stripTransform(st.at));
    el.ctrav.forEach((e, j) => {
      put(e, 'opacity', j === st.at ? 1 : 0);
      put(e, 'transform', 'translate(0px, 0px)');
    });
    for (const x of el.chips) {
      put(x.e, 'opacity', x.look === chipOf(st, x.card) ? 1 : 0);
      put(x.e, 'transform', 'scale(1)');
    }
    for (const x of el.side) put(x.e, 'opacity', x.look === chipOf(st, x.card) ? 1 : 0);
    const cnt = countOf(st);
    for (const x of el.count) {
      put(x.e, 'opacity', x.n === cnt ? 1 : 0);
      put(x.e, 'transform', 'translateY(0px)');
    }
    const v = Math.round(s);
    const away = v !== st.at;
    put(el.hint, 'opacity', away ? 0 : 1);
    put(el.back, 'opacity', away ? 1 : 0);
    el.views.forEach((e, k) => put(e, 'opacity', away && k === v ? 1 : 0));
    put(el.track, 'transform', `translateX(${trackShift.toFixed(2)}px)`);
    for (let j = 0; j < CARD_COUNT; j++) this.putCard(put, j, s);
    for (let k = 0; k < CARD_COUNT; k++) {
      put(el.dots[k], 'width', `${dotWidth(k, s).toFixed(2)}px`);
      put(el.dots[k], 'backgroundColor', dotColour(k, s));
    }
    return m;
  }

  private putCard(put: (e: Styled | null | undefined, k: string, v: string | number) => void, j: number, s: number) {
    const el = this.need();
    const L = lean(j, s);
    put(el.cards[j], 'transform', L.t);
    put(el.cards[j], 'opacity', L.op);
    put(el.cards[j], 'zIndex', String(L.z));
    put(el.shift[j], 'transform', L.shift);
    put(el.text[j]?.big, 'opacity', L.big);
    put(el.text[j]?.before, 'opacity', L.before);
    put(el.text[j]?.after, 'opacity', L.after);
    put(el.lift[j], 'opacity', L.lift);
  }

  private write(m: StyleMap): void {
    m.forEach((props, e) => {
      for (const [k, v] of Object.entries(props)) e.style.setProperty(kebab(k), String(v));
    });
  }

  /** Only the back link that shows can be reached or clicked. */
  private links(): void {
    const back = this.el?.back;
    if (!back) return;
    const on = Number(back.style.opacity || '0') > 0.5;
    back.style.pointerEvents = on ? 'auto' : 'none';
    back.tabIndex = on ? 0 : -1;
    back.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  private apply(st: CardsStage, s: number): void {
    const el = this.need();
    for (const a of this.views.values()) a.cancel();
    this.views.clear();
    this.write(this.styleMap(st, s));
    this.links();
    this.setViewed(Math.round(s));
    el.scroller.style.scrollSnapType = 'none';
    el.scroller.scrollLeft = s * G.pitch;
  }

  /**
   * Snapping back on once nothing moves the track: a snapping scroller re-snaps whenever its content moves, so during a
   * step it would follow the track's transform, and jump a card when the transform goes.
   */
  private snapOn(): void {
    if (this.el && !this.step && !this.drag && !this.tween) this.el.scroller.style.scrollSnapType = 'x mandatory';
  }

  private setViewed(v: number): void {
    if (v === this.viewed) return;
    this.viewed = v;
    this.hooks.onView(v);
  }

  // ---------------------------------------------------------------- the public moves
  /** Shows `stage` at once, its card in the middle, and settles. */
  jumpTo(stage: CardsStage): void {
    if (!this.el) return;
    this.cancelStep();
    this.stopTween();
    this.stopIdle();
    this.cur = stage;
    this.apply(stage, stage.at);
    this.snapOn();
    this.settled();
  }

  /** Moves from the stage on show to `stage`: the whole step, or a cross-fade (always, for less motion). */
  go(stage: CardsStage, move: CardsMove): void {
    if (!this.el) return;
    if (this.step) this.finishNow();
    this.stopTween();
    const from = this.cur;
    if (!from) {
      this.jumpTo(stage);
      return;
    }
    if (!canAnimate(this.need().scroller)) {
      this.jumpTo(stage);
      return;
    }
    this.stopIdle();
    this.need().scroller.style.scrollSnapType = 'none';
    if (move === 'fade' || this.hooks.reduced()) this.crossfade(from, stage);
    else this.forward(from, stage);
  }

  /** Ends a step at once, in its final look. */
  finishNow(): void {
    this.commit();
  }

  /** The person's system asked for less motion: a step jumps to its end, the idle life stops. */
  reducedChanged(): void {
    if (!this.hooks.reduced()) return;
    if (this.step) this.finishNow();
    this.stopIdle();
  }

  /** The cards became the layout on screen again, or stopped being it. */
  shownChanged(): void {
    if (!this.el) return;
    if (!this.hooks.shown()) {
      if (this.step) this.finishNow();
      this.stopIdle();
      return;
    }
    // a carousel that was hidden lost its scroll position
    if (this.cur && !this.step) {
      this.apply(this.cur, this.cur.at);
      this.snapOn();
    }
  }

  /** The page was hidden (a step ends at once, the idle life pauses) or shown again (it carries on). */
  visibility(hidden: boolean): void {
    if (hidden && this.step) this.finishNow();
    for (const a of this.idle) {
      if (a.playState === 'finished' || a.playState === 'idle') continue;
      if (hidden) a.pause();
      else a.play();
    }
  }

  /** Cancels everything this engine started and forgets its root. */
  destroy(): void {
    this.cancelStep();
    this.stopIdle();
    this.stopTween();
    for (const a of this.views.values()) a.cancel();
    this.views.clear();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.el = null;
  }

  private need(): Elements {
    if (!this.el) throw new Error('The cards’ motion has no parts: call init first.');
    return this.el;
  }

  private cancelStep(): void {
    const s = this.step;
    this.step = null;
    if (s) for (const a of s.anims) a.cancel();
  }

  // ---------------------------------------------------------------- shapes that stamp without a transform
  private partsOf(x: Mark): Part[] {
    if (x.parts) return x.parts;
    const out: Part[] = [];
    for (const p of Array.from(x.e.querySelectorAll<SVGElement>('circle, path, tspan'))) {
      const tag = p.tagName.toLowerCase();
      const base = { e: p, r: 0, cx: 0, cy: 0, sw: 0, d: '', fs: 0, y: 0 };
      if (tag === 'tspan') {
        const t = p.parentElement;
        out.push({
          ...base,
          k: 't',
          fs: Number.parseFloat(t?.getAttribute('font-size') ?? '0'),
          y: Number.parseFloat(t?.getAttribute('y') ?? '0'),
        });
        continue;
      }
      const sw = Number.parseFloat(getComputedStyle(p).strokeWidth) || 0;
      if (tag === 'circle')
        out.push({
          ...base,
          k: 'c',
          r: Number(p.getAttribute('r')),
          cx: Number(p.getAttribute('cx') ?? 0),
          cy: Number(p.getAttribute('cy') ?? 0),
          sw,
        });
      else out.push({ ...base, k: 'p', d: p.getAttribute('d') ?? '', sw });
    }
    x.parts = out;
    return out;
  }

  /** Scales and turns a mark's shapes about its stop through their own geometry, frame by frame. */
  private geo(add: Add, x: Mark, frames: readonly GeoFrame[], delay: number, dur: number): void {
    for (const p of this.partsOf(x)) {
      const kf = frames.map((f) => {
        const o: Keyframe = { offset: f.o };
        if (p.k === 'c') {
          o.r = `${(p.r * f.s).toFixed(3)}px`;
          o.strokeWidth = `${(p.sw * f.s).toFixed(3)}px`;
          if (p.cx || p.cy) {
            const c = Math.cos((f.a * Math.PI) / 180) * f.s;
            const sn = Math.sin((f.a * Math.PI) / 180) * f.s;
            o.cx = `${(c * p.cx - sn * p.cy).toFixed(3)}px`;
            o.cy = `${(sn * p.cx + c * p.cy).toFixed(3)}px`;
          }
        } else if (p.k === 'p') {
          o.d = `path("${transformPath(p.d, f.s, f.a)}")`;
          o.strokeWidth = `${(p.sw * f.s).toFixed(3)}px`;
        } else {
          o.fontSize = `${(p.fs * f.s).toFixed(3)}px`;
          o.baselineShift = `${(-(f.s - 1) * p.y).toFixed(3)}px`;
        }
        if (f.e) o.easing = f.e;
        return o;
      });
      add(p.e, kf, delay, dur);
    }
  }

  /** A look's shapes appear or go through the alpha they inherit; its glow keeps its own. */
  private fade(
    add: Add,
    x: Mark,
    kf: readonly { o: number; v: number; e?: string }[],
    delay: number,
    dur: number,
    easing?: string,
  ): void {
    add(
      x.e,
      kf.map((f) => ({ offset: f.o, fillOpacity: f.v, strokeOpacity: f.v, easing: f.e ?? 'linear' })),
      delay,
      dur,
      easing,
    );
    const g = x.glow ? this.need().glows.find((q) => q.e === x.glow) : undefined;
    if (g)
      add(
        g.e,
        kf.map((f) => ({ offset: f.o, fillOpacity: f.v * g.r, easing: f.e ?? 'linear' })),
        delay,
        dur,
        easing,
      );
  }

  // ---------------------------------------------------------------- a step forward (MOTION.md)
  private forward(A: CardsStage, B: CardsStage): void {
    const el = this.need();
    const T = TIMING;
    const anims: Animation[] = [];
    const add: Add = (e, kf, delay, dur, easing) => {
      if (!e) return;
      anims.push(
        e.animate(kf, {
          delay: Math.max(0, delay),
          duration: Math.max(1, dur),
          easing: easing ?? 'linear',
          fill: 'both',
        }),
      );
    };
    const newly = [...B.done].filter((i) => !A.done.has(i)).sort((a, b) => a - b);
    const s0 = this.viewPos();
    const moves = B.at !== A.at;
    const impacts = new Map<number, number>();
    let dep: number = T.hold;
    if (moves && newly.includes(A.at)) {
      impacts.set(A.at, T.hold + T.impact);
      dep = T.hold + T.stamp;
    }
    let arr = dep;
    if (moves) {
      const span = B.at - A.at;
      const dur = travelDuration(Math.max(Math.abs(span), Math.abs(B.at - s0)));
      const curve: readonly [number, number, number, number] = Math.abs(span) >= 3 ? T.gentle : T.travel;
      const ease = cubicBezier(...curve);
      arr = dep + dur;
      const N = Math.max(8, Math.ceil(dur / 16));
      const U: number[] = [];
      const E: number[] = [];
      for (let k = 0; k <= N; k++) {
        U.push(k / N);
        E.push(ease(k / N));
      }
      const pAt = (e: number) => A.at + span * e;
      const steps = Math.max(1, Math.round(dur / 240));
      add(
        el.stripTrav,
        U.map((u, k) => ({
          offset: u,
          transform: stripTransform(pAt(E[k] ?? 0), -2 * Math.abs(Math.sin(Math.PI * steps * u))),
        })),
        dep,
        dur,
      );
      // the cards' roads that can be seen while he walks: those between his two stops and one either side
      const lo = Math.min(A.at, B.at) - 1;
      const hi = Math.max(A.at, B.at) + 1;
      for (const x of el.roads) {
        if (!x.strip && (x.card < lo || x.card > hi)) continue;
        add(
          x.e,
          U.map((u, k) => ({
            offset: u,
            strokeDashoffset: x.strip ? stripRoad(pAt(E[k] ?? 0)) : cardRoad(pAt(E[k] ?? 0)),
          })),
          dep,
          dur,
        );
      }
      for (const i of newly)
        if (i > Math.min(A.at, B.at) && i < Math.max(A.at, B.at))
          impacts.set(i, dep + dur * invertEase(ease, (i - A.at) / span));
      add(
        el.ctrav[A.at],
        [
          { opacity: 1, transform: 'translate(0px, 0px)' },
          { opacity: 0, transform: `translate(${String(G.walk)}px, 0px)` },
        ],
        dep,
        T.walkOut,
        T.walkAway,
      );
      add(
        el.ctrav[B.at],
        [
          { opacity: 0, transform: `translate(${String(-G.walk)}px, 0px)` },
          { opacity: 1, transform: 'translate(0px, 0px)' },
        ],
        arr,
        T.walkIn,
        T.settle,
      );
      this.carousel(add, s0, B.at, dep, dur, ease);
    } else if (Math.abs(s0 - B.at) > 0.001) {
      // the person had swiped away: the cards come back to where they are
      const dur = Math.min(700, Math.max(320, 300 + 0.9 * Math.abs(B.at - s0) * G.pitch));
      this.carousel(add, s0, B.at, T.hold, dur, cubicBezier(...T.glide));
    }
    if (moves && B.done.has(B.at) && newly.includes(B.at)) impacts.set(B.at, arr + T.impact);
    let extra = 0;
    for (const i of newly) {
      if (impacts.has(i)) continue;
      impacts.set(i, (moves ? arr + T.gap : T.hold) + T.gap * extra + T.impact);
      extra++;
    }
    impacts.forEach((at, i) => this.stampFx(add, i, at, A));
    if (moves && !B.done.has(B.at)) {
      for (const x of el.marks) {
        if (x.stop !== B.at) continue;
        if (x.look === 'now') {
          this.geo(add, x, RING_FRAMES, arr, T.ringIn);
          this.fade(
            add,
            x,
            [
              { o: 0, v: 0, e: T.settle },
              { o: 0.6, v: 1 },
              { o: 1, v: 1 },
            ],
            arr,
            T.ringIn,
          );
        } else if (x.look === 'ahead')
          this.fade(
            add,
            x,
            [
              { o: 0, v: 1 },
              { o: 1, v: 0 },
            ],
            arr,
            150,
          );
      }
      this.swap(add, el.chips, B.at, chipOf(A, B.at), 'now', arr, T.label, true);
      this.swap(add, el.side, B.at, chipOf(A, B.at), 'now', arr, T.label);
    }
    const oldProg = A.at === B.at ? A.prog : 0;
    if (B.prog !== oldProg) {
      for (const x of el.arcs)
        if (x.stop === B.at)
          add(
            x.e,
            [{ strokeDashoffset: 100 - 100 * oldProg }, { strokeDashoffset: 100 - 100 * B.prog }],
            moves ? arr + 200 : T.hold,
            T.arc,
            T.out,
          );
    }
    const vals = [...impacts.values()];
    const upd = moves ? arr : vals.length ? Math.max(...vals) : T.hold;
    const ca = countOf(A);
    const cb = countOf(B);
    if (ca !== cb) {
      for (const x of el.count) {
        if (x.n === ca)
          add(
            x.e,
            [
              { opacity: 1, transform: 'translateY(0px)' },
              { opacity: 0, transform: 'translateY(-8px)' },
            ],
            upd,
            T.tick,
            T.out,
          );
        else if (x.n === cb)
          add(
            x.e,
            [
              { opacity: 0, transform: 'translateY(8px)' },
              { opacity: 1, transform: 'translateY(0px)' },
            ],
            upd,
            T.tick,
            T.out,
          );
      }
    }
    if (Math.round(s0) !== A.at) {
      const when = moves ? dep : T.hold;
      add(el.hint, [{ opacity: 0 }, { opacity: 1 }], when, T.label);
      add(el.back, [{ opacity: 1 }, { opacity: 0 }], when, T.label);
      add(el.views[Math.round(s0)], [{ opacity: 1 }, { opacity: 0 }], when, T.label);
    }
    this.startStep(B, anims);
  }

  /** The carousel from `s0` to `s1`: the track's slide and every card's lean, sampled every 16 ms. */
  private carousel(add: Add, s0: number, s1: number, start: number, dur: number, ease: (x: number) => number): void {
    const el = this.need();
    const N = Math.max(8, Math.ceil(dur / 16));
    const U: number[] = [];
    const S: number[] = [];
    for (let k = 0; k <= N; k++) {
      U.push(k / N);
      S.push(s0 + (s1 - s0) * ease(k / N));
    }
    add(
      el.track,
      U.map((u, k) => ({ offset: u, transform: `translateX(${(-((S[k] ?? s0) - s0) * G.pitch).toFixed(2)}px)` })),
      start,
      dur,
    );
    for (let j = 0; j < CARD_COUNT; j++) {
      const Ls = S.map((s) => lean(j, s));
      if (Ls.every((L) => L.op <= 0)) continue;
      const at = (k: number) => Ls[k] ?? lean(j, s1);
      add(
        el.cards[j],
        U.map((u, k) => ({ offset: u, transform: at(k).t, opacity: at(k).op, zIndex: at(k).z })),
        start,
        dur,
      );
      add(
        el.shift[j],
        U.map((u, k) => ({ offset: u, transform: at(k).shift })),
        start,
        dur,
      );
      add(
        el.text[j]?.big,
        U.map((u, k) => ({ offset: u, opacity: at(k).big })),
        start,
        dur,
      );
      add(
        el.text[j]?.before,
        U.map((u, k) => ({ offset: u, opacity: at(k).before })),
        start,
        dur,
      );
      add(
        el.text[j]?.after,
        U.map((u, k) => ({ offset: u, opacity: at(k).after })),
        start,
        dur,
      );
      add(
        el.lift[j],
        U.map((u, k) => ({ offset: u, opacity: at(k).lift })),
        start,
        dur,
      );
    }
    for (let k = 0; k < CARD_COUNT; k++) {
      const W = S.map((s) => dotWidth(k, s));
      const w0 = W[0] ?? 0;
      if (W.every((w) => Math.abs(w - w0) < 0.01)) continue;
      add(
        el.dots[k],
        U.map((u, i) => ({
          offset: u,
          width: `${(W[i] ?? w0).toFixed(2)}px`,
          backgroundColor: dotColour(k, S[i] ?? s0),
        })),
        start,
        dur,
      );
    }
  }

  /** Stop `i` is sealed: its seal stamps with its impact at `impact` ms, ink spreads, its region's wash comes. */
  private stampFx(add: Add, i: number, impact: number, A: CardsStage): void {
    const el = this.need();
    const T = TIMING;
    const start = impact - T.impact;
    const before = lookOf(A, i);
    for (const x of el.marks) {
      if (x.stop !== i) continue;
      if (x.look === 'done') {
        this.geo(add, x, STAMP_FRAMES, start, T.stamp);
        this.fade(
          add,
          x,
          [
            { o: 0, v: 0, e: T.drop },
            { o: 0.55, v: 1 },
            { o: 1, v: 1 },
          ],
          start,
          T.stamp,
        );
      } else if (x.look === before)
        this.fade(
          add,
          x,
          [
            { o: 0, v: 1 },
            { o: 1, v: 0 },
          ],
          impact,
          before === 'now' ? T.ringOut : 120,
        );
    }
    // the ink ring appears at impact (a 2 ms lead-in from nothing, so the backwards fill hides it until then), then
    // spreads and fades
    const lead = 2 / (T.ink + 2);
    for (const x of el.inks) {
      if (x.stop !== i) continue;
      add(
        x.e,
        [
          {
            offset: 0,
            r: `${String(x.r * 0.8)}px`,
            strokeWidth: `${String(x.sw * 0.8)}px`,
            strokeOpacity: 0,
            easing: 'linear',
          },
          {
            offset: lead,
            r: `${String(x.r * 0.8)}px`,
            strokeWidth: `${String(x.sw * 0.8)}px`,
            strokeOpacity: 0.5,
            easing: T.out,
          },
          { offset: 1, r: `${String(x.r * 1.6)}px`, strokeWidth: `${String(x.sw * 1.6)}px`, strokeOpacity: 0 },
        ],
        impact - 2,
        T.ink + 2,
      );
    }
    for (const x of el.washes)
      if (x.stop === i)
        add(
          x.e,
          [
            { fillOpacity: 0, strokeOpacity: 0 },
            { fillOpacity: G.washFill, strokeOpacity: G.washStroke },
          ],
          impact,
          T.wash,
        );
    if (i === 8)
      for (const e of el.d8)
        add(
          e,
          [
            { fillOpacity: 0, strokeOpacity: 0 },
            { fillOpacity: 1, strokeOpacity: 1 },
          ],
          impact,
          T.wash,
        );
    this.swap(add, el.chips, i, chipOf(A, i), 'done', impact, T.label);
    this.swap(add, el.side, i, chipOf(A, i), 'done', impact, T.label);
  }

  private swap(
    add: Add,
    list: readonly ByLook[],
    card: number,
    from: string,
    to: string,
    at: number,
    dur: number,
    pop = false,
  ): void {
    if (from === to) return;
    for (const x of list) {
      if (x.card !== card) continue;
      if (x.look === from) add(x.e, [{ opacity: 1 }, { opacity: 0 }], at, pop ? 160 : dur);
      else if (x.look === to) {
        if (pop)
          add(
            x.e,
            [
              { opacity: 0, transform: 'scale(0.8)' },
              { opacity: 1, transform: 'scale(1)' },
            ],
            at,
            TIMING.pop,
            TIMING.settle,
          );
        else add(x.e, [{ opacity: 0 }, { opacity: 1 }], at, dur);
      }
    }
  }

  // ---------------------------------------------------------------- back, and less motion: a 240 ms cross-fade
  private crossfade(A: CardsStage, B: CardsStage): void {
    const el = this.need();
    const anims: Animation[] = [];
    const dur = TIMING.fade;
    const FADE = new Set(['opacity', 'fillOpacity', 'strokeOpacity']);
    const anim = (e: Styled | null, kf: Keyframe[]) => {
      if (e) anims.push(e.animate(kf, { duration: dur, fill: 'both' }));
    };
    /** Holds `pa`'s values to the midpoint, then `pb`'s: and `dip` (if any) goes to 0 there and back. */
    const swapMid = (
      pa: Record<string, string | number>,
      pb: Record<string, string | number>,
      keys: string[],
      dip?: { readonly key: string; readonly a: number; readonly b: number },
    ): Keyframe[] => {
      const f0: Keyframe = { offset: 0 };
      const f1: Keyframe = { offset: 0.5 };
      const f2: Keyframe = { offset: 0.5 };
      const f3: Keyframe = { offset: 1 };
      for (const k of keys) {
        f0[k] = pa[k];
        f1[k] = pa[k];
        f2[k] = pb[k];
        f3[k] = pb[k];
      }
      if (dip) {
        f0[dip.key] = dip.a;
        f1[dip.key] = 0;
        f2[dip.key] = 0;
        f3[dip.key] = dip.b;
      }
      return [f0, f1, f2, f3];
    };
    const s0 = this.viewPos();
    const ma = this.styleMap(A, s0);
    const mb = this.styleMap(B, B.at, -(B.at - s0) * G.pitch);
    // the carousel goes to another card: it fades out, jumps and fades back in, and what changes on its cards swaps
    // while it is hidden, so nothing on them fades twice
    const jump = ma.get(el.track)?.transform !== mb.get(el.track)?.transform;
    mb.forEach((pb, e) => {
      const pa = ma.get(e) ?? {};
      const keys = Object.keys(pb).filter((k) => String(pa[k]) !== String(pb[k]));
      if (e === el.track) {
        if (jump) anim(e, swapMid(pa, pb, ['transform'], { key: 'opacity', a: 1, b: 1 }));
        return;
      }
      if (!keys.length) return;
      if (jump && el.track.contains(e)) {
        anim(e, swapMid(pa, pb, keys));
        return;
      }
      if (e === el.roadS) {
        // the strip's road: the part that goes fades on its ghost while the road keeps its new end; the part that
        // comes fades in on the ghost, and the road takes it when the step ends
        const a = Number(pa.strokeDashoffset);
        const b = Number(pb.strokeDashoffset);
        if (b > a) {
          anim(e, [{ strokeDashoffset: b }, { strokeDashoffset: b }]);
          anim(el.ghost, [
            { strokeDashoffset: a, strokeOpacity: 1 },
            { strokeDashoffset: a, strokeOpacity: 0 },
          ]);
        } else
          anim(el.ghost, [
            { strokeDashoffset: b, strokeOpacity: 0 },
            { strokeDashoffset: b, strokeOpacity: 1 },
          ]);
        return;
      }
      const fades = keys.filter((k) => FADE.has(k));
      const pos = keys.filter((k) => !FADE.has(k));
      if (!pos.length) {
        const f0: Keyframe = { offset: 0 };
        const f1: Keyframe = { offset: 1 };
        for (const k of fades) {
          f0[k] = pa[k];
          f1[k] = pb[k];
        }
        anim(e, [f0, f1]);
        return;
      }
      // a moving part can't cross-fade with itself: it fades out where it was and back in where it goes. Inside a
      // map fragment that is done with its stroke's alpha, never with opacity (see the note at the top)
      const dip =
        e instanceof SVGElement && e.ownerSVGElement && e.hasAttribute('data-in') ? 'strokeOpacity' : 'opacity';
      const oa = pa[dip] !== undefined ? Number(pa[dip]) : 1;
      const ob = pb[dip] !== undefined ? Number(pb[dip]) : 1;
      anim(
        e,
        swapMid(
          pa,
          pb,
          keys.filter((k) => k !== dip),
          { key: dip, a: oa, b: ob },
        ),
      );
    });
    this.startStep(B, anims);
  }

  private startStep(to: CardsStage, anims: Animation[]): void {
    const step = { to, anims };
    this.step = step;
    Promise.all(anims.map((a) => a.finished)).then(
      () => {
        if (this.step === step) this.commit();
      },
      () => undefined,
    );
  }

  private commit(): void {
    const st = this.step;
    if (!st || !this.el) return;
    this.step = null;
    this.cur = st.to;
    this.apply(st.to, st.to.at);
    for (const a of st.anims) a.cancel();
    this.snapOn();
    this.settled();
  }

  private settled(): void {
    this.startIdle();
    if (this.cur) this.hooks.onSettle(this.cur);
  }

  // ---------------------------------------------------------------- idle life: 5 s in all, then rest
  // Once per settle: the gold ring's glow breathes twice, .35 → .8 → .35, 2.5 s each. The glow's own alpha carries it,
  // scaled so that .35 is its alpha at rest.
  private startIdle(): void {
    this.stopIdle();
    const el = this.el;
    const cur = this.cur;
    if (!el || !cur || this.hooks.reduced() || !this.hooks.shown() || !canAnimate(el.scroller)) return;
    const at = cur.at;
    if (cur.done.has(at)) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    for (const g of el.glows) {
      if (g.stop !== at) continue;
      const a = g.e.animate(
        [
          { fillOpacity: g.r, easing: 'ease-in-out' },
          { fillOpacity: g.r * IDLE_PEAK, easing: 'ease-in-out' },
          { fillOpacity: g.r },
        ],
        { id: 'idle', duration: TIMING.breath, iterations: TIMING.breaths },
      );
      if (hidden) a.pause();
      this.idle.push(a);
    }
  }

  private stopIdle(): void {
    for (const a of this.idle) a.cancel();
    this.idle = [];
  }

  // ---------------------------------------------------------------- the person's own hand: swipe, drag, tap, keys
  /** The carousel scrolled: the cards lean, the dots follow, and the back link shows when away from the stop. */
  onScroll(): void {
    if (!this.el || this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (!this.el || this.step) return;
      const s = this.viewPos();
      const m: StyleMap = new Map();
      const put = (e: Styled | null | undefined, k: string, v: string | number) => {
        if (!e) return;
        let o = m.get(e);
        if (!o) {
          o = {};
          m.set(e, o);
        }
        o[k] = v;
      };
      for (let j = 0; j < CARD_COUNT; j++) this.putCard(put, j, s);
      for (let k = 0; k < CARD_COUNT; k++) {
        put(this.el.dots[k], 'width', `${dotWidth(k, s).toFixed(2)}px`);
        put(this.el.dots[k], 'backgroundColor', dotColour(k, s));
      }
      this.write(m);
      this.updateView(s);
    });
  }

  private updateView(s: number): void {
    const el = this.el;
    const cur = this.cur;
    if (!el || !cur) return;
    const v = Math.round(s);
    if (v === this.viewed) return;
    this.setViewed(v);
    const away = v !== cur.at;
    this.fadeView(el.hint, away ? 0 : 1);
    this.fadeView(el.back, away ? 1 : 0);
    el.views.forEach((e, k) => this.fadeView(e, away && k === v ? 1 : 0));
  }

  private fadeView(e: Styled | null | undefined, op: number): void {
    if (!e) return;
    const prev = this.views.get(e);
    const from = Number.parseFloat(getComputedStyle(e).opacity);
    if (prev) {
      prev.cancel();
      this.views.delete(e);
    }
    if (this.hooks.reduced() || !canAnimate(e) || !(Math.abs(from - op) >= 0.01)) {
      e.style.opacity = String(op);
      this.links();
      return;
    }
    const a = e.animate([{ opacity: from }, { opacity: op }], { duration: TIMING.label, fill: 'both' });
    this.views.set(e, a);
    if (op > 0.5 && e === this.el?.back) e.style.pointerEvents = 'auto';
    a.finished.then(
      () => {
        if (this.views.get(e) !== a) return;
        e.style.opacity = String(op);
        a.cancel();
        this.views.delete(e);
        this.links();
      },
      () => undefined,
    );
  }

  /** Scrolls card `j` to the middle: a glide of at most 700 ms, or at once for less motion. */
  scrollToCard(j: number): void {
    if (!this.el) return;
    if (this.step) this.finishNow();
    const sc = this.el.scroller;
    const from = sc.scrollLeft;
    const to = Math.max(0, Math.min(CARD_COUNT - 1, j)) * G.pitch;
    this.stopTween();
    if (this.hooks.reduced() || Math.abs(to - from) < 1) {
      sc.scrollLeft = to;
      return;
    }
    const dur = Math.min(700, Math.max(320, 240 + 0.9 * Math.abs(to - from)));
    const ease = cubicBezier(...TIMING.glide);
    const t0 = performance.now();
    sc.style.scrollSnapType = 'none';
    const tick = (now: number) => {
      if (!this.el) return;
      const u = Math.min(1, (now - t0) / dur);
      sc.scrollLeft = from + (to - from) * ease(u);
      if (u < 1) this.tween = requestAnimationFrame(tick);
      else {
        this.tween = 0;
        this.snapOn();
      }
    };
    this.tween = requestAnimationFrame(tick);
  }

  /** The card in the middle (rounded). */
  centre(): number {
    return Math.round(this.viewPos());
  }

  private stopTween(): void {
    if (this.tween) {
      cancelAnimationFrame(this.tween);
      this.tween = 0;
    }
    this.snapOn();
  }

  /** A wheel or trackpad moved the carousel: a step ends, a glide stops. */
  wheel(): void {
    if (this.step) this.finishNow();
    this.stopTween();
  }

  /**
   * A press on the cards: with a mouse it can become a drag (captured once it moves); without moving it is a tap, and a
   * tap on a side card brings that card to the middle.
   */
  pointerDown(e: PointerEvent): void {
    if (!this.el) return;
    if (this.step) this.finishNow();
    this.stopTween();
    if (e.button !== 0) return;
    const c = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-card]') : null;
    this.drag = {
      id: e.pointerId,
      mouse: e.pointerType === 'mouse',
      x: e.clientX,
      left: this.el.scroller.scrollLeft,
      moved: false,
      t: performance.now(),
      lastX: e.clientX,
      v: 0,
      card: c ? Number(c.dataset.card) : -1,
    };
  }

  /** A mouse drag moves the carousel with the hand (touch scrolls natively). */
  pointerMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || !this.el || e.pointerId !== d.id || !d.mouse) return;
    const sc = this.el.scroller;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(dx) <= 4) return;
      d.moved = true;
      sc.style.scrollSnapType = 'none';
      sc.dataset.dragging = '';
      try {
        sc.setPointerCapture(e.pointerId);
      } catch {
        // capture is a nicety
      }
    }
    const now = performance.now();
    const dt = Math.max(1, now - d.t);
    d.v = 0.7 * d.v + 0.3 * ((e.clientX - d.lastX) / dt);
    d.t = now;
    d.lastX = e.clientX;
    sc.scrollLeft = d.left - dx;
  }

  /** The press ends: a flick carries on in its direction, a drag snaps to the nearest card, a tap may pick a card. */
  pointerUp(e: PointerEvent): void {
    const d = this.drag;
    if (!d || !this.el || e.pointerId !== d.id) return;
    this.drag = null;
    const sc = this.el.scroller;
    delete sc.dataset.dragging;
    if (e.type === 'pointercancel') {
      if (d.moved) this.scrollToCard(this.centre());
      else this.snapOn();
      return;
    }
    if (!d.moved) {
      this.snapOn();
      this.tapped = performance.now();
      if (d.card >= 0 && d.card !== this.centre()) this.scrollToCard(d.card);
      return;
    }
    try {
      sc.releasePointerCapture(e.pointerId);
    } catch {
      // released already
    }
    this.suppress = performance.now();
    const v = performance.now() - d.t > 80 ? 0 : d.v;
    this.scrollToCard(Math.round((sc.scrollLeft - v * 140) / G.pitch));
  }

  /**
   * A click in the carousel: one that ends a drag does nothing, and a side card's link brings its card to the middle
   * instead of leaving the page. Returns whether the click was taken.
   */
  click(e: MouseEvent): boolean {
    const now = performance.now();
    if (this.suppress && now - this.suppress < 400) {
      this.suppress = 0;
      e.preventDefault();
      return true;
    }
    const c = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-card]') : null;
    if (!c) return false;
    const j = Number(c.dataset.card);
    if (j === this.centre()) return false;
    e.preventDefault();
    if (!(this.tapped && now - this.tapped < 600)) this.scrollToCard(j);
    return true;
  }
}
