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

/** Where a box sits on the canvas, in percent, so a layer scales with the canvas. */
export function percentBox(box: Box): PercentBox {
  const pct = (value: number, of: number) => `${round((value / of) * 100)}%`;
  return {
    left: pct(box.x, SCENE.width),
    top: pct(box.y, SCENE.height),
    width: pct(box.width, SCENE.width),
    height: pct(box.height, SCENE.height),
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
export const TRAVELLER_AT = { x: stepAt(6).xc - 10, y: stepAt(6).y + 4 } as const;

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
 * The traveller, painted after the figures of editorial illustration (#571, redrawn at the founder's request: a real
 * person in clothes, with a person's proportions, then an upper body and head painted rather than drawn). A small head
 * (about an eighth of the height), broad sloping shoulders, legs about half the height; an oversized jacket to the hip
 * with a soft standing collar, over loose wide trousers; seen from behind and to the side, mid-step up the stairs, the
 * head turned a little towards the light: the back leg stretched on the lower step with the heel lifting, the front knee
 * bent and its foot flat on the step above, the near arm hanging, the far arm mostly behind the body. These are the
 * parts' silhouettes; `ui/hero-scene.tsx` paints each as a flat colour with planes of light and shade kept inside it.
 * Local units: the back toe at (0, 0), about 177 tall; the step above is at (+36, -19). The upper body (sleeves, hands,
 * jacket, neck, collar and head) leans into the climb by `TRAVELLER_LEAN`.
 */
export const TRAVELLER = {
  backLeg:
    'M2.4 -90 C7 -89 13 -88.6 19.6 -89 C18 -76 15.4 -60 12.6 -46 C10.6 -34 8.6 -20 7.4 -8.4 L-5.4 -7.6 C-3.6 -20 -1.6 -34 0.4 -48 C1.6 -62 2.4 -76 2.4 -90 Z',
  frontLeg:
    'M18 -90 C23 -90 29 -90.6 35.6 -91.6 C39.4 -82 44 -70 45.4 -60 C46 -52 44.6 -42 42.6 -33 L41.2 -25.6 L30.6 -25.6 C32 -32 33.6 -40 34 -48 C34 -56 30 -66 25.6 -74 C22.6 -78.6 19.6 -84 18 -90 Z',
  backFoot: 'M-6.6 -8.6 C-8 -4.6 -5 -1 0.6 -0.4 C5 0 9.6 0 10.6 -1.6 C9 -4.4 5.6 -7.2 2 -8.8 Z',
  frontFoot:
    'M29.6 -26.6 C33.6 -27.6 41.6 -26 47.6 -22.2 C49 -21 48.4 -19.2 46.6 -19.2 L30.6 -19.2 C29 -20.6 28.8 -24.6 29.6 -26.6 Z',
  farSleeve:
    'M33 -140 C36.2 -135.6 38.2 -128 38.6 -119 C38.9 -111 38.2 -104 36.4 -97.6 L31.8 -97.2 C33.2 -104 33.6 -112 33.2 -121 C32.8 -128 32.4 -134 32 -139 Z',
  farHand: 'M32 -97.6 C31.6 -94.2 32.8 -90.6 35.2 -90.4 C37.4 -90.2 38.2 -93.4 37.2 -96.6 Z',
  jacket:
    'M-4 -141 C2 -146 8 -149 13 -150.5 L23 -150 C28 -148.6 32.6 -144.4 35 -139 C36 -126 36.6 -110 35.6 -98 C35.6 -92 35 -88 34 -86 C26 -83.6 10 -83.2 -2 -85 C-4.6 -86 -6.4 -89 -6.6 -94 C-7.4 -108 -8 -124 -6.6 -134 C-6 -137.6 -5.4 -139.6 -4 -141 Z',
  nearSleeve:
    'M-6 -141 C-2 -144.2 3.6 -143.4 6.4 -140 C5.2 -136 4.4 -132 4 -128 C3 -124 2.2 -120 1.8 -116 C3.2 -112 5.2 -108 6.5 -104 C7.4 -101.4 8 -98.6 8.4 -96.2 C4.6 -94.2 0 -94 -3.6 -95 C-5.2 -98 -6.4 -101 -7 -104 C-8.6 -108 -9.6 -112 -10 -116 C-10 -120.6 -9.6 -125.4 -9 -130 C-8.4 -134 -7.4 -138 -6 -141 Z',
  nearHand: 'M-1.6 -95 C-2.6 -91 -1.6 -86.4 1.4 -84 C3.6 -82.4 6.4 -83 7.2 -85.4 C8 -88 7.6 -92 6.4 -95.6 Z',
  neck: 'M11.6 -158.6 C14.6 -157.4 18.6 -157 23 -158.6 C25.6 -159.4 27.6 -159 28.6 -157.8 C28 -155 27.4 -152.4 26.8 -150.4 L13 -150.6 C12.4 -153 12 -155.8 11.6 -158.6 Z',
  collar:
    'M6.6 -146.6 C9.6 -150.6 14 -153.2 19.4 -153.4 C23.4 -153.6 26.2 -151.4 27.4 -148 C24.6 -149.6 20.6 -150.8 16 -150.6 C12.4 -150.4 9 -148.8 6.6 -146.6 Z',
  face: 'M28 -166 C30.4 -165.6 32 -162.4 31.6 -158.4 C31.4 -155.6 30.2 -153 28.2 -151.8 C27.4 -151.4 26.6 -151.6 26 -152 L26 -161 C27 -162.6 27.6 -164.2 28 -166 Z',
  hair: 'M8.6 -164 C8.2 -171 12.4 -176.4 18.6 -176.6 C23.4 -176.8 27 -174.4 28.8 -170.4 C29.6 -168.6 29.4 -166 28.4 -164 C27.8 -162.6 27 -161.6 26 -161 C24 -158 20 -154.6 16 -153.6 C13.6 -153.2 11.4 -154.8 10.2 -157 C9.4 -159 8.8 -161.6 8.6 -164 Z',
  ear: 'M25.2 -163.6 C27.4 -164.8 29.2 -162.2 28.4 -159.4 C27.9 -157.8 26.6 -157.2 25.6 -158 C25.9 -159.8 25.8 -161.8 25.2 -163.6 Z',
} as const;

/** A part of the traveller. */
export type TravellerPart = keyof typeof TRAVELLER;

/** How the upper body sits between the feet and leans a little into the climb: over the hips, 4 degrees forward. */
export const TRAVELLER_LEAN = 'translate(6 0) rotate(4 18 -88)';
