// The home page's hero scene (#571), *the threshold*, as static markup: a server component with no hooks and no client
// code, drawn from the seeded geometry of `domain/hero-scene.ts`, so the browser never builds it. Each part that moves
// is its own element (an <svg> per cloud, the halo, the doorway, the spill and the aura; a <span> per mote), moved by
// `transform` and `opacity` in `home-hero.module.css`, so its paint filters are drawn once and never again. The parts
// that never move (the sky, the door's frame, the stairs, the traveller and the grain) are plain layers between them.
// The whole scene is decoration: the hero hides it from assistive technology. Its ids are under a prefix, `hero` on the
// home page; a copy elsewhere (behind a dialog, #608, or on the console's sign-in) takes its own, so no id is there twice.
import type { CSSProperties, ReactNode } from 'react';
import {
  type Box,
  type Canvas,
  type Cloud,
  MOTE_RISE,
  SCENE,
  THRESHOLD_SHIFT,
  TRAVELLER_AT,
  TRAVELLER_TRANSFORM,
  cloudBox,
  heroScene,
  percentBox,
  round,
  shifted,
  travellerSoles,
  viewBox,
} from '../domain/hero-scene';
import type { SkyLight } from '../domain/day-sky';
import { TRAVELLER_ART } from '../domain/hero-traveller-art';
import { type SvgNode, renameIds } from '../domain/svg-tree';
import css from './home-hero.module.css';
import { SvgTree } from './svg-tree';

/** The scene's geometry, computed once per server process: it is the same every time. */
const GEOMETRY = heroScene();

/** Custom properties for a layer's style. */
type Vars = Record<`--${string}`, string>;

/** A number for an SVG attribute: two decimals are a hundredth of a canvas unit. */
const n = (value: number) => round(value, 2);

/** `url(#id)` for a shared definition. */
const ref = (id: string) => `url(#${id})`;

/**
 * One layer of the scene: an <svg> over `box` of the canvas, placed in percent so it scales with it. `inShift` draws
 * its children in the door's group, `THRESHOLD_SHIFT` to the right.
 */
function Layer({
  part,
  box,
  className,
  style,
  inShift = false,
  canvas = SCENE,
  hangs = false,
  children,
}: {
  /** What the layer shows, as `data-part`: tests find the scene's parts by it. */
  part: string;
  box: Box;
  className?: string;
  style?: CSSProperties & Vars;
  inShift?: boolean;
  /** The canvas the box is on: the hero's, or the steps' section's below it (#577). */
  canvas?: Canvas;
  /**
   * Whether it may hang below the canvas's bottom edge, over the section underneath: the hero's near clouds do (#577).
   * Every other layer fades out just above that edge (`fadeAtBottom`), so the stairs and their light end with the
   * hero, into the sky, never along a straight line.
   */
  hangs?: boolean;
  children: ReactNode;
}) {
  const at = inShift ? shifted(box) : box;
  const cut = hangs ? {} : fadeAtBottom(at, canvas);
  return (
    <svg
      className={[css.layer, className].filter(Boolean).join(' ')}
      viewBox={viewBox(at)}
      style={{ ...percentBox(at, canvas), ...cut, ...style }}
      data-part={part}
      focusable="false"
      aria-hidden
    >
      {inShift ? <g transform={`translate(${THRESHOLD_SHIFT} 0)`}>{children}</g> : children}
    </svg>
  );
}

/** How far above the canvas's bottom edge a layer that crosses it starts to fade out, in canvas units. */
const BOTTOM_FADE = 70;

/**
 * The mask that fades a layer out over the last `BOTTOM_FADE` units above the canvas's bottom edge, and hides what lies
 * below it; none for a layer that ends above the edge.
 */
