// The geometry of the home page's hero scene (#571), *the threshold*: painted clouds in three depths, a door standing
// in the sky, twelve stairs down from it, a traveller climbing them, and dust in the light. Pure and seeded: the same
// numbers every time, on the server and in tests, so the scene is drawn once as static markup and never by the browser.
//
// The numbers are the approved prototype's (2026-12-04): its random generator (Park–Miller, seed 7), drawn in the same
// order (the far clouds, the middle one, the dust, the near clouds), so every puff lands where the founder saw it.
// Coordinates are in the scene's own units, a 1440 × 900 canvas anchored to its bottom right; `ui/hero-scene.tsx`
// draws each moving part as its own layer, positioned in percent of that canvas.

/** The scene's canvas, in its own units: everything is drawn on it and scaled to cover the hero. */
export const SCENE = { width: 1440, height: 900 } as const;

/**
 * How far right of where they were drawn the door, the stairs, the traveller and the dust stand: the prototype moved
 * them as one group, `translate(46 0)`, and this keeps its numbers.
 */
export const THRESHOLD_SHIFT = 46;

/** A rectangle on the canvas. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A rectangle as CSS places it on the canvas: each side in percent of the canvas's width or height. */
export interface PercentBox {
  left: string;
  top: string;
  width: string;
  height: string;
}

/** A number without the float noise that would make the markup long; four decimals are below a device pixel. */
export function round(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** A canvas's size, in its own units: the hero's is `SCENE`; the steps' section below it has its own. */
export interface Canvas {
  width: number;
  height: number;
}

/** Where a box sits on `canvas` (the hero's by default), in percent, so a layer scales with the canvas. */
export function percentBox(box: Box, canvas: Canvas = SCENE): PercentBox {
  const pct = (value: number, of: number) => `${round((value / of) * 100)}%`;
  return {
    left: pct(box.x, canvas.width),
    top: pct(box.y, canvas.height),
    width: pct(box.width, canvas.width),
    height: pct(box.height, canvas.height),
  };
}

/** A box's SVG `viewBox`. */
export function viewBox(box: Box): string {
  return [box.x, box.y, box.width, box.height].map((n) => round(n, 2)).join(' ');
}

/** A box grown by `by` on every side. */
export function pad(box: Box, by: number): Box {
  return { x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by };
}

/** The prototype's random numbers in [0, 1): Park–Miller's minimal standard generator, from `seed`. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/** The depth a cloud drifts at: behind the door, beside it, or in front of everything. */
export type CloudDepth = 'far' | 'mid' | 'near';

/** What the scene asks of a cloud: where, how wide and flat, how see-through and soft, and how it drifts. */
export interface CloudSpec {
  x: number;
  y: number;
  /** Width, in canvas units. */
  w: number;
  /** How flat: the share of its width its puffs and base take up. */
  flat: number;
  opacity: number;
  /** Softer edges, for the far, hazy clouds. */
  soft: boolean;
  /** One drift across and back, in seconds. */
  duration: number;
  /** How far it drifts each way, in canvas units. */
  amplitude: number;
}

/** A round puff of a cloud. */
export interface Puff {
  cx: number;
  cy: number;
  r: number;
}

/** A painted cumulus: lit puffs over a shaded base, with the light from the door on its crown. */
export interface Cloud {
  id: string;
  depth: CloudDepth;
  spec: CloudSpec;
  /** Whether it stands in the door's group, moved by `THRESHOLD_SHIFT`. */
  shifted: boolean;
  /** Every puff: the broad lower row, then the crown. */
  puffs: Puff[];
  /** How many of the last `puffs` are the crown, which the door's light touches. */
  crown: number;
  /** Its shading's top and bottom: from cream at the top to sand at the bottom. */
  gradient: { y1: number; y2: number };
  /** The canvas it covers, with room for its painted edge and its drift's starting point. */
  box: Box;
}

/** Room around a cloud for the paint filter's displacement and blur, in canvas units. */
const CLOUD_MARGIN = 48;

/**
 * One cloud, as the prototype draws it: `rand` is drawn once for an id (which the prototype used), then for the
 * number of puffs, each puff's size and place, the crown's size, and each crown puff's place and size, in that order.
 */
export function cloud(id: string, depth: CloudDepth, spec: CloudSpec, rand: () => number, shifted = false): Cloud {
  const { x, y, w, flat } = spec;
  rand();
  const puffs: Puff[] = [];
  const n = 7 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const lift = Math.sin(t * Math.PI);
    const r = w * (0.05 + 0.07 * lift + rand() * 0.025) * (0.55 + flat * 1.4);
    puffs.push({ cx: x - w * 0.44 + t * w * 0.88 + (rand() - 0.5) * w * 0.04, cy: y - r * 0.5, r });
  }
  const crown = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < crown; i++) {
    const t = 0.25 + (i / Math.max(1, crown - 1)) * 0.5 + (rand() - 0.5) * 0.08;
    const r = w * (0.07 + rand() * 0.04) * (0.55 + flat * 1.4);
    puffs.push({ cx: x - w * 0.44 + t * w * 0.88, cy: y - r * 1.25 - w * flat * 0.18, r });
  }
  // The base ellipse spans the cloud's width; the puffs (and their shaded twins, a little lower) rise above it.
  const left = Math.min(x - w * 0.5, ...puffs.map((p) => p.cx - p.r));
  const right = Math.max(x + w * 0.5, ...puffs.map((p) => p.cx + p.r * 1.12));
  const top = Math.min(...puffs.map((p) => p.cy - p.r));
  const bottom = Math.max(y + w * 0.015 + w * flat * 0.22, ...puffs.map((p) => p.cy + p.r * 1.2));
  const box = pad({ x: left, y: top, width: right - left, height: bottom - top }, CLOUD_MARGIN);
  return { id, depth, spec, shifted, puffs, crown, gradient: { y1: y - w * 0.42, y2: y + w * 0.08 }, box };
}

