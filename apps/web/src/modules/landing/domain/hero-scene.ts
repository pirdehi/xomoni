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

/** A point in the traveller's local units: the back toe at (0, 0), up is negative. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The traveller's rig (#571): the joints the limbs are generated from, so the proportions hold. A figure seven and a
 * half heads tall, about 178 units: the hips at -90, the shoulders at about -142, the head from -178 to -155. Posed
 * climbing with effort towards the door at the upper right: the near (left) arm raised out to the left and up, its hand
 * open towards the light; the far (right) arm swinging back and down behind the body.
 */
export const TRAVELLER_RIG = {
  hipL: { x: 6, y: -90 },
  hipR: { x: 26, y: -90 },
  chest: { x: 18, y: -128 },
  neckBase: { x: 19, y: -148 },
  headBase: { x: 19.5, y: -154 },
  shoulderL: { x: -1, y: -143 },
  elbowL: { x: -18, y: -152 },
  wristL: { x: -13, y: -175 },
  shoulderR: { x: 36, y: -141 },
  elbowR: { x: 43, y: -118 },
  wristR: { x: 38, y: -97 },
} as const satisfies Record<string, Point>;

/**
 * A tapered capsule from `a` (radius `ra`) to `b` (radius `rb`), its sides bowed outwards by `bulge`: a limb or a
 * finger of the traveller, as one closed path. The caps are ten-segment half circles, the sides quadratic curves.
 */
export function limb(a: Point, ra: number, b: Point, rb: number, bulge = 0): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const arc = (c: Point, r: number, from: number) =>
    Array.from({ length: 11 }, (_, i) => {
      const t = from + (Math.PI * i) / 10;
      return `${round(c.x + r * Math.cos(t))} ${round(c.y + r * Math.sin(t))}`;
    });
  const angle = Math.atan2(ny, nx);
  const capA = arc(a, ra, angle);
  const capB = arc(b, rb, angle + Math.PI);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const rm = (ra + rb) / 2 + bulge;
  const side1 = `${round(mid.x - nx * rm)} ${round(mid.y - ny * rm)}`;
  const side2 = `${round(mid.x + nx * rm)} ${round(mid.y + ny * rm)}`;
  return `M${capA[0]} L${capA.slice(1).join(' L')} Q${side1} ${capB[0]} L${capB.slice(1).join(' L')} Q${side2} ${capA[0]} Z`;
}

const rig = TRAVELLER_RIG;

/**
 * The traveller's parts, as silhouettes (#571, rebuilt from the rig at the founder's request: "rig the character
 * first, then pose it climbing towards the light"). The limbs come from `limb` over `TRAVELLER_RIG`; the legs, the
 * jacket, the hands, the neck, the collar and the head are drawn on the rig. Seen from behind and to the side: the back
 * leg stretched on the lower step with the heel lifting, the front knee bent and its foot flat on the step above; an
 * oversized jacket to the hip, pulled up on the left by the raised arm, with a soft standing collar; the head turned to
 * the door and tilted up, so the nape rises and the cheek, jaw and ear show on the right. `ui/hero-scene.tsx` paints
 * each part as a flat colour with planes of light and shade kept inside it. The step above is at (+36, -19). The upper
 * body leans into the climb by `TRAVELLER_LEAN`.
 */