function fadeAtBottom(box: Box, canvas: Canvas): CSSProperties {
  if (box.y + box.height <= canvas.height) return {};
  const at = (y: number) => `${String(round(((y - box.y) / box.height) * 100, 3))}%`;
  const mask = `linear-gradient(to bottom, #000 ${at(canvas.height - BOTTOM_FADE)}, transparent ${at(canvas.height)})`;
  return { maskImage: mask, WebkitMaskImage: mask };
}

/** A transform origin inside `box`, in percent, for a point of the canvas: what a breathing layer scales around. */
function originIn(box: Box, x: number, y: number): string {
  return `${round(((x - box.x) / box.width) * 100, 2)}% ${round(((y - box.y) / box.height) * 100, 2)}%`;
}

/** The colours of a cloud for one time of day: its shading from top to bottom, its base, its puffs' twins and crown. */
interface CloudColours {
  top: string;
  mid: string;
  low: string;
  base: string;
  twin: string;
  crown: string;
  /** How strongly the light touches the crown: softer at dusk and at night. */
  crownOpacity: number;
}

/**
 * Each time of day's cloud colours (the redesign of 2026-12-05): the hero's own in the morning, white at noon, warm in
 * the afternoon and at golden hour, rose and violet at dusk, deep blue at night, peach at dawn.
 */
export const CLOUD_LIGHT: Readonly<Record<SkyLight, CloudColours>> = {
  morning: {
    top: '#fffbf2',
    mid: '#f6ead3',
    low: '#dbc39d',
    base: '#9fb2dc',
    twin: '#cdbb9c',
    crown: '#fff6e2',
    crownOpacity: 0.6,
  },
  noon: {
    top: '#ffffff',
    mid: '#f7f5f0',
    low: '#e6e4e2',
    base: '#c9d6ec',
    twin: '#e8e5df',
    crown: '#ffffff',
    crownOpacity: 0.6,
  },
  after: {
    top: '#fffaf0',
    mid: '#f8e6c6',
    low: '#e2bf8c',
    base: '#d4b9a4',
    twin: '#e0c49c',
    crown: '#fff3da',
    crownOpacity: 0.6,
  },
  golden: {
    top: '#fff1d6',
    mid: '#fbcf98',
    low: '#e39a64',
    base: '#cf8a7c',
    twin: '#e3a476',
    crown: '#ffe6bd',
    crownOpacity: 0.6,
  },
  dusk: {
    top: '#ffd9c7',
    mid: '#dca3b0',
    low: '#9b7aa4',
    base: '#5e5290',
    twin: '#a681a6',
    crown: '#ffcfb4',
    crownOpacity: 0.25,
  },
  night: {
    top: '#3f4a82',
    mid: '#2e376c',
    low: '#232b5a',
    base: '#1a2046',
    twin: '#262e5e',
    crown: '#5d6aa8',
    crownOpacity: 0.25,
  },
  dawn: {
    top: '#ffe2c4',
    mid: '#f3b393',
    low: '#b9809a',
    base: '#5b4f8c',
    twin: '#c58c95',
    crown: '#fff0d8',
    crownOpacity: 0.5,
  },
};

/**
 * A cloud's paint, in its own canvas units: its shading gradient, then its shadowed base, its puffs over their shaded
 * twins and the light on its crown, wobbled by the filter `filter` names. The hero's clouds are the morning's; the
 * bands below it take their own time of day (`home-story.tsx`).
 */