/** A step of the stairs: its centre's x, and its tread's y. */
export interface Step {
  xc: number;
  y: number;
}

/** A filled shape: an SVG path and its colour. */
export interface Shape {
  d: string;
  fill: string;
}

/** Half a step's width, in canvas units. */
const STEP_HALF = 104;

/** The `i`th step down from the landing, from 1. */
function stepAt(i: number): Step {
  return { xc: 1092 - i * 36, y: 734 + i * 19 };
}

/** The twelve steps, from the landing down and to the left. */
export const STEPS: readonly Step[] = Array.from({ length: 12 }, (_, k) => stepAt(k + 1));

function hex(channels: number[]): string {
  return `#${channels.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The stairs: their shadowed underside, then each step's tread and riser from the lowest to the highest, warming
 * towards the door.
 */
export function stairs(): { underside: string; steps: Shape[] } {
  const corners = STEPS.map((s) => `L${s.xc - STEP_HALF} ${s.y + 19}`).join(' ');
  const underside = `M942 752 ${corners} L520 1000 L900 1000 L1120 790 Z`;
  const shapes: Shape[] = [];
  for (const [k, { xc, y }] of [...STEPS].reverse().entries()) {
    const t = (STEPS.length - 1 - k) / (STEPS.length - 1);
    const l = xc - STEP_HALF;
    const r = xc + STEP_HALF;
    shapes.push({
      d: `M${l + 6} ${y} L${r + 6} ${y} L${r} ${y + 8} L${l} ${y + 8} Z`,
      fill: hex([255 - t * 14, 236 - t * 30, 196 - t * 40]),
    });
    shapes.push({
      d: `M${l} ${y + 8} L${r} ${y + 8} L${r} ${y + 19} L${l} ${y + 19} Z`,
      fill: hex([214 - t * 50, 178 - t * 30, 140 + t * 20]),
    });
  }
  return { underside, steps: shapes };
}

/** Where the traveller stands: mid-step on the sixth step, in the door's group (before `THRESHOLD_SHIFT`). */
export const TRAVELLER_AT = { x: stepAt(6).xc - 6, y: stepAt(6).y + 4 } as const;

/** A mote of dust rising in the door's light: where it starts, its size, and how it rises. */
export interface Mote {
  cx: number;
  cy: number;
  r: number;
  /** One rise, in seconds. */
  duration: number;
  /** How far into its rise it starts, in seconds (negative: already rising). */
  delay: number;
  /** Its sideways drift over a rise, in canvas units. */
  dx: number;
  /** Its brightest opacity. */
  opacity: number;
}

function mote(rand: () => number): Mote {
  const cx = 1010 + rand() * 170;
  const cy = 560 + rand() * 260;
  return {
    cx,
    cy,
    r: 1 + rand() * 1.8,
    duration: 10 + rand() * 10,
    delay: -rand() * 18,
    dx: (rand() - 0.5) * 40,
    opacity: 0.5 + rand() * 0.5,
  };
}

/** How high a mote rises before it fades, in canvas units. */
export const MOTE_RISE = 120;

/** The whole scene: every cloud by depth, the stairs, and the dust. */
export interface HeroScene {
  far: Cloud[];
  mid: Cloud[];
  near: Cloud[];
  motes: Mote[];
  stairs: ReturnType<typeof stairs>;
}

/**
 * The scene, as the prototype built it from seed 7: five far clouds, one beside the door, sixteen motes and three near
 * clouds, drawing the random numbers in that order.
 */
export function heroScene(): HeroScene {
  const rand = seededRandom(7);
  const c = (
    depth: CloudDepth,
    index: number,
    spec: Omit<CloudSpec, 'opacity' | 'soft'> & Partial<CloudSpec>,
    shifted = false,
  ) => cloud(`hero-cloud-${depth}-${index}`, depth, { opacity: 1, soft: false, ...spec }, rand, shifted);
  const far = [
    c('far', 0, { x: 640, y: 130, w: 520, flat: 0.12, opacity: 0.45, soft: true, duration: 90, amplitude: 60 }),
    c('far', 1, { x: 330, y: 360, w: 980, flat: 0.12, opacity: 0.72, soft: true, duration: 80, amplitude: 50 }),
    c('far', 2, { x: 1250, y: 560, w: 560, flat: 0.26, opacity: 0.95, duration: 75, amplitude: 34 }),
    c('far', 3, { x: 1440, y: 470, w: 380, flat: 0.24, opacity: 0.85, duration: 70, amplitude: 40 }),
    c('far', 4, { x: 900, y: 610, w: 360, flat: 0.22, opacity: 0.8, duration: 65, amplitude: 30 }),
  ];
  const mid = [c('mid', 0, { x: 1380, y: 735, w: 440, flat: 0.26, duration: 55, amplitude: 50 }, true)];
  const motes = Array.from({ length: 16 }, () => mote(rand));
  const near = [
    c('near', 0, { x: 330, y: 945, w: 900, flat: 0.16, opacity: 0.95, duration: 45, amplitude: 60 }),
    c('near', 1, { x: 1330, y: 930, w: 520, flat: 0.22, duration: 40, amplitude: 50 }),
    c('near', 2, { x: 760, y: 960, w: 420, flat: 0.2, duration: 50, amplitude: 40 }),
  ];
  return { far, mid, near, motes, stairs: stairs() };
}

/** A cloud's box on the canvas, moved with the door's group when it stands in it. */
export function cloudBox(c: Cloud): Box {
  return c.shifted ? { ...c.box, x: c.box.x + THRESHOLD_SHIFT } : c.box;
}

/** A box of the door's group, moved to where the group stands on the canvas. */
export function shifted(box: Box): Box {
  return { ...box, x: box.x + THRESHOLD_SHIFT };
}

/**
 * The traveller, seen from behind, climbing towards the light (#571, redrawn once at the founder's request: "a real
 * person in clothes, ghostlike but clearly human"). A long belted coat and a scarf: the back foot pushes off its step,
 * the front knee lifts the coat's hem and the shin comes down on the step above. Local units: the back toe at (0, 0),
 * about 158 tall. These paths and their treatment (`ui/hero-scene.tsx`) are the approved figure; keep them as they are.
 */
export const TRAVELLER = {
  backLeg: 'M-8.6 -37 C-7.6 -27 -5.4 -16 -3.4 -7.6 L1.4 -7.2 C0.6 -16 -1 -27 -1.6 -37 Z',
  backFoot: 'M-3.6 -8.6 C-5 -5 -3.2 -1.2 0.6 -0.6 C4 -0.2 7.4 -0.4 8.6 -1.6 C6.8 -4.2 3.6 -6.4 1.6 -8.2 Z',
  frontLeg:
    'M19.6 -47 C22.6 -44.6 26 -42.4 27.6 -40 C29.2 -34 30.2 -28 30.4 -22.6 L25.8 -22.6 C25.6 -28 24.4 -33.6 22.6 -38.4 C21.4 -40.6 19.4 -42.6 16.4 -44.4 Z',
  frontFoot:
    'M24.6 -23.6 C27.4 -25 33 -24.6 37.6 -22.8 C39.6 -22 39.4 -19.6 37.2 -19.4 L25.4 -19.4 C24 -20 23.8 -22.4 24.6 -23.6 Z',
  armR: 'M21 -119.6 C26.6 -113 29.6 -101 30.2 -90 C30.6 -83 30 -76.6 28.6 -71 L24.4 -72 C25.6 -80 25.6 -90 24.4 -100 Z',
  handR: 'M24.4 -72.4 C23.8 -68 25 -64.6 27.4 -64.8 C29.4 -65 30 -68.4 29.2 -71.6 Z',
  coat: 'M6 -127.4 C1 -127 -5 -125.4 -9.6 -122.4 C-13.6 -119.6 -16.4 -115.4 -17.2 -109.6 C-18 -103 -17.2 -95 -16.2 -88 C-15.6 -84 -15.2 -80.6 -15.4 -77 C-16.6 -64 -21 -50 -28.6 -39.6 C-22 -36.8 -14 -36.2 -6 -36.6 C2 -37 8 -36.4 13 -38 C17.6 -39.6 21.6 -44.4 26.4 -47.6 C25.4 -56 23.8 -66 22.6 -76 C22 -86 23 -97 23.6 -104 C24.2 -110 23.6 -115.6 21 -119.6 C19 -122.4 17 -124.6 15.6 -126.4 C12.6 -124 9 -124.2 6 -127.4 Z',
  armL: 'M-11 -121.4 C-16.6 -116 -19.4 -105 -19.2 -94 C-19 -87 -17.6 -81 -15.6 -76.4 L-12 -78.8 C-13.6 -84 -14.4 -92 -14 -103 Z',
  scarfTail:
    'M7 -125.6 C2 -124 -6 -122.6 -14 -125.6 C-22 -128.6 -30 -126 -39 -120.6 C-30 -121.6 -22 -119 -14 -118.4 C-6 -117.8 2 -119.6 8.6 -122.6 Z',
  neck: 'M9 -132 C11 -131 14 -131 16 -132.4 L16.4 -125 L9.4 -125 Z',
  scarf: 'M5.4 -127.8 C9 -131 14.2 -131 17.4 -128.2 C18 -125.6 16.2 -123.4 13 -123.2 C9.8 -123 7.2 -124.6 5.4 -127.8 Z',
  hair: 'M1.6 -143 C0.4 -152.6 6.6 -158.6 12.8 -158.2 C19.4 -157.8 22.8 -151.4 22 -143.4 C21.6 -138.2 19.6 -133.8 16.2 -131.4 C13.8 -129.8 10.6 -129.4 8 -130.2 C4 -131.8 2.2 -137 1.6 -143 Z',
  ear: 'M20.6 -142 C22.4 -142 23 -139.6 21.6 -138.2 C21 -137.6 20.2 -137.7 19.8 -138.1 Z',
} as const;

/** A part of the traveller. */
export type TravellerPart = keyof typeof TRAVELLER;

/** The parts that make the traveller's silhouette, drawn faintly behind them as the steps just taken. */
export const TRAVELLER_SILHOUETTE: readonly TravellerPart[] = [
  'backLeg',
  'backFoot',
  'frontLeg',
  'frontFoot',
  'armR',
  'handR',
  'coat',
  'armL',
  'scarfTail',
  'neck',
  'hair',
];
