// The home page's hero scene (#571), *the threshold*, as static markup: a server component with no hooks and no client
// code, drawn from the seeded geometry of `domain/hero-scene.ts`, so the browser never builds it. Each part that moves
// is its own element (an <svg> per cloud, the halo, the doorway, the spill and the aura; a <span> per mote), moved by
// `transform` and `opacity` in `home-hero.module.css`, so its paint filters are drawn once and never again. The parts
// that never move (the sky, the door's frame, the stairs, the traveller and the grain) are plain layers between them.
// The whole scene is decoration: the hero hides it from assistive technology.
import type { CSSProperties, ReactNode } from 'react';
import {
  type Box,
  type Canvas,
  type Cloud,
  MOTE_RISE,
  SCENE,
  THRESHOLD_SHIFT,
  TRAVELLER,
  TRAVELLER_AT,
  TRAVELLER_LEAN,
  TRAVELLER_RIG,
  limb,
  type Point,
  type TravellerPart,
  cloudBox,
  heroScene,
  percentBox,
  round,
  shifted,
  viewBox,
} from '../domain/hero-scene';
import css from './home-hero.module.css';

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

/**
 * A painted cloud in a layer of its own. In the hero (the default) it drifts across and back by its own width's share
 * of its drift. Elsewhere (`canvas`, #577) it holds still, painted with the filters `paint` names (`<paint>-paint` and
 * `<paint>-paint-soft`, from `PaintFilters`), so a section can be drawn without the hero's definitions.
 */
export function CloudLayer({ cloud, canvas, paint = 'hero' }: { cloud: Cloud; canvas?: Canvas; paint?: string }) {
  const { spec, puffs, crown, gradient, id } = cloud;
  const { x, y, w, flat } = spec;
  const box = cloudBox(cloud);
  const drift = `${round((spec.amplitude / box.width) * 100, 3)}%`;
  const fill = ref(id);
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
      <defs>
        <linearGradient id={id} x1="0" y1={n(gradient.y1)} x2="0" y2={n(gradient.y2)} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fffbf2" />
          <stop offset="0.55" stopColor="#f6ead3" />
          <stop offset="1" stopColor="#dbc39d" />
        </linearGradient>
      </defs>
      <g filter={ref(spec.soft ? `${paint}-paint-soft` : `${paint}-paint`)}>
        {/* The shadowed base, tinted by the sky. */}
        <ellipse cx={x} cy={n(y + w * 0.015)} rx={n(w * 0.5)} ry={n(w * flat * 0.22)} fill="#9fb2dc" opacity="0.6" />
        {/* Each puff over a shaded twin a little below it: gouache volume. */}
        {puffs.map((p, k) => (
          <circle
            key={`s${k}`}
            cx={n(p.cx + p.r * 0.12)}
            cy={n(p.cy + p.r * 0.22)}
            r={n(p.r * 0.98)}
            fill="#cdbb9c"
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
            fill="#fff6e2"
            opacity="0.6"
          />
        ))}
      </g>
    </Layer>
  );
}

/**
 * The filters that make a cloud look painted, `<prefix>-paint` and its softer, hazier `<prefix>-paint-soft`, and the
 * paper's grain, `<prefix>-grain`: the hero's (`hero`), and the same again for a section drawn in its style (#577),
 * under its own ids so each part of the page stands on its own definitions.
 */