export function CloudBody({ cloud, light = 'morning', filter }: { cloud: Cloud; light?: SkyLight; filter: string }) {
  const { spec, puffs, crown, gradient, id } = cloud;
  const { x, y, w, flat } = spec;
  const c = CLOUD_LIGHT[light];
  const fill = ref(id);
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1={n(gradient.y1)} x2="0" y2={n(gradient.y2)} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={c.top} />
          <stop offset="0.55" stopColor={c.mid} />
          <stop offset="1" stopColor={c.low} />
        </linearGradient>
      </defs>
      <g filter={ref(filter)}>
        {/* The shadowed base, tinted by the sky. */}
        <ellipse cx={x} cy={n(y + w * 0.015)} rx={n(w * 0.5)} ry={n(w * flat * 0.22)} fill={c.base} opacity="0.6" />
        {/* Each puff over a shaded twin a little below it: gouache volume. */}
        {puffs.map((p, k) => (
          <circle
            key={`s${k}`}
            cx={n(p.cx + p.r * 0.12)}
            cy={n(p.cy + p.r * 0.22)}
            r={n(p.r * 0.98)}
            fill={c.twin}
            opacity="0.55"
          />
        ))}
        {puffs.map((p, k) => (
          <circle key={`p${k}`} cx={n(p.cx)} cy={n(p.cy)} r={n(p.r)} fill={fill} />
        ))}
        <ellipse cx={x} cy={n(y - w * 0.008)} rx={n(w * 0.46)} ry={n(w * flat * 0.12)} fill={fill} />
        {/* Warm light on the crowns, from the door. */}
        {puffs.slice(-crown).map((p, k) => (
          <circle
            key={`c${k}`}
            cx={n(p.cx + p.r * 0.25)}
            cy={n(p.cy - p.r * 0.3)}
            r={n(p.r * 0.55)}
            fill={c.crown}
            opacity={c.crownOpacity}
          />
        ))}
      </g>
    </>
  );
}

/**
 * A painted cloud in a layer of its own. In the hero (the default) it drifts across and back by its own width's share
 * of its drift. Elsewhere (`canvas`, #577) it holds still, painted with the filters `paint` names (`<paint>-paint` and
 * `<paint>-paint-soft`, from `PaintFilters`), so a section can be drawn without the hero's definitions.
 */
export function CloudLayer({ cloud, canvas, paint = 'hero' }: { cloud: Cloud; canvas?: Canvas; paint?: string }) {
  const { spec } = cloud;
  const box = cloudBox(cloud);
  const drift = `${round((spec.amplitude / box.width) * 100, 3)}%`;
  const still = canvas !== undefined;
  return (
    <Layer
      part={`cloud-${cloud.depth}`}
      box={cloud.box}
      inShift={cloud.shifted}
      canvas={canvas}
      hangs={!still && cloud.depth === 'near'}
      className={still ? undefined : css.drift}
      style={
        still
          ? { opacity: spec.opacity }
          : { opacity: spec.opacity, '--dur': `${spec.duration}s`, '--from': `-${drift}`, '--to': drift }
      }
    >
      <CloudBody cloud={cloud} filter={spec.soft ? `${paint}-paint-soft` : `${paint}-paint`} />
    </Layer>
  );
}

/**
 * The filters that make a cloud look painted, `<prefix>-paint` and its softer, hazier `<prefix>-paint-soft`, and the
 * paper's grain, `<prefix>-grain`: the hero's (`hero`), and the same again for a section drawn in its style (#577),
 * under its own ids so each part of the page stands on its own definitions.
 */
