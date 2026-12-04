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

/** A point in the traveller's local units: the back toe at (0, 0), up is negative. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The traveller's rig (#571): the joints the arms are generated from, so the proportions hold. A figure about seven
 * and a half heads tall, about 177 units: the hips at -90, the shoulders at about -137, the head from -177 to -153.
 * Posed as the founder chose (sketch 8 of ten): walking calmly up towards the door with the hands clasped behind the
 * back, both elbows out past the body, the near hand holding the far wrist at the small of the back.
 */
export const TRAVELLER_RIG = {
  hipL: { x: 6, y: -90 },
  hipR: { x: 26, y: -90 },
  chest: { x: 18, y: -128 },
  neckBase: { x: 19, y: -148 },
  headBase: { x: 19.5, y: -154 },
  shoulderL: { x: 0, y: -137 },
  elbowL: { x: -9, y: -116 },
  wristL: { x: 10, y: -102 },
  shoulderR: { x: 34, y: -136 },
  elbowR: { x: 41, y: -115 },
  wristR: { x: 24, y: -101 },
} as const satisfies Record<string, Point>;

/**
 * A tapered capsule from `a` (radius `ra`) to `b` (radius `rb`), its sides bowed outwards by `bulge`: an arm of the
 * traveller, as one closed path. The caps are ten-segment half circles, the sides quadratic curves.
 */
export function limb(a: Point, ra: number, b: Point, rb: number, bulge = 0): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const arc = (c: Point, r: number, from: number) =>
    Array.from({ length: 11 }, (_, i) => {
      const t = from + (Math.PI * i) / 10;
      return `${round(c.x + r * Math.cos(t), 2)} ${round(c.y + r * Math.sin(t), 2)}`;
    });
  const angle = Math.atan2(ny, nx);
  const capA = arc(a, ra, angle);
  const capB = arc(b, rb, angle + Math.PI);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const rm = (ra + rb) / 2 + bulge;
  const side1 = `${round(mid.x - nx * rm, 2)} ${round(mid.y - ny * rm, 2)}`;
  const side2 = `${round(mid.x + nx * rm, 2)} ${round(mid.y + ny * rm, 2)}`;
  return `M${capA[0]} L${capA.slice(1).join(' L')} Q${side1} ${capB[0]} L${capB.slice(1).join(' L')} Q${side2} ${capA[0]} Z`;
}

const rig = TRAVELLER_RIG;

/**
 * The traveller's parts, as silhouettes (#571). Built from the rig and posed as the founder chose from ten sketches:
 * hands clasped behind the back, one holding the other wrist, walking calmly up towards the door, back to us, the head
 * turned to the door. The arms come from `limb` over `TRAVELLER_RIG`; the legs (approved earlier), the jacket, the
 * hands, the neck, the collar and the head are drawn on the rig. A boxy oversized jacket to the hip with straight sides
 * and a hem over the trousers' waist; a thin collar arched behind a visible neck; the clasp as a gripping hand with a
 * thumb across the far wrist, the far hand hanging below it. `ui/hero-scene.tsx` paints each part as a flat colour
 * with planes of light and shade kept inside it. The step above is at (+36, -19). The upper body leans a little into
 * the climb by `TRAVELLER_LEAN`.
 */
