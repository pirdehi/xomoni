// The sky of the home page below How it works (the founder's redesign of 2026-12-05): one sky that passes through a
// day as the page goes down. Noon over the brand book, afternoon over the strategy, golden hour over the rhythm, dusk
// over the footprint, night over the values, privacy and questions, and dawn over the last call to action. Each band's
// colours are its CSS background (`home-story.module.css`), so two bands always meet on the same colour; this file
// holds what is drawn over them: the clouds, each lit for its time of day, the stars and the soft glows.
//
// Pure and seeded, as the hero's geometry is (`hero-scene.ts`): drawn once on the server, the same every time. Each band
// has two canvases, `wide` (1440 units across, for screens from a tablet up) and `narrow` (390 across, for phones),
// because a phone is not a narrow window onto the wide picture: its clouds are placed for its own width.

import { type Canvas, type Cloud, type CloudSpec, cloud, seededRandom } from './hero-scene';

/** The time of day a cloud is lit for, from the hero's morning to the night and the dawn after it. */
export type SkyLight = 'morning' | 'noon' | 'after' | 'golden' | 'dusk' | 'night' | 'dawn';

/** The bands of the page below How it works, in order. */
export type SkyBand = 'book' | 'strategy' | 'rhythm' | 'footprint' | 'values' | 'trust' | 'questions' | 'start';

/** A band's two canvases: for screens from a tablet up, and for phones. */
export type SkySize = 'wide' | 'narrow';

/** A cloud and the light it is painted in. */
export interface SkyCloud {
  cloud: Cloud;
  light: SkyLight;
}

/** A star: where, how big, and whether it is warm (cream) or white. */
export interface Star {
  x: number;
  y: number;
  r: number;
  warm: boolean;
}

/** A soft round glow behind a band's picture: the sun's, a violet night haze, or the dawn at the horizon. */
export interface Glow {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  tint: 'sun' | 'violet' | 'dawn';
}

/** What a band's canvas holds. */
export interface BandSky {
  canvas: Canvas;
  clouds: readonly SkyCloud[];
  stars: readonly Star[];
  glows: readonly Glow[];
}

/** The order of the bands, top to bottom: each one's light follows the one above. */
export const SKY_BANDS: readonly SkyBand[] = [
  'book',
  'strategy',
  'rhythm',
  'footprint',
  'values',
  'trust',
  'questions',
  'start',
];

type Place = Pick<CloudSpec, 'x' | 'y' | 'w' | 'flat'> & Partial<CloudSpec> & { light: SkyLight };

/** A band's seed: its place in `SKY_BANDS`, so each band's clouds differ and every band's are stable. */
function seedOf(band: SkyBand, size: SkySize): number {
  return 101 + SKY_BANDS.indexOf(band) * 2 + (size === 'narrow' ? 1 : 0);
}

/**
 * Clouds that hold still (the bands have no pause control, so nothing in them moves: WCAG 2.2.2), each placed with its
 * bottom above the band's bottom edge, so no cloud is cut where two bands meet.
 */
function clouds(band: SkyBand, size: SkySize, places: readonly Place[], rand: () => number): SkyCloud[] {
  return places.map(({ light, ...spec }, i) => ({
    light,
    cloud: cloud(
      `sky-${band}-${size}-${i}`,
      'far',
      { opacity: 1, soft: false, duration: 0, amplitude: 0, ...spec },
      rand,
    ),
  }));
}

/** `count` stars over a share of the canvas's height (`top` to `bottom`, 0 to 1), a few of them bigger and warm. */
function stars(canvas: Canvas, count: number, rand: () => number, top = 0, bottom = 1): Star[] {
  return Array.from({ length: count }, () => {
    const big = rand() < 0.1;
    const r = big ? 1.4 + rand() * 0.9 : 0.55 + rand() * 0.8;
    return {
      x: Math.round(rand() * canvas.width * 10) / 10,
      y: Math.round(canvas.height * (top + rand() * (bottom - top)) * 10) / 10,
      r: Math.round(r * 100) / 100,
      warm: rand() < 0.2,
    };
  });
}

type Plan = { canvas: Canvas; places: readonly Place[]; stars?: [number, number?, number?]; glows?: readonly Glow[] };