export function PaintFilters({ prefix, fine = false }: { prefix: string; fine?: boolean }) {
  // A phone's canvas is 390 units across, not 1440: the same wobble there would melt a cloud, so `fine` paints smaller.
  const [freq, scale, blur, softFreq, softScale, softBlur] = fine
    ? ['0.02', '16', '0.7', '0.016', '22', '3.5']
    : ['0.012', '26', '0.9', '0.009', '34', '5'];
  return (
    <>
      <filter id={`${prefix}-paint`} x="-20%" y="-30%" width="140%" height="160%">
        <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves="3" seed="7" result="n" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale={scale}
          xChannelSelector="R"
          yChannelSelector="G"
          result="d"
        />
        <feGaussianBlur in="d" stdDeviation={blur} />
      </filter>
      <filter id={`${prefix}-paint-soft`} x="-20%" y="-30%" width="140%" height="160%">
        <feTurbulence type="fractalNoise" baseFrequency={softFreq} numOctaves="3" seed="3" result="n" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale={softScale}
          xChannelSelector="R"
          yChannelSelector="G"
          result="d"
        />
        <feGaussianBlur in="d" stdDeviation={softBlur} />
      </filter>
      <filter id={`${prefix}-grain`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.78" numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
    </>
  );
}

/**
 * The door's own gradients and filters, under `<prefix>-…` ids: its light and halo, its frame's two faces, the light
 * spilling down the stairs and their underside, the rough edge of its paint and the blur of its glow. The hero's are
 * `hero`; a door drawn elsewhere on the same page (`door-vignette.tsx`) takes its own prefix, so no id is there twice.
 */
export function DoorDefinitions({ prefix }: { prefix: string }) {
  return (
    <>
      <radialGradient id={`${prefix}-door-light`} cx="1090" cy="640" r="360" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#fff8e4" />
        <stop offset="0.28" stopColor="#ffe0a0" />
        <stop offset="0.55" stopColor="#f6ad4c" />
        <stop offset="0.82" stopColor="#d9772b" />
        <stop offset="1" stopColor="#8f4419" />
      </radialGradient>
      <radialGradient id={`${prefix}-door-halo`} cx="1090" cy="560" r="380" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#ffe7b0" stopOpacity="0.95" />
        <stop offset="0.45" stopColor="#ffd590" stopOpacity="0.35" />
        <stop offset="1" stopColor="#ffd590" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${prefix}-frame-front`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fdf6e8" />
        <stop offset="0.7" stopColor="#f3e6cd" />
        <stop offset="1" stopColor="#e9d7b6" />
      </linearGradient>
      <linearGradient id={`${prefix}-frame-side`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#b89f7c" />
        <stop offset="1" stopColor="#8d7356" />
      </linearGradient>
      <linearGradient id={`${prefix}-spill`} x1="0.85" y1="0" x2="0.1" y2="1">
        <stop offset="0" stopColor="#ffe2a8" stopOpacity="0.95" />
        <stop offset="1" stopColor="#ffdca0" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${prefix}-underside`} x1="0.8" y1="0" x2="0.2" y2="1">
        <stop offset="0" stopColor="#7e8fc0" />
        <stop offset="1" stopColor="#6f86c4" stopOpacity="0" />
      </linearGradient>
      <filter id={`${prefix}-rough`} x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="11" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <filter id={`${prefix}-glow-blur`} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="22" />
      </filter>
    </>
  );
}

/**
 * The gradients and filters the layers share, in a zero-size <svg> (not `display: none`, which would void them), under
 * `paint`'s ids.
 */