export const TRAVELLER = {
  backLeg:
    'M2.4 -90 C7 -89 13 -88.6 19.6 -89 C18 -76 15.4 -60 12.6 -46 C10.6 -34 8.6 -20 7.4 -8.4 L-5.4 -7.6 C-3.6 -20 -1.6 -34 0.4 -48 C1.6 -62 2.4 -76 2.4 -90 Z',
  frontLeg:
    'M18 -90 C23 -90 29 -90.6 35.6 -91.6 C39.4 -82 44 -70 45.4 -60 C46 -52 44.6 -42 42.6 -33 L41.2 -25.6 L30.6 -25.6 C32 -32 33.6 -40 34 -48 C34 -56 30 -66 25.6 -74 C22.6 -78.6 19.6 -84 18 -90 Z',
  backFoot: 'M-6.6 -8.6 C-8 -4.6 -5 -1 0.6 -0.4 C5 0 9.6 0 10.6 -1.6 C9 -4.4 5.6 -7.2 2 -8.8 Z',
  frontFoot:
    'M29.6 -26.6 C33.6 -27.6 41.6 -26 47.6 -22.2 C49 -21 48.4 -19.2 46.6 -19.2 L30.6 -19.2 C29 -20.6 28.8 -24.6 29.6 -26.6 Z',
  upperArmR: limb(rig.shoulderR, 6.2, rig.elbowR, 5.6, 0.4),
  jacket:
    'M-3 -139 C2 -144 8 -147.6 13 -149 L23.4 -148.6 C28.2 -147.2 32.6 -142.6 36 -137 C37.2 -124 37.8 -110 38 -96 C38.1 -92 38 -88 37.8 -85 C27 -82.8 11 -82.4 -3 -83.6 C-5.6 -84.2 -7 -85 -7.2 -87 C-7.6 -100 -7.6 -116 -6.4 -130 C-6 -134 -4.8 -137 -3 -139 Z',
  upperArmL: limb(rig.shoulderL, 7, rig.elbowL, 6.4, 0.5),
  forearmR: limb(rig.elbowR, 5.4, rig.wristR, 4.4, 0.3),
  forearmL: limb(rig.elbowL, 6.2, rig.wristL, 4.8, 0.3),
  handR:
    'M20.4 -98.2 C18.6 -95 18.8 -90.8 21.4 -88.8 C23.6 -87.2 26.6 -87.8 27.6 -90.2 C28.6 -92.8 28 -96 26.6 -98.4 Z',
  handL:
    'M11.6 -107 C9.4 -106.4 8.2 -104 8.6 -101.4 C9 -98.8 11 -97.4 14 -97.2 C18 -97 22.4 -97.4 25.4 -98.4 C27 -99 27.6 -100.8 27 -102.6 C26.4 -104.6 24.6 -105.8 22.4 -106 C18.8 -106.4 15 -107.2 11.6 -107 Z',
  thumb:
    'M19.6 -106.8 C21.6 -108 24.2 -107.6 25.8 -106 C26.6 -105 26.2 -103.8 25 -103.6 C23.4 -103.4 21 -104.2 19.4 -105.4 Z',
  neck: 'M12 -158.6 C15 -157.4 19 -157 23.4 -158.6 C26 -159.4 27.8 -159 28.6 -157.8 C28 -154.6 27.4 -151.6 26.8 -148.4 L13.4 -148.6 C12.8 -151.6 12.4 -155 12 -158.6 Z',
  collar:
    'M7 -146.4 C10 -150 14.6 -151.8 19 -151.8 C23.4 -151.8 26.6 -150 28.4 -147 C25.6 -148.6 22 -149.6 19 -149.6 C15 -149.6 11 -148.6 7 -146.4 Z',
  face: 'M27.6 -166.4 C30.8 -166 33.2 -162.6 32.8 -158.4 C32.6 -155.4 31.2 -152.8 29 -151.6 C27.8 -151 26.8 -151.2 26.2 -151.6 L26 -161 C27 -162.8 27.4 -164.6 27.6 -166.4 Z',
  hair: 'M8.6 -164 C8.2 -170.6 11.4 -175 15.2 -176.2 C16.4 -177.4 17.8 -177.2 18.6 -176.6 C23.4 -176.8 27 -174.4 28.8 -170.4 C29.6 -168.6 29.4 -166 28.4 -164 C27.8 -162.6 27 -161.6 26 -161 C24 -158 20 -154.6 16 -153.6 C14.4 -153.2 13 -153.8 12.2 -155 C11 -154.4 10.4 -155.6 10.2 -157 C9.4 -159 8.8 -161.6 8.6 -164 Z',
  ear: 'M24.8 -163.6 C27 -164.8 28.8 -162.2 28 -159.4 C27.5 -157.8 26.2 -157.2 25.2 -158 C25.5 -159.8 25.4 -161.8 24.8 -163.6 Z',
} as const;

/** A part of the traveller. */
export type TravellerPart = keyof typeof TRAVELLER;

/** How the upper body leans into the climb: over the hips, 4 degrees towards the door. */
export const TRAVELLER_LEAN = 'translate(4 0) rotate(4 16 -90)';