export const TRAVELLER = {
  backLeg:
    'M2.4 -90 C7 -89 13 -88.6 19.6 -89 C18 -76 15.4 -60 12.6 -46 C10.6 -34 8.6 -20 7.4 -8.4 L-5.4 -7.6 C-3.6 -20 -1.6 -34 0.4 -48 C1.6 -62 2.4 -76 2.4 -90 Z',
  frontLeg:
    'M18 -90 C23 -90 29 -90.6 35.6 -91.6 C39.4 -82 44 -70 45.4 -60 C46 -52 44.6 -42 42.6 -33 L41.2 -25.6 L30.6 -25.6 C32 -32 33.6 -40 34 -48 C34 -56 30 -66 25.6 -74 C22.6 -78.6 19.6 -84 18 -90 Z',
  backFoot: 'M-6.6 -8.6 C-8 -4.6 -5 -1 0.6 -0.4 C5 0 9.6 0 10.6 -1.6 C9 -4.4 5.6 -7.2 2 -8.8 Z',
  frontFoot:
    'M29.6 -26.6 C33.6 -27.6 41.6 -26 47.6 -22.2 C49 -21 48.4 -19.2 46.6 -19.2 L30.6 -19.2 C29 -20.6 28.8 -24.6 29.6 -26.6 Z',
  upperArmR: limb(rig.shoulderR, 7, rig.elbowR, 6, 1),
  forearmR: limb(rig.elbowR, 6, rig.wristR, 4.6, 0.6),
  handR:
    'M34.4 -98 C32.6 -94 33 -89.2 35.6 -87.2 C37.6 -85.8 40.2 -86.8 40.8 -89.4 C41.4 -92.2 40.8 -95.6 39.8 -98.2 Z',
  jacket:
    'M-3 -143 C3 -148 8 -150.4 12 -151 L24 -150 C29 -148.6 34 -144 37 -139 C38 -126 38 -112 36.6 -100 C36.4 -94 35.8 -89 35 -86 C27 -84 12 -84 -1 -86.4 C-4 -87.2 -6 -90 -6.4 -95 C-7.4 -108 -7.6 -124 -6 -136 C-5.4 -139 -4.4 -141.4 -3 -143 Z',
  upperArmL: limb(rig.shoulderL, 8.2, rig.elbowL, 7.2, 1.6),
  forearmL: limb(rig.elbowL, 7, rig.wristL, 5.2, 0.8),
  handL:
    'M-16.8 -175 C-17.8 -179.6 -16.8 -185.4 -13.6 -187.8 C-11.6 -189 -9.4 -187.8 -8.8 -185.4 C-8.2 -182.2 -8.6 -178.4 -9.6 -175.6 Z',
  fingers: [
    limb({ x: -14.8, y: -186.2 }, 1.35, { x: -14.4, y: -191.8 }, 1.1),
    limb({ x: -12.6, y: -187.2 }, 1.35, { x: -11.8, y: -193 }, 1.1),
    limb({ x: -10.6, y: -186.4 }, 1.25, { x: -9.4, y: -191.6 }, 1),
    limb({ x: -9.4, y: -180.4 }, 1.3, { x: -6.4, y: -182.8 }, 1.05),
  ].join(' '),
  neck: 'M12.4 -158 C15 -156.6 19 -156.2 23.6 -157.6 C26 -158.4 27.8 -158 28.6 -157 C28.2 -154.8 27.6 -152.6 27 -150.6 L13.2 -150.8 C12.8 -153 12.6 -155.4 12.4 -158 Z',
  collar:
    'M6.4 -146.4 C9.4 -150.6 14 -153.4 19.4 -153.6 C23.6 -153.8 26.6 -151.4 28 -148 C25 -149.6 21 -150.8 16.2 -150.6 C12.4 -150.4 9 -148.8 6.4 -146.4 Z',
  face: 'M27.6 -167 C30.4 -166.6 32.6 -163.4 32.4 -159.4 C32.2 -156.6 31 -154.2 29 -153 C27.8 -152.4 26.8 -152.6 26.2 -153 L26 -161.6 C26.8 -163.4 27.2 -165.2 27.6 -167 Z',
  hair: 'M8.6 -165 C8 -172 12.4 -178.2 19 -178.4 C24 -178.6 27.6 -176 29.2 -171.6 C30 -169.4 29.6 -166.6 28.4 -164.6 C27.6 -163.2 26.8 -162.2 26 -161.6 C24 -158.6 20 -155.4 16.6 -155 C14 -154.8 12 -156.4 10.6 -158.4 C9.6 -160.2 8.8 -162.6 8.6 -165 Z',
  ear: 'M25.4 -165 C27.6 -166.2 29.4 -163.4 28.6 -160.6 C28.1 -159 26.8 -158.4 25.8 -159.2 C26.1 -161 26 -163.2 25.4 -165 Z',
} as const;

/** A part of the traveller. */
export type TravellerPart = keyof typeof TRAVELLER;

/** How the upper body leans into the climb: over the hips, 6 degrees towards the door. */
export const TRAVELLER_LEAN = 'translate(5 0) rotate(6 16 -90)';