/** Each band's two canvases, as the approved concepts drew them (desktop and phone, 2026-12-05). */
const PLANS: Readonly<Record<SkyBand, Readonly<Record<SkySize, Plan>>>> = {
  book: {
    wide: {
      canvas: { width: 1440, height: 900 },
      glows: [{ cx: 1040, cy: 470, rx: 480, ry: 380, tint: 'sun' }],
      places: [
        { x: 220, y: 230, w: 700, flat: 0.1, opacity: 0.55, soft: true, light: 'noon' },
        { x: 1300, y: 160, w: 560, flat: 0.12, opacity: 0.5, soft: true, light: 'noon' },
        { x: 120, y: 760, w: 760, flat: 0.18, opacity: 0.8, light: 'noon' },
        { x: 1380, y: 770, w: 700, flat: 0.18, opacity: 0.75, light: 'after' },
      ],
    },
    narrow: {
      canvas: { width: 390, height: 1000 },
      glows: [{ cx: 195, cy: 240, rx: 240, ry: 170, tint: 'sun' }],
      places: [
        { x: 40, y: 520, w: 260, flat: 0.12, opacity: 0.5, soft: true, light: 'noon' },
        { x: 360, y: 760, w: 260, flat: 0.12, opacity: 0.5, soft: true, light: 'after' },
      ],
    },
  },
  strategy: {
    wide: {
      canvas: { width: 1440, height: 900 },
      places: [
        { x: 1200, y: 220, w: 760, flat: 0.1, opacity: 0.5, soft: true, light: 'after' },
        { x: 260, y: 140, w: 520, flat: 0.1, opacity: 0.45, soft: true, light: 'noon' },
        { x: 1320, y: 760, w: 820, flat: 0.18, opacity: 0.8, light: 'after' },
      ],
    },
    narrow: {
      canvas: { width: 390, height: 900 },
      places: [
        { x: 340, y: 520, w: 280, flat: 0.12, opacity: 0.45, soft: true, light: 'after' },
        { x: 30, y: 760, w: 260, flat: 0.12, opacity: 0.45, soft: true, light: 'after' },
      ],
    },
  },
  rhythm: {
    wide: {
      canvas: { width: 1440, height: 1000 },
      glows: [{ cx: 720, cy: 330, rx: 700, ry: 240, tint: 'sun' }],
      places: [
        { x: 180, y: 380, w: 640, flat: 0.12, opacity: 0.55, soft: true, light: 'golden' },
        { x: 1280, y: 460, w: 700, flat: 0.12, opacity: 0.55, soft: true, light: 'golden' },
        { x: 300, y: 930, w: 900, flat: 0.2, opacity: 0.85, light: 'golden' },
        { x: 1200, y: 940, w: 760, flat: 0.2, opacity: 0.8, light: 'dusk' },
      ],
    },
    narrow: {
      canvas: { width: 390, height: 1000 },
      glows: [{ cx: 195, cy: 60, rx: 260, ry: 140, tint: 'sun' }],
      places: [
        { x: 30, y: 420, w: 260, flat: 0.12, opacity: 0.5, soft: true, light: 'golden' },
        { x: 370, y: 860, w: 280, flat: 0.12, opacity: 0.5, soft: true, light: 'dusk' },
      ],
    },
  },
  footprint: {
    wide: {
      canvas: { width: 1440, height: 900 },
      stars: [40, 0.55, 1],
      places: [
        { x: 1180, y: 160, w: 760, flat: 0.1, opacity: 0.55, soft: true, light: 'dusk' },
        { x: 200, y: 260, w: 640, flat: 0.1, opacity: 0.5, soft: true, light: 'dusk' },
        { x: 240, y: 830, w: 820, flat: 0.16, opacity: 0.6, soft: true, light: 'night' },
      ],
    },
    narrow: {
      canvas: { width: 390, height: 1000 },
      stars: [26, 0.55, 1],
      places: [{ x: 330, y: 80, w: 260, flat: 0.1, opacity: 0.5, soft: true, light: 'dusk' }],
    },
  },
  values: {
    wide: {
      canvas: { width: 1440, height: 1300 },
      stars: [260],
      glows: [{ cx: 720, cy: 700, rx: 760, ry: 420, tint: 'violet' }],
      places: [
        { x: 150, y: 1230, w: 900, flat: 0.14, opacity: 0.55, soft: true, light: 'night' },
        { x: 1300, y: 1240, w: 800, flat: 0.14, opacity: 0.5, soft: true, light: 'night' },
      ],
    },
    narrow: {
      canvas: { width: 390, height: 1000 },
      stars: [110],
      glows: [{ cx: 195, cy: 560, rx: 260, ry: 240, tint: 'violet' }],
      places: [],
    },
  },
  trust: {
    wide: { canvas: { width: 1440, height: 800 }, stars: [130], places: [] },
    narrow: { canvas: { width: 390, height: 900 }, stars: [60], places: [] },
  },
  questions: {
    wide: { canvas: { width: 1440, height: 1100 }, stars: [150], places: [] },
    narrow: { canvas: { width: 390, height: 1300 }, stars: [70], places: [] },
  },
  start: {
    wide: {
      canvas: { width: 1440, height: 900 },
      stars: [90, 0, 0.45],
      glows: [{ cx: 720, cy: 880, rx: 820, ry: 300, tint: 'dawn' }],
      places: [
        { x: 200, y: 760, w: 760, flat: 0.12, opacity: 0.7, soft: true, light: 'dawn' },
        { x: 1260, y: 740, w: 760, flat: 0.12, opacity: 0.7, soft: true, light: 'dawn' },
        { x: 360, y: 840, w: 980, flat: 0.2, opacity: 0.9, light: 'dawn' },
        { x: 1150, y: 845, w: 900, flat: 0.2, opacity: 0.9, light: 'dawn' },
      ],
    },
    narrow: {
      canvas: { width: 390, height: 900 },
      stars: [40, 0, 0.4],
      glows: [{ cx: 195, cy: 860, rx: 320, ry: 260, tint: 'dawn' }],
      places: [
        { x: 40, y: 720, w: 280, flat: 0.14, opacity: 0.7, soft: true, light: 'dawn' },
        { x: 360, y: 700, w: 280, flat: 0.14, opacity: 0.7, soft: true, light: 'dawn' },
      ],
    },
  },
};

/** A band's canvas for screens of `size`: its clouds, stars and glows, the same on every call. */
export function bandSky(band: SkyBand, size: SkySize): BandSky {
  const plan = PLANS[band][size];
  const rand = seededRandom(seedOf(band, size));
  const [count = 0, top, bottom] = plan.stars ?? [];
  return {
    canvas: plan.canvas,
    clouds: clouds(band, size, plan.places, rand),
    stars: count > 0 ? stars(plan.canvas, count, rand, top, bottom) : [],
    glows: plan.glows ?? [],
  };
}

/** The lowest any of a band's clouds reaches: the bottom of its shaded base. Kept above the canvas's bottom edge. */
export function lowestCloud(sky: BandSky): number {
  return Math.max(0, ...sky.clouds.map(({ cloud: c }) => c.spec.y + c.spec.w * 0.015 + c.spec.w * c.spec.flat * 0.22));
}