function SharedDefinitions({ paint }: { paint: string }) {
  return (
    <svg className={css.defs} focusable="false" aria-hidden>
      <defs>
        <linearGradient id={`${paint}-sky`} x1="1" y1="0" x2="0.15" y2="1">
          <stop offset="0" stopColor="#2a5bc6" />
          <stop offset="0.42" stopColor="#5a8ce4" />
          <stop offset="0.78" stopColor="#93b8f0" />
          <stop offset="1" stopColor="#bcd4f6" />
        </linearGradient>
        <radialGradient id={`${paint}-haze`} cx="1090" cy="470" r="620" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffd99a" stopOpacity="0.55" />
          <stop offset="0.45" stopColor="#ffd2a0" stopOpacity="0.18" />
          <stop offset="1" stopColor="#ffd2a0" stopOpacity="0" />
        </radialGradient>
        {/* Morning light on the left, behind the words, so they read on the sky at any width. */}
        <radialGradient id={`${paint}-veil`} cx="250" cy="420" r="640" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fdf6e8" stopOpacity="0.34" />
          <stop offset="0.6" stopColor="#fdf6e8" stopOpacity="0.14" />
          <stop offset="1" stopColor="#fdf6e8" stopOpacity="0" />
        </radialGradient>
        <DoorDefinitions prefix={paint} />
        <PaintFilters prefix={paint} />
        <filter id={`${paint}-rim-blur`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="0.8" />
        </filter>
        <filter id={`${paint}-echo-blur`} x="-50%" y="-25%" width="200%" height="150%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
        <filter id={`${paint}-aura-blur`} x="-120%" y="-70%" width="340%" height="240%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>
    </svg>
  );
}

// The door's group, in the prototype's own units (before `THRESHOLD_SHIFT`).
const DOORWAY = 'M1012 325 A78 78 0 0 1 1168 325 L1168 720 L1012 720 Z';
const HALO_BOX: Box = { x: 710, y: 180, width: 760, height: 760 };
const DOOR_BOX: Box = { x: 910, y: 138, width: 384, height: 626 };
const DOORWAY_BOX: Box = { x: 978, y: 236, width: 224, height: 556 };
const SPILL_BOX: Box = { x: 556, y: 716, width: 616, height: 188 };
const STAIRS_BOX: Box = { x: 512, y: 744, width: 662, height: 264 };
/** What paints a part of the door: the prefix of its definitions' ids (`DoorDefinitions`), the hero's by default. */
interface Painted {
  paint?: string;
}

/** The warm halo around the door, in the door's own units. */
export function DoorHalo({ paint = 'hero' }: Painted) {
  return <circle cx="1090" cy="560" r="380" fill={ref(`${paint}-door-halo`)} />;
}

/** The door's frame: its shaded side, its cream front around the doorway, and its sill. */
export function DoorFrame({ paint = 'hero' }: Painted) {
  return (
    <g filter={ref(`${paint}-rough`)}>
      <path d="M978 300 A140 140 0 0 1 1258 300 L1258 726 L978 726 Z" fill={ref(`${paint}-frame-side`)} />
      <path
        fill={ref(`${paint}-frame-front`)}
        fillRule="evenodd"
        d={`M950 290 A140 140 0 0 1 1230 290 L1230 720 L950 720 Z ${DOORWAY}`}
      />
      <path d="M922 720 L1262 720 L1282 734 L942 734 Z" fill="#fbebcc" />
      <path d="M942 734 L1282 734 L1282 752 L942 752 Z" fill="#c9a57d" />
    </g>
  );
}

/** The light in the doorway, with the shade of its left jamb and two soft beams. */
export function DoorLight({ paint = 'hero' }: Painted) {
  return (
    <g filter={ref(`${paint}-rough`)}>
      <path d={DOORWAY} fill={ref(`${paint}-door-light`)} />
      <path d="M1012 325 A78 78 0 0 1 1034 270 L1034 720 L1012 720 Z" fill="#8a4a1f" opacity="0.28" />
      <g opacity="0.35">
        <rect x="1052" y="300" width="10" height="420" fill="#fff6dc" filter={ref(`${paint}-glow-blur`)} />
        <rect x="1112" y="330" width="14" height="390" fill="#fff6dc" filter={ref(`${paint}-glow-blur`)} />
      </g>
    </g>
  );
}

/** The door's light spilling down the stairs. */
export function DoorSpill({ paint = 'hero' }: Painted) {
  return <path d="M1012 720 L1168 720 L1150 900 L560 900 Z" fill={ref(`${paint}-spill`)} />;
}

/** The twelve stairs down from the door, over their shaded underside. */
export function Stairs({ paint = 'hero' }: Painted) {
  const { underside, steps } = GEOMETRY.stairs;
  return (
    <g filter={ref(`${paint}-rough`)}>
      <path d={underside} fill={ref(`${paint}-underside`)} opacity="0.85" />
      {steps.map((step) => (
        <path key={step.d} d={step.d} fill={step.fill} />
      ))}
    </g>
  );
}

/**
 * The traveller's own box, around his back toe (`TRAVELLER_AT`) in canvas units: the figure, about 197 tall, from the
 * tip of his scarf on the left to his far elbow on the right, with the shadows at his feet and room for the grain's edge.
 */
const TRAVELLER_BOX: Box = { x: -52, y: -204, width: 96, height: 212 };
const AURA_BOX: Box = { x: -60, y: -240, width: 144, height: 280 };
const MIST_BOX: Box = { x: -40, y: -32, width: 80, height: 44 };

/** A box of the traveller's, on the canvas (still in the door's group). */
function aroundTraveller(box: Box): Box {
  return { ...box, x: box.x + TRAVELLER_AT.x, y: box.y + TRAVELLER_AT.y };
}

/** Where each shoe stands, in canvas units: the shadows and the mist are centred under it. */
const SOLES = travellerSoles();

/** A shoe's centre on the canvas, and half its length. */
const underShoe = (sole: { left: number; right: number; y: number }) => ({
  cx: n((sole.left + sole.right) / 2),
  cy: n(sole.y),
  half: (sole.right - sole.left) / 2,
});
const BACK = underShoe(SOLES.back);
const FRONT = underShoe(SOLES.front);

/** The traveller's drawing under each prefix's ids, renamed once per server process. */
const TRAVELLERS = new Map<string, readonly SvgNode[]>([['hero', TRAVELLER_ART]]);

/** The traveller's drawing with its own ids (`hero-trav-…`) under `paint`'s. */
function travellerArt(paint: string): readonly SvgNode[] {
  const known = TRAVELLERS.get(paint);
  if (known) return known;
  const art = renameIds(TRAVELLER_ART, 'hero-', `${paint}-`);
  TRAVELLERS.set(paint, art);
  return art;
}

/** A cloud of the scene with its gradient's id under `paint`'s, in place of the hero's (`hero-cloud-…`). */
function painted(cloud: Cloud, paint: string): Cloud {
  return paint === 'hero' ? cloud : { ...cloud, id: `${paint}${cloud.id.slice('hero'.length)}` };
}

/**
 * The traveller (#595): soft shadows on the steps under his shoes, then the figure the founder approved on 2026-12-05,
 * a man in a camel trench coat with a brick-red scarf blowing left, his hands crossed behind his back. The figure is
 * data (`domain/hero-traveller-art.ts`, written by `tooling/hero-traveller.mjs`) with its own paper grain and lean,
 * drawn by `SvgTree` and placed by `TRAVELLER_TRANSFORM`.
 */
function Traveller({ paint }: { paint: string }) {
  return (
    <Layer part="traveller" box={aroundTraveller(TRAVELLER_BOX)} inShift>
      <g fill="#2b3a6b" filter={ref(`${paint}-rim-blur`)}>
        <ellipse cx={BACK.cx} cy={n(BACK.cy + 0.6)} rx={n(BACK.half + 2)} ry="2.2" opacity="0.26" />
        <ellipse cx={FRONT.cx} cy={n(FRONT.cy + 0.6)} rx={n(FRONT.half + 2)} ry="2" opacity="0.22" />
      </g>
      <g transform={TRAVELLER_TRANSFORM}>
        <SvgTree nodes={travellerArt(paint)} />
      </g>
    </Layer>
  );
}

/**
 * The scene, layer by layer from the back: the sky, the far clouds, the door's halo, the door, its light, the cloud
 * beside it, the light spilling down the stairs, the stairs, the traveller's aura, the traveller, the mist at their
 * feet, the dust, the near clouds and the grain over everything.
 *
 * `paint` is the prefix of every id it defines, `hero` by default, as on the home page. A copy that can be in the same
 * document as the home page's, kept hidden by Next.js after a visitor moved on, takes another: a reference to an id
 * finds the first element with it, hidden or not, where a hidden gradient paints nothing.
 */
export function HeroScene({ paint = 'hero' }: { paint?: string } = {}) {
  const { far, mid, near, motes } = GEOMETRY;
  return (
    <div className={css.stage}>
      <SharedDefinitions paint={paint} />
      <svg
        className={css.sky}
        viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}
        preserveAspectRatio="none"
        focusable="false"
        aria-hidden
      >
        <rect width={SCENE.width} height={SCENE.height} fill={ref(`${paint}-sky`)} />
        <rect width={SCENE.width} height={SCENE.height} fill={ref(`${paint}-haze`)} />
        <rect width={SCENE.width} height={SCENE.height} fill={ref(`${paint}-veil`)} />
      </svg>
      {far.map((c) => (
        <CloudLayer key={c.id} cloud={painted(c, paint)} paint={paint} />
      ))}
      <Layer part="halo" box={HALO_BOX} inShift className={css.glow}>
        <DoorHalo paint={paint} />
      </Layer>
      <Layer part="door" box={DOOR_BOX} inShift>
        <DoorFrame paint={paint} />
      </Layer>
      <Layer
        part="door-light"
        box={DOORWAY_BOX}
        inShift
        className={css.glow}
        style={{ '--origin': originIn(DOORWAY_BOX, 1090, 560) }}
      >
        <DoorLight paint={paint} />
      </Layer>
      {mid.map((c) => (
        <CloudLayer key={c.id} cloud={painted(c, paint)} paint={paint} />
      ))}
      <Layer part="spill" box={SPILL_BOX} inShift className={`${css.spill} ${css.screen}`}>
        <DoorSpill paint={paint} />
      </Layer>
      <Layer part="stairs" box={STAIRS_BOX} inShift>
        <Stairs paint={paint} />
      </Layer>
      {/* The prototype gave the aura `opacity="0.34"`, but its breathing animation's opacity overrode it: the approved
          aura breathes between 0.78 and 1, as the door's light does. */}
      <Layer part="aura" box={aroundTraveller(AURA_BOX)} inShift className={`${css.glow} ${css.screen}`}>
        <ellipse
          cx="12"
          cy="-100"
          rx="30"
          ry="98"
          fill="#ffe3ae"
          filter={ref(`${paint}-aura-blur`)}
          transform={`translate(${TRAVELLER_AT.x} ${TRAVELLER_AT.y})`}
        />
      </Layer>
      <Traveller paint={paint} />
      <Layer part="mist" box={aroundTraveller(MIST_BOX)} inShift className={css.screen}>
        <g fill="#fff1d6" filter={ref(`${paint}-echo-blur`)}>
          <ellipse cx={BACK.cx} cy={n(BACK.cy - 1.6)} rx={n(BACK.half + 4)} ry="3.6" opacity="0.35" />
          <ellipse cx={FRONT.cx} cy={n(FRONT.cy - 1.6)} rx={n(FRONT.half + 4)} ry="3.4" opacity="0.32" />
        </g>
      </Layer>
      {motes.map((m, k) => {
        const size = m.r * 2;
        const box = percentBox(shifted({ x: m.cx - m.r, y: m.cy - m.r, width: size, height: size }));
        const vars: Vars = {
          '--d': `${round(m.duration, 3)}s`,
          '--delay': `${round(m.delay, 3)}s`,
          '--dx': `${round((m.dx / size) * 100, 2)}%`,
          '--rise': `${round((-MOTE_RISE / size) * 100, 2)}%`,
          '--o': `${round(m.opacity, 3)}`,
        };
        return <span key={k} className={css.mote} style={{ ...box, ...vars }} data-part="mote" />;
      })}
      {near.map((c) => (
        <CloudLayer key={c.id} cloud={painted(c, paint)} paint={paint} />
      ))}
      <svg
        className={css.grain}
        viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}
        preserveAspectRatio="none"
        focusable="false"
        aria-hidden
      >
        <rect width={SCENE.width} height={SCENE.height} filter={ref(`${paint}-grain`)} />
      </svg>
    </div>
  );
}