export function PaintFilters({ prefix }: { prefix: string }) {
  return (
    <>
      <filter id={`${prefix}-paint`} x="-20%" y="-30%" width="140%" height="160%">
        <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="7" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G" result="d" />
        <feGaussianBlur in="d" stdDeviation="0.9" />
      </filter>
      <filter id={`${prefix}-paint-soft`} x="-20%" y="-30%" width="140%" height="160%">
        <feTurbulence type="fractalNoise" baseFrequency="0.009" numOctaves="3" seed="3" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="34" xChannelSelector="R" yChannelSelector="G" result="d" />
        <feGaussianBlur in="d" stdDeviation="5" />
      </filter>
      <filter id={`${prefix}-grain`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.78" numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
    </>
  );
}

/** The gradients and filters the layers share, in a zero-size <svg> (not `display: none`, which would void them). */
function SharedDefinitions() {
  return (
    <svg className={css.defs} focusable="false" aria-hidden>
      <defs>
        <linearGradient id="hero-sky" x1="1" y1="0" x2="0.15" y2="1">
          <stop offset="0" stopColor="#2a5bc6" />
          <stop offset="0.42" stopColor="#5a8ce4" />
          <stop offset="0.78" stopColor="#93b8f0" />
          <stop offset="1" stopColor="#bcd4f6" />
        </linearGradient>
        <radialGradient id="hero-haze" cx="1090" cy="470" r="620" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffd99a" stopOpacity="0.55" />
          <stop offset="0.45" stopColor="#ffd2a0" stopOpacity="0.18" />
          <stop offset="1" stopColor="#ffd2a0" stopOpacity="0" />
        </radialGradient>
        {/* Morning light on the left, behind the words, so they read on the sky at any width. */}
        <radialGradient id="hero-veil" cx="250" cy="420" r="640" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fdf6e8" stopOpacity="0.34" />
          <stop offset="0.6" stopColor="#fdf6e8" stopOpacity="0.14" />
          <stop offset="1" stopColor="#fdf6e8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hero-door-light" cx="1090" cy="640" r="360" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff8e4" />
          <stop offset="0.28" stopColor="#ffe0a0" />
          <stop offset="0.55" stopColor="#f6ad4c" />
          <stop offset="0.82" stopColor="#d9772b" />
          <stop offset="1" stopColor="#8f4419" />
        </radialGradient>
        <radialGradient id="hero-door-halo" cx="1090" cy="560" r="380" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffe7b0" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#ffd590" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ffd590" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-frame-front" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fdf6e8" />
          <stop offset="0.7" stopColor="#f3e6cd" />
          <stop offset="1" stopColor="#e9d7b6" />
        </linearGradient>
        <linearGradient id="hero-frame-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b89f7c" />
          <stop offset="1" stopColor="#8d7356" />
        </linearGradient>
        <linearGradient id="hero-spill" x1="0.85" y1="0" x2="0.1" y2="1">
          <stop offset="0" stopColor="#ffe2a8" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffdca0" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hero-underside" x1="0.8" y1="0" x2="0.2" y2="1">
          <stop offset="0" stopColor="#7e8fc0" />
          <stop offset="1" stopColor="#6f86c4" stopOpacity="0" />
        </linearGradient>
        <PaintFilters prefix="hero" />
        <filter id="hero-rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="11" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="hero-glow-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="22" />
        </filter>
        {PAINT_GRADIENTS.map(([id, x1, x2, stops]) => (
          <linearGradient key={id} id={id} x1={x1} y1="0" x2={x2} y2="0" gradientUnits="userSpaceOnUse">
            {stops.map(([offset, color, opacity]) => (
              <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
            ))}
          </linearGradient>
        ))}
        <linearGradient id="hero-ghost-fade" x1="0" y1="-180" x2="0" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.86" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.5" />
        </linearGradient>
        <mask id="hero-ghost" maskUnits="userSpaceOnUse" x="-40" y="-190" width="110" height="200">
          <rect x="-40" y="-190" width="110" height="200" fill={ref('hero-ghost-fade')} />
        </mask>
        {PLANE_PARTS.map((part) => (
          <clipPath key={part} id={`hero-clip-${part}`}>
            <path d={TRAVELLER[part]} />
          </clipPath>
        ))}
        <filter id="hero-plane-soft" x="-20%" y="-10%" width="140%" height="120%">
          <feGaussianBlur stdDeviation="0.7" />
        </filter>
        <filter id="hero-fig-soft" x="-25%" y="-10%" width="150%" height="125%">
          <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="5" result="n" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="1.6"
            xChannelSelector="R"
            yChannelSelector="G"
            result="d"
          />
          <feGaussianBlur in="d" stdDeviation="0.45" />
        </filter>
        <filter id="hero-rim-blur" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="0.8" />
        </filter>
        <filter id="hero-echo-blur" x="-50%" y="-25%" width="200%" height="150%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
        <filter id="hero-aura-blur" x="-120%" y="-70%" width="340%" height="240%">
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
/** The traveller's own box, in their local units (the back toe at 0, 0). */
const TRAVELLER_BOX: Box = { x: -34, y: -190, width: 104, height: 206 };
const AURA_BOX: Box = { x: -42, y: -230, width: 144, height: 270 };
const MIST_BOX: Box = { x: -20, y: -34, width: 78, height: 46 };

/** A box of the traveller's, on the canvas (still in the door's group). */
function aroundTraveller(box: Box): Box {
  return { ...box, x: box.x + TRAVELLER_AT.x, y: box.y + TRAVELLER_AT.y };
}

/** The gradients the traveller is painted with: [id, x1, x2, stops as [offset, colour, opacity]], in local units. */
const PAINT_GRADIENTS: readonly [string, number, number, readonly [number, string, number][]][] = [
  [
    'hero-jacket',
    -8,
    38,
    [
      [0, '#3f5086', 1],
      [0.5, '#4f649c', 1],
      [1, '#5a6fa5', 1],
    ],
  ],
  [
    'hero-trousers-back',
    -6,
    14,
    [
      [0, '#9a6d33', 1],
      [1, '#bd8d45', 1],
    ],
  ],
  [
    'hero-trousers-front',
    12,
    42,
    [
      [0, '#b98a45', 1],
      [0.6, '#d6a756', 1],
      [1, '#e8bf6c', 1],
    ],
  ],
];

/** Each part's flat base colour. */
const TRAVELLER_PAINT: Record<TravellerPart, string> = {
  backLeg: ref('hero-trousers-back'),
  frontLeg: ref('hero-trousers-front'),
  backFoot: '#2f3858',
  frontFoot: '#3a4568',
  upperArmR: '#52679f',
  jacket: ref('hero-jacket'),
  upperArmL: '#4a5f98',
  forearmR: '#4b6098',
  forearmL: '#4a5f98',
  handR: '#b47d5a',
  handL: '#b47d5a',
  thumb: '#bb845f',
  neck: '#c08a66',
  collar: '#7d90c2',
  face: '#d7a07a',
  hair: '#3b2a22',
  ear: '#d29a72',
};

/** Where the door's light comes from, as a unit vector in the traveller's units: up and to the right. */
const LIGHT: Point = { x: 0.62, y: -0.78 };

/** A plane of light or shade on a part, kept inside it: [part, path, fill, opacity]. */
type Plane = readonly [TravellerPart, string, string, number];

/**
 * The two planes an arm gets from the door's light: a shade plane shifted away from the light, then a thinner lit
 * plane shifted towards it, both thinner capsules of the same limb, clipped to it.
 */
function limbPlanes(
  part: TravellerPart,
  a: Point,
  ra: number,
  b: Point,
  rb: number,
  lit: string,
  shade: string,
): readonly Plane[] {
  const off = (k: Point, s: number): Point => ({ x: k.x + LIGHT.x * s, y: k.y + LIGHT.y * s });
  return [
    [part, limb(off(a, -ra * 0.5), ra * 0.78, off(b, -rb * 0.5), rb * 0.78, 0.6), shade, 0.55],
    [part, limb(off(a, ra * 0.45), ra * 0.5, off(b, rb * 0.45), rb * 0.5, 0.2), lit, 0.8],
  ];
}

const rig = TRAVELLER_RIG;

/**
 * The planes of light and shade laid on each part, in the order painted. The jacket, one continuous plane: the near
 * third in cool shade, a soft centre-back crease, the far third lit to a mid-light blue, a dark core-shadow band inside
 * the door's warm rim, the shoulders' top edge, the collar's shadow, a shoulder blade, the hem's underside, and the
 * shadow the forearms and the clasp throw on the lower back, so the clasp is ringed by the darkest blue. The arms: each
 * a shade and a light plane from the rig, the door's light along the far sleeve's outer edge, the near elbow's fold,
 * the cuffs where the arms meet the hands. The hands, low in value with a warm rim on the door side. The neck in shade
 * under the hair, lit on its far side. The collar's lit top edge. The cheekbone and jaw. The hair in two planes, lit
 * upper right and dark at the nape, with two clumps. The ear's hollow.
 */
const PLANES: readonly Plane[] = [
  ['jacket', 'M-9 -150 L9 -150 C8.4 -128 8.8 -106 9.6 -80 L-9 -80 Z', '#2f3f6e', 0.4],
  ['jacket', 'M17 -148 C17.4 -128 17.8 -108 18.2 -84 L19.8 -84 C19.4 -108 19 -128 18.6 -148 Z', '#2b3a66', 0.22],
  [
    'jacket',
    'M23 -148.6 L36 -137 C37.2 -124 37.8 -110 38 -96 C38.1 -92 38 -88 37.8 -85 L28 -83.4 C29 -100 28.6 -120 25.8 -138 C25.2 -143 24.4 -146 23 -148.6 Z',
    '#8095c8',
    0.7,
  ],
  [
    'jacket',
    'M33.4 -141 C35.6 -128 36.4 -112 36.4 -96 C36.4 -91 36.2 -87 35.8 -84.4 L33.6 -84.2 C34 -88 34.2 -92 34.2 -96 C34.2 -112 33.4 -128 31.2 -140 Z',
    '#3a4a7c',
    0.4,
  ],
  [
    'jacket',
    'M36 -137 C37.2 -124 37.8 -110 38 -96 C38.1 -92 38 -88 37.8 -85 L36.4 -84.8 C36.6 -88 36.7 -92 36.6 -96 C36.4 -110 35.8 -124 34.6 -136.4 Z',
    '#e8d2a8',
    0.85,
  ],
  [
    'jacket',
    'M-3 -139 C2 -144 8 -147.6 13 -149 L23.4 -148.6 C28.2 -147.2 32.6 -142.6 36 -137 L34.2 -136.6 C31 -141.4 27 -145 23 -146.4 L13.4 -146.8 C9 -145.4 4 -142.4 -1.4 -137.8 Z',
    '#8ea0cf',
    0.5,
  ],
  ['jacket', 'M7 -146.4 C11 -143.6 20 -143.2 28.4 -146.2 C24.8 -140.6 11.6 -140.4 7 -146.4 Z', '#2b3a66', 0.5],
  ['jacket', 'M24 -142 C29 -138 30.6 -130 29 -122 C26.6 -126 24.6 -132 23 -140 Z', '#a9b8e0', 0.3],
  ['jacket', 'M-3 -83.6 C11 -82.4 27 -82.8 37.8 -85 L38 -87.6 C27 -85.4 11 -85 -3.2 -86.2 Z', '#2b3a66', 0.45],
  [
    'jacket',
    'M6 -112 C5 -106 5.4 -99 8 -94 C11 -89 17 -87 23 -88 C28.4 -89 32 -93 32.4 -99 C32.8 -105 30 -110 25 -112 C19 -114.4 11 -114 6 -112 Z',
    '#243258',
    0.5,
  ],
  ...limbPlanes('upperArmR', rig.shoulderR, 6.2, rig.elbowR, 5.6, '#7d91c5', '#3a4a7c'),
  ...limbPlanes('upperArmL', rig.shoulderL, 7, rig.elbowL, 6.4, '#6f84bb', '#243258'),
  ...limbPlanes('forearmR', rig.elbowR, 5.4, rig.wristR, 4.4, '#7d91c5', '#2f3f6e'),
  ...limbPlanes('forearmL', rig.elbowL, 6.2, rig.wristL, 4.8, '#6f84bb', '#243258'),
  [
    'upperArmR',
    'M40 -140 C44.2 -132 46.4 -124 46.2 -116 L44.6 -116 C44.6 -124 42.6 -131 38.6 -138.6 Z',
    '#e8d2a8',
    0.8,
  ],
  [
    'upperArmL',
    'M-15.6 -117.6 C-12.2 -115.6 -7.6 -115.2 -4 -116.4 L-3.8 -114.6 C-7.6 -113.4 -12.4 -113.8 -15.4 -115.8 Z',
    '#243258',
    0.55,
  ],
  [
    'upperArmL',
    'M-15.2 -114.8 C-12 -112.8 -7.6 -112.6 -4 -113.8 L-4 -113 C-7.6 -111.8 -12.2 -112 -15.4 -114 Z',
    '#8a9dcd',
    0.4,
  ],
  [
    'forearmL',
    'M4.2 -107.6 C6.8 -105.4 10 -104.4 13.8 -104.6 L14.2 -102.2 C10 -102 6.4 -103.2 3.6 -105.6 Z',
    '#243258',
    0.6,
  ],
  [
    'forearmR',
    'M20.2 -104.8 C23.6 -104.2 27 -105.2 29.6 -107.6 L30.6 -105.6 C27.6 -103.2 23.8 -102.2 20 -102.8 Z',
    '#2f3f6e',
    0.6,
  ],
  [
    'handL',
    'M11.6 -107 C15 -107.2 18.8 -106.4 22.4 -106 C24.6 -105.8 26.4 -104.6 27 -102.6 L25.4 -102.4 C25 -103.8 23.6 -104.4 22 -104.4 C18.4 -104.6 15 -105.2 11.4 -105 Z',
    '#d6a27c',
    0.8,
  ],
  [
    'handL',
    'M8.6 -101.4 C9 -98.8 11 -97.4 14 -97.2 C18 -97 22.4 -97.4 25.4 -98.4 L24.8 -100 C22 -99.2 18 -99 14.2 -99.2 C11.6 -99.4 10 -100.2 9.4 -101.6 Z',
    '#8d5c3f',
    0.7,
  ],
  [
    'thumb',
    'M19.6 -106.8 C21.6 -108 24.2 -107.6 25.8 -106 L24.8 -105.2 C23.4 -106.4 21.6 -106.6 20 -105.8 Z',
    '#e3b08a',
    0.7,
  ],
  ['handR', 'M20.4 -98.2 C18.6 -95 18.8 -90.8 21.4 -88.8 L22.4 -90 C20.4 -91.8 20.2 -95 21.8 -97.6 Z', '#8d5c3f', 0.7],
  ['handR', 'M26.6 -98.4 C28 -96 28.6 -92.8 27.6 -90.2 L28.8 -90.4 C29.6 -93.4 29 -96.6 27.8 -99 Z', '#e3b08a', 0.8],
  [
    'neck',
    'M12 -158.6 C15 -157.4 19 -157 23.4 -158.6 C26 -159.4 27.8 -159 28.6 -157.8 L28.2 -155.4 C24 -154.6 18 -154.2 12.4 -155.2 Z',
    '#8f5e44',
    0.7,
  ],
  [
    'neck',
    'M26 -157 L28.6 -157.8 C28 -154.6 27.4 -151.6 26.8 -148.4 L25 -148.4 C25.6 -151.4 26 -154.4 26 -157 Z',
    '#e3b08a',
    0.8,
  ],
  [
    'collar',
    'M7 -146.4 C10 -150 14.6 -151.8 19 -151.8 C23.4 -151.8 26.6 -150 28.4 -147 L27.4 -147 C25.6 -149.2 22.8 -150.4 19 -150.4 C15 -150.4 11.4 -149.2 8.2 -146.6 Z',
    '#aab8df',
    0.85,
  ],
  [
    'face',
    'M27.6 -166.4 C30.8 -166 33.2 -162.6 32.8 -158.4 L31.2 -158.4 C31.2 -161.8 29.6 -164.4 27.2 -165.2 Z',
    '#f0c29a',
    0.9,
  ],
  [
    'face',
    'M32.8 -158.4 C32.6 -155.4 31.2 -152.8 29 -151.6 C27.8 -151 26.8 -151.2 26.2 -151.6 L26.2 -154.4 C27.8 -154 29.8 -154.8 31.2 -158 Z',
    '#a86f4f',
    0.7,
  ],
  [
    'hair',
    'M17 -176.4 C23 -176.8 27 -174.4 28.8 -170.4 C29.6 -168.6 29.4 -166 28.4 -164 L25.2 -165.4 C26.2 -169.4 23.6 -173.4 18.6 -174.2 Z',
    '#6b4d3b',
    0.95,
  ],
  [
    'hair',
    'M20 -176.6 C25 -176.2 28 -173 28.8 -170 L27.4 -169.4 C26.4 -172.2 23.8 -174.8 19.8 -175.2 Z',
    '#a47c5e',
    0.85,
  ],
  ['hair', 'M9 -160 C11 -156 14 -154 20 -154.6 C19 -157.6 15 -160 9.6 -162.6 Z', '#1c1310', 0.7],
  ['hair', 'M8.8 -166 C9.6 -162 11.4 -159 14.4 -156.8 L13.6 -156 C10.6 -158 9 -161.4 8.4 -165.4 Z', '#1f1613', 0.6],
  ['hair', 'M14 -173 C16 -169 17 -165 16.4 -161 L15.2 -161 C15.6 -165 14.6 -169 12.6 -172.4 Z', '#3a2922', 0.6],
  ['hair', 'M21.6 -175.6 C24 -172 25 -168 24.6 -164 L23.4 -164 C23.6 -168 22.6 -171.6 20.4 -175 Z', '#3a2922', 0.5],
  [
    'ear',
    'M25.8 -162.4 C27 -162.6 27.6 -160.8 27 -159.4 C26.6 -158.6 26 -158.6 25.8 -159.2 C26.1 -160.3 26.1 -161.4 25.8 -162.4 Z',
    '#a86f4f',
    0.75,
  ],
];

/** The parts that carry planes, each with a clip path of its own silhouette. */
const PLANE_PARTS: readonly TravellerPart[] = [...new Set(PLANES.map(([part]) => part))];

/** The parts whose planes are softened a little, as paint is; the small ones stay crisp. */
const SOFT_PARTS: readonly TravellerPart[] = ['jacket', 'upperArmL', 'forearmL', 'upperArmR', 'forearmR', 'neck'];

/** The order the upper body is painted in: the far upper arm behind the jacket, the forearms and hands over it. */
const UPPER_ORDER: readonly TravellerPart[] = [
  'upperArmR',
  'jacket',
  'neck',
  'collar',
  'face',
  'hair',
  'ear',
  'upperArmL',
  'forearmR',
  'forearmL',
  'handR',
  'handL',
  'thumb',
];

/** The gripping hand's knuckle creases over the far wrist: [path, opacity]. */
const KNUCKLES: readonly [string, number][] = [
  ['M14.6 -104.8 C15 -102.6 15.6 -100.4 16.6 -98.2', 0.5],
  ['M19 -104.6 C19.4 -102.4 20 -100.4 21 -98.4', 0.45],
];

/** The trousers' painted shadows: the inside of the back leg, under the front knee, the crease falling to the foot. */
const TROUSER_SHADOWS: readonly [string, string, number][] = [
  ['M2.4 -88 C2 -70 0.6 -46 -4.6 -9 L-0.6 -9 C3 -40 4.6 -70 6.6 -88 Z', '#7c5426', 0.45],
  ['M33.4 -52 C37 -50 41.6 -50.6 45.4 -53 C45 -48 44.2 -44 43.4 -41 C39.4 -42.6 35 -44 34 -45.4 Z', '#8a5f2b', 0.35],
  ['M20 -86 C24 -80 28 -74 31 -67 C30 -72 27.4 -79 24.4 -86 Z', '#8a5f2b', 0.3],
];

/** The jacket's shadow on the trousers, just under its hem. */
const HEM_SHADOW = 'M2 -90 C10 -88 22 -88.4 36 -91.4 L35.8 -86 C24 -83.6 12 -83.4 2.4 -85 Z';

/**
 * A little light from the door along what faces it: the far shoulder, the crown, the ear's edge and the far hand:
 * [path, width, opacity].
 */
const RIM_UPPER: readonly [string, number, number][] = [
  ['M23.4 -148.6 C28.2 -147.2 32.6 -142.6 36 -137', 1.4, 0.7],
  ['M19 -176.8 C25 -176.6 28.4 -173 29.2 -168.8', 1.2, 0.6],
  ['M25 -163.4 C27.2 -164.2 28.6 -162 28 -159.6', 0.8, 0.7],
  ['M27.6 -101 C28.4 -96 28.6 -92 27.8 -89.6', 0.9, 0.6],
];

/** Light from the door along the legs: the front leg and foot, and faintly the back leg. */
const RIM_LEGS: readonly [string, number][] = [
  ['M35.6 -91.6 C39.4 -82 44 -70 45.4 -60 C46 -52 44.6 -42 42.6 -33', 0.9],
  ['M33.6 -27 C39 -26.4 44 -24.6 47.6 -22.2', 0.9],
  ['M19.6 -89 C18 -76 15.4 -60 12.6 -46', 0.45],
];

/** Places the traveller's local units on the canvas. */
const AT_TRAVELLER = `translate(${TRAVELLER_AT.x} ${TRAVELLER_AT.y})`;

/** The rim light's stroke, softened and screened onto what it lights. */
const RIM = {
  fill: 'none',
  stroke: '#ffd9a0',
  strokeLinecap: 'round',
  filter: ref('hero-rim-blur'),
  style: { mixBlendMode: 'screen' },
} as const;

/** One part of the traveller: its flat base colour, then its planes of light and shade, clipped to it. */
function Part({ part }: { readonly part: TravellerPart }) {
  const planes = PLANES.filter(([p]) => p === part);
  return (
    <>
      <path d={TRAVELLER[part]} fill={TRAVELLER_PAINT[part]} />
      {planes.length > 0 && (
        <g clipPath={ref(`hero-clip-${part}`)} filter={SOFT_PARTS.includes(part) ? ref('hero-plane-soft') : undefined}>
          {planes.map(([, d, fill, opacity]) => (
            <path key={d} d={d} fill={fill} opacity={opacity} />
          ))}
        </g>
      )}
    </>
  );
}

/**
 * The traveller: soft shadows on the steps, then the figure, fading a little into light at the feet. The legs first,
 * then the upper body leaning by `TRAVELLER_LEAN`: the far upper arm behind the jacket, the forearms crossing behind
 * the back to the clasp over it. Every path and value is the figure the founder chose.
 */
function Traveller() {
  return (
    <Layer part="traveller" box={aroundTraveller(TRAVELLER_BOX)} inShift>
      <g transform={AT_TRAVELLER}>
        <ellipse cx="-12" cy="1.4" rx="24" ry="3.4" fill="#2b3a6b" opacity="0.24" filter={ref('hero-rim-blur')} />
        <ellipse cx="30" cy="-17.8" rx="16" ry="2.6" fill="#2b3a6b" opacity="0.2" filter={ref('hero-rim-blur')} />
        <g mask={ref('hero-ghost')} filter={ref('hero-fig-soft')}>
          <Part part="backLeg" />
          <Part part="frontLeg" />
          {TROUSER_SHADOWS.map(([d, fill, opacity]) => (
            <path key={d} d={d} fill={fill} opacity={opacity} />
          ))}
          <path d={HEM_SHADOW} fill="#6f4a22" opacity="0.4" filter={ref('hero-rim-blur')} />
          <Part part="backFoot" />
          <Part part="frontFoot" />
          <g transform={TRAVELLER_LEAN}>
            {UPPER_ORDER.map((part) => (
              <Part key={part} part={part} />
            ))}
            <g fill="none" stroke="#8d5c3f" strokeWidth="0.7">
              {KNUCKLES.map(([d, opacity]) => (
                <path key={d} d={d} opacity={opacity} />
              ))}
            </g>
            <g {...RIM}>
              {RIM_UPPER.map(([d, width, opacity]) => (
                <path key={d} d={d} strokeWidth={width} opacity={opacity} />
              ))}
            </g>
          </g>
          <g {...RIM} strokeWidth="1.6">
            {RIM_LEGS.map(([d, opacity]) => (
              <path key={d} d={d} opacity={opacity} />
            ))}
          </g>
        </g>
      </g>
    </Layer>
  );
}

/**
 * The scene, layer by layer from the back: the sky, the far clouds, the door's halo, the door, its light, the cloud
 * beside it, the light spilling down the stairs, the stairs, the traveller's aura, the traveller, the mist at their
 * feet, the dust, the near clouds and the grain over everything.
 */
export function HeroScene() {
  const { far, mid, near, motes, stairs } = GEOMETRY;
  return (
    <div className={css.stage}>
      <SharedDefinitions />
      <svg
        className={css.sky}
        viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}
        preserveAspectRatio="none"
        focusable="false"
        aria-hidden
      >
        <rect width={SCENE.width} height={SCENE.height} fill={ref('hero-sky')} />
        <rect width={SCENE.width} height={SCENE.height} fill={ref('hero-haze')} />
        <rect width={SCENE.width} height={SCENE.height} fill={ref('hero-veil')} />
      </svg>
      {far.map((c) => (
        <CloudLayer key={c.id} cloud={c} />
      ))}
      <Layer part="halo" box={HALO_BOX} inShift className={css.glow}>
        <circle cx="1090" cy="560" r="380" fill={ref('hero-door-halo')} />
      </Layer>
      <Layer part="door" box={DOOR_BOX} inShift>
        <g filter={ref('hero-rough')}>
          <path d="M978 300 A140 140 0 0 1 1258 300 L1258 726 L978 726 Z" fill={ref('hero-frame-side')} />
          <path
            fill={ref('hero-frame-front')}
            fillRule="evenodd"
            d={`M950 290 A140 140 0 0 1 1230 290 L1230 720 L950 720 Z ${DOORWAY}`}
          />
          <path d="M922 720 L1262 720 L1282 734 L942 734 Z" fill="#fbebcc" />
          <path d="M942 734 L1282 734 L1282 752 L942 752 Z" fill="#c9a57d" />
        </g>
      </Layer>
      <Layer
        part="door-light"
        box={DOORWAY_BOX}
        inShift
        className={css.glow}
        style={{ '--origin': originIn(DOORWAY_BOX, 1090, 560) }}
      >
        <g filter={ref('hero-rough')}>
          <path d={DOORWAY} fill={ref('hero-door-light')} />
          <path d="M1012 325 A78 78 0 0 1 1034 270 L1034 720 L1012 720 Z" fill="#8a4a1f" opacity="0.28" />
          <g opacity="0.35">
            <rect x="1052" y="300" width="10" height="420" fill="#fff6dc" filter={ref('hero-glow-blur')} />
            <rect x="1112" y="330" width="14" height="390" fill="#fff6dc" filter={ref('hero-glow-blur')} />
          </g>
        </g>
      </Layer>
      {mid.map((c) => (
        <CloudLayer key={c.id} cloud={c} />
      ))}
      <Layer part="spill" box={SPILL_BOX} inShift className={`${css.spill} ${css.screen}`}>
        <path d="M1012 720 L1168 720 L1150 900 L560 900 Z" fill={ref('hero-spill')} />
      </Layer>
      <Layer part="stairs" box={STAIRS_BOX} inShift>
        <g filter={ref('hero-rough')}>
          <path d={stairs.underside} fill={ref('hero-underside')} opacity="0.85" />
          {stairs.steps.map((step) => (
            <path key={step.d} d={step.d} fill={step.fill} />
          ))}
        </g>
      </Layer>
      {/* The prototype gave the aura `opacity="0.34"`, but its breathing animation's opacity overrode it: the approved
          aura breathes between 0.78 and 1, as the door's light does. */}
      <Layer part="aura" box={aroundTraveller(AURA_BOX)} inShift className={`${css.glow} ${css.screen}`}>
        <ellipse
          cx="30"
          cy="-96"
          rx="30"
          ry="90"
          fill="#ffe3ae"
          filter={ref('hero-aura-blur')}
          transform={AT_TRAVELLER}
        />
      </Layer>
      <Traveller />
      <Layer part="mist" box={aroundTraveller(MIST_BOX)} inShift className={css.screen}>
        <g transform={AT_TRAVELLER} fill="#fff1d6" filter={ref('hero-echo-blur')}>
          <ellipse cx="2" cy="-2" rx="13" ry="3.6" opacity="0.35" />
          <ellipse cx="39" cy="-20.6" rx="12" ry="3.4" opacity="0.32" />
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
        <CloudLayer key={c.id} cloud={c} />
      ))}
      <svg
        className={css.grain}
        viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}
        preserveAspectRatio="none"
        focusable="false"
        aria-hidden
      >
        <rect width={SCENE.width} height={SCENE.height} filter={ref('hero-grain')} />
      </svg>
    </div>
  );
}
