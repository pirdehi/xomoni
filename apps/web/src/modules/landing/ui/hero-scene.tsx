// The home page's hero scene (#571), *the threshold*, as static markup: a server component with no hooks and no client
// code, drawn from the seeded geometry of `domain/hero-scene.ts`, so the browser never builds it. Each part that moves
// is its own element (an <svg> per cloud, the halo, the doorway, the spill and the aura; a <span> per mote), moved by
// `transform` and `opacity` in `home-hero.module.css`, so its paint filters are drawn once and never again. The parts
// that never move (the sky, the door's frame, the stairs, the traveller and the grain) are plain layers between them.
// The whole scene is decoration: the hero hides it from assistive technology.
import type { CSSProperties, ReactNode } from 'react';
import {
  type Box,
  type Cloud,
  MOTE_RISE,
  SCENE,
  THRESHOLD_SHIFT,
  TRAVELLER,
  TRAVELLER_AT,
  TRAVELLER_LEAN,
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
  children,
}: {
  /** What the layer shows, as `data-part`: tests find the scene's parts by it. */
  part: string;
  box: Box;
  className?: string;
  style?: CSSProperties & Vars;
  inShift?: boolean;
  children: ReactNode;
}) {
  const at = inShift ? shifted(box) : box;
  return (
    <svg
      className={[css.layer, className].filter(Boolean).join(' ')}
      viewBox={viewBox(at)}
      style={{ ...percentBox(at), ...style }}
      data-part={part}
      focusable="false"
      aria-hidden
    >
      {inShift ? <g transform={`translate(${THRESHOLD_SHIFT} 0)`}>{children}</g> : children}
    </svg>
  );
}

/** A transform origin inside `box`, in percent, for a point of the canvas: what a breathing layer scales around. */
function originIn(box: Box, x: number, y: number): string {
  return `${round(((x - box.x) / box.width) * 100, 2)}% ${round(((y - box.y) / box.height) * 100, 2)}%`;
}

/** A painted cloud, drifting across and back by its own width's share of its drift. */
function CloudLayer({ cloud }: { cloud: Cloud }) {
  const { spec, puffs, crown, gradient, id } = cloud;
  const { x, y, w, flat } = spec;
  const box = cloudBox(cloud);
  const drift = `${round((spec.amplitude / box.width) * 100, 3)}%`;
  const fill = ref(id);
  return (
    <Layer
      part={`cloud-${cloud.depth}`}
      box={cloud.box}
      inShift={cloud.shifted}
      className={css.drift}
      style={{ opacity: spec.opacity, '--dur': `${spec.duration}s`, '--from': `-${drift}`, '--to': drift }}
    >
      <defs>
        <linearGradient id={id} x1="0" y1={n(gradient.y1)} x2="0" y2={n(gradient.y2)} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fffbf2" />
          <stop offset="0.55" stopColor="#f6ead3" />
          <stop offset="1" stopColor="#dbc39d" />
        </linearGradient>
      </defs>
      <g filter={ref(spec.soft ? 'hero-paint-soft' : 'hero-paint')}>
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
        <filter id="hero-paint" x="-20%" y="-30%" width="140%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="7" result="n" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="26"
            xChannelSelector="R"
            yChannelSelector="G"
            result="d"
          />
          <feGaussianBlur in="d" stdDeviation="0.9" />
        </filter>
        <filter id="hero-paint-soft" x="-20%" y="-30%" width="140%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency="0.009" numOctaves="3" seed="3" result="n" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="34"
            xChannelSelector="R"
            yChannelSelector="G"
            result="d"
          />
          <feGaussianBlur in="d" stdDeviation="5" />
        </filter>
        <filter id="hero-rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="11" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="hero-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.78" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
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
const AURA_BOX: Box = { x: -68, y: -232, width: 168, height: 282 };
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
    36,
    [
      [0, '#3c4c7c', 1],
      [0.5, '#546a9f', 1],
      [1, '#6c80b6', 1],
    ],
  ],
  [
    'hero-sleeve-near',
    -10,
    9,
    [
      [0, '#2f3e6c', 1],
      [1, '#4d6199', 1],
    ],
  ],
  [
    'hero-sleeve-far',
    32,
    39,
    [
      [0, '#6f83b8', 1],
      [0.55, '#b3bfe0', 1],
      [1, '#e4d6b7', 1],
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
  // The door's light across the jacket's far side, from the cloth's own blue into warm light at its edge.
  [
    'hero-lit',
    18,
    36,
    [
      [0, '#8ea0cf', 0],
      [0.45, '#9fb0d8', 0.85],
      [0.8, '#c9c3b4', 1],
      [1, '#e8d6b0', 1],
    ],
  ],
  [
    'hero-sleeve-lit',
    -2,
    9,
    [
      [0, '#7d91c5', 0],
      [1, '#8a9dcd', 0.8],
    ],
  ],
];

/** Each part's flat base colour. */
const TRAVELLER_PAINT: Record<TravellerPart, string> = {
  backLeg: ref('hero-trousers-back'),
  frontLeg: ref('hero-trousers-front'),
  backFoot: '#2f3858',
  frontFoot: '#3a4568',
  farSleeve: ref('hero-sleeve-far'),
  farHand: '#d9a079',
  jacket: ref('hero-jacket'),
  nearSleeve: ref('hero-sleeve-near'),
  nearHand: '#c48b65',
  neck: '#c08a66',
  collar: '#5d72aa',
  face: '#d7a07a',
  hair: '#3b2a22',
  ear: '#d29a72',
};

/**
 * The planes of light and shade laid on a part and kept inside it: [part, path, fill, opacity], in the order painted.
 * The jacket: its near half in shade, its far side lit by the door, the shoulders' top edge, the collar's shadow, one
 * fold under the arm, a shoulder blade, the hem. The near sleeve: lit along the torso, shaded on its outer edge, folded
 * at the elbow, with a cuff. The hand: shade, knuckles, thumb. The neck under the hair and jaw. The collar's lit top
 * edge and underside. The cheekbone and the jaw. The hair: the crown lit with a hot edge, the nape dark, a mid-tone
 * over the ear, clumps cut into the mass. The ear's hollow.
 */
const PLANES: readonly [TravellerPart, string, string, number][] = [
  ['farSleeve', 'M32 -139 C33.4 -130 33.6 -120 33.2 -110 L31.8 -110 C32.2 -120 32 -130 31 -137 Z', '#4d5f98', 0.6],
  ['jacket', 'M-8 -150 L13 -150 C12 -128 12.6 -106 13.4 -82 L-8 -82 Z', '#2f3f6e', 0.3],
  [
    'jacket',
    'M18 -150 L35 -139 C36 -126 36.6 -110 35.6 -98 C35.6 -92 35 -88 34 -86 L22.4 -84.2 C24 -100 23.4 -120 20.4 -140 C19.8 -144.6 19 -148 18 -150 Z',
    ref('hero-lit'),
    1,
  ],
  [
    'jacket',
    'M-4 -141 C2 -146 8 -149 13 -150.5 L23 -150 C28 -148.6 32.6 -144.4 35 -139 L33 -138.4 C30.6 -143 26.6 -146.6 22.6 -148 L13.6 -148.4 C9 -147 3.6 -144.2 -2.4 -139.6 Z',
    '#a6b4dd',
    0.6,
  ],
  ['jacket', 'M6.6 -146.6 C11 -143.4 20 -143 27.4 -146.4 C24 -140.6 11 -140.4 6.6 -146.6 Z', '#2b3a66', 0.55],
  ['jacket', 'M3.4 -126 C8.4 -117 11 -106 10 -92 L6.4 -92 C7.2 -106 5.4 -115 1.4 -123 Z', '#2b3a66', 0.45],
  ['jacket', 'M24 -144 C29 -140 30.6 -132 29 -124 C26.6 -128 24.6 -134 23 -142 Z', '#a9b8e0', 0.35],
  ['jacket', 'M-2 -85 C10 -83.2 26 -83.6 34 -86 L34.4 -89 C26 -86.8 10 -86.4 -2.6 -88 Z', '#2b3a66', 0.45],
  ['jacket', 'M8 -84 L10.4 -84 L9.4 -88.6 Z', '#26345c', 0.5],
  ['jacket', 'M20 -84 L22.4 -84 L21 -88.2 Z', '#26345c', 0.5],
  [
    'nearSleeve',
    'M6.4 -140 C5.2 -136 4.4 -132 4 -128 C3 -124 2.2 -120 1.8 -116 C3.2 -112 5.2 -108 6.5 -104 C7.4 -101.4 8 -98.6 8.4 -96.2 L-2 -96 C-2 -108 -3 -124 -3 -140 Z',
    ref('hero-sleeve-lit'),
    1,
  ],
  ['nearSleeve', 'M-6 -141 C-2 -144.2 3.6 -143.4 6.4 -140 C3.4 -139.6 -1 -140 -5 -138.6 Z', '#8c9ed0', 0.7],
  [
    'nearSleeve',
    'M-10 -116 C-10 -124 -9.4 -132 -7.4 -138 L-5 -137 C-7 -132 -7.6 -124 -7.6 -116 C-7.2 -108 -5.8 -102 -3.6 -95 L-6.2 -95.6 C-8.2 -101 -9.6 -108 -10 -116 Z',
    '#243258',
    0.55,
  ],
  [
    'nearSleeve',
    'M-9.8 -117 C-6.6 -114.8 -2.4 -114.4 1 -115.6 L1.2 -113.8 C-2.4 -112.6 -6.8 -113 -9.6 -115 Z',
    '#243258',
    0.6,
  ],
  [
    'nearSleeve',
    'M-9.4 -114.4 C-6.4 -112.4 -2.6 -112.2 0.8 -113.4 L0.8 -112.6 C-2.6 -111.4 -6.6 -111.6 -9.4 -113.4 Z',
    '#8a9dcd',
    0.5,
  ],
  [
    'nearSleeve',
    'M-9 -111.6 C-6 -109.8 -2.6 -109.6 0.6 -110.6 L0.8 -109.2 C-2.6 -108.2 -6.2 -108.4 -8.8 -110 Z',
    '#243258',
    0.4,
  ],
  ['nearSleeve', 'M-3.6 -95 C0 -94 4.6 -94.2 8.4 -96.2 L8.8 -98.8 C4.6 -97 0 -96.8 -4 -97.8 Z', '#243258', 0.6],
  ['nearSleeve', 'M-4 -97.8 C0 -96.8 4.6 -97 8.8 -98.8 L8.9 -99.6 C4.6 -97.8 0 -97.6 -4.1 -98.6 Z', '#7d91c5', 0.6],
  ['nearHand', 'M-1.6 -95 C-2.6 -91 -1.6 -86.4 1.4 -84 L2.4 -85.4 C0.2 -87.6 -0.4 -91 0.6 -95 Z', '#9c6a4c', 0.7],
  ['nearHand', 'M4.4 -95.4 C6 -92 6.6 -88.6 6.2 -85.6 L7.2 -85.4 C7.6 -88.8 7.2 -92.4 6.4 -95.6 Z', '#e6b08a', 0.8],
  ['nearHand', 'M5.6 -94.8 C7.6 -93.2 8.4 -90.6 7.6 -88.6 C6.8 -89.6 6 -91.6 5.6 -94.8 Z', '#b57c58', 0.8],
  [
    'neck',
    'M11.6 -158.6 C14.6 -157.4 18.6 -157 23 -158.6 C25.6 -159.4 27.6 -159 28.6 -157.8 L28.2 -155.6 C24 -155 18 -154.6 12.2 -155.4 Z',
    '#8f5e44',
    0.75,
  ],
  [
    'neck',
    'M26 -157 L28.6 -157.8 C28 -155 27.4 -152.4 26.8 -150.4 L25 -150.4 C25.6 -152.6 26 -154.8 26 -157 Z',
    '#e3b08a',
    0.8,
  ],
  [
    'collar',
    'M6.6 -146.6 C9.6 -150.6 14 -153.2 19.4 -153.4 C23.4 -153.6 26.2 -151.4 27.4 -148 L26 -148 C24.6 -150.2 22.6 -151.8 19.4 -152 C14.6 -151.8 10.6 -149.6 8 -146.4 Z',
    '#aab8df',
    0.85,
  ],
  [
    'collar',
    'M8 -146.4 C12 -148.6 17 -149.6 22 -149.2 C24.6 -149 26.2 -148.4 27.4 -148 C24.6 -149.6 20.6 -150.8 16 -150.6 C12.4 -150.4 9 -148.8 6.6 -146.6 Z',
    '#3a4a7c',
    0.6,
  ],
  [
    'face',
    'M28 -166 C30.4 -165.6 32 -162.4 31.6 -158.4 L30.2 -158.4 C30.4 -161.6 29.2 -164 27.4 -164.8 Z',
    '#f0c29a',
    0.9,
  ],
  [
    'face',
    'M31.6 -158.4 C31.4 -155.6 30.2 -153 28.2 -151.8 C27.4 -151.4 26.6 -151.6 26 -152 L26 -154.6 C27.6 -154.2 29.4 -155.2 30.2 -158 Z',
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
  ['hair', 'M10.2 -157 C13.6 -154.8 16 -153.6 20 -154.6 C19 -157.6 15 -160 9.6 -161.4 Z', '#1c1310', 0.75],
  [
    'hair',
    'M24 -166 C26 -164 27 -162 26 -161 C24 -158.6 21 -156 18 -155 L17 -157 C20 -158.6 22.6 -161.4 24 -166 Z',
    '#3f2d25',
    0.8,
  ],
  ['hair', 'M14 -173 C16 -169 17 -165 16.4 -161 L15.2 -161 C15.6 -165 14.6 -169 12.6 -172.4 Z', '#3a2922', 0.7],
  ['hair', 'M21.6 -175.6 C24 -172 25 -168 24.6 -164 L23.4 -164 C23.6 -168 22.6 -171.6 20.4 -175 Z', '#3a2922', 0.6],
  ['hair', 'M10.4 -166 C11.6 -163 13 -160 15 -157.6 L14 -157 C12 -159.2 10.6 -162.4 9.6 -165.6 Z', '#1f1613', 0.6],
  [
    'ear',
    'M26.2 -162.4 C27.4 -162.6 28 -160.8 27.4 -159.4 C27 -158.6 26.4 -158.6 26.2 -159.2 C26.5 -160.3 26.5 -161.4 26.2 -162.4 Z',
    '#a86f4f',
    0.75,
  ],
];

/** The parts that carry planes, each with a clip path of its own silhouette. */
const PLANE_PARTS: readonly TravellerPart[] = [...new Set(PLANES.map(([part]) => part))];

/** The parts whose planes are softened a little, as paint is; the small ones stay crisp. */
const SOFT_PARTS: readonly TravellerPart[] = ['jacket', 'nearSleeve', 'farSleeve', 'hair', 'neck'];

/** The trousers' painted shadows: the inside of the back leg, under the front knee, the crease falling to the foot. */
const TROUSER_SHADOWS: readonly [string, string, number][] = [
  ['M2.4 -88 C2 -70 0.6 -46 -4.6 -9 L-0.6 -9 C3 -40 4.6 -70 6.6 -88 Z', '#7c5426', 0.45],
  ['M33.4 -52 C37 -50 41.6 -50.6 45.4 -53 C45 -48 44.2 -44 43.4 -41 C39.4 -42.6 35 -44 34 -45.4 Z', '#8a5f2b', 0.35],
  ['M20 -86 C24 -80 28 -74 31 -67 C30 -72 27.4 -79 24.4 -86 Z', '#8a5f2b', 0.3],
];

/** The jacket's shadow on the trousers, just under its hem. */
const HEM_SHADOW = 'M2 -90 C10 -88 22 -88.4 36 -91.4 L35.8 -86 C24 -83.6 12 -83.4 2.4 -85 Z';

/** A little light from the door along the far shoulder, the crown and the ear's edge: [path, width, opacity]. */
const RIM_UPPER: readonly [string, number, number][] = [
  ['M23 -150 C28 -148.6 32.6 -144.4 35 -139', 1.4, 0.7],
  ['M19 -176.8 C25 -176.6 28.4 -173 29.2 -168.8', 1.2, 0.6],
  ['M25.4 -163.4 C27.6 -164.2 29 -162 28.4 -159.6', 0.8, 0.7],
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
 * The traveller: soft shadows on the steps, then the figure, fading a little into light at the feet. The far sleeve
 * and hand go behind the legs, the rest of the upper body in front, both leaning by `TRAVELLER_LEAN`. Every path and
 * value is the approved figure's.
 */
function Traveller() {
  return (
    <Layer part="traveller" box={aroundTraveller(TRAVELLER_BOX)} inShift>
      <g transform={AT_TRAVELLER}>
        <ellipse cx="-12" cy="1.4" rx="24" ry="3.4" fill="#2b3a6b" opacity="0.24" filter={ref('hero-rim-blur')} />
        <ellipse cx="30" cy="-17.8" rx="16" ry="2.6" fill="#2b3a6b" opacity="0.2" filter={ref('hero-rim-blur')} />
        <g mask={ref('hero-ghost')} filter={ref('hero-fig-soft')}>
          <g transform={TRAVELLER_LEAN}>
            <Part part="farSleeve" />
            <Part part="farHand" />
          </g>
          <Part part="backLeg" />
          <Part part="frontLeg" />
          {TROUSER_SHADOWS.map(([d, fill, opacity]) => (
            <path key={d} d={d} fill={fill} opacity={opacity} />
          ))}
          <path d={HEM_SHADOW} fill="#6f4a22" opacity="0.4" filter={ref('hero-rim-blur')} />
          <Part part="backFoot" />
          <Part part="frontFoot" />
          <g transform={TRAVELLER_LEAN}>
            {(['jacket', 'nearSleeve', 'nearHand', 'neck', 'collar', 'face', 'hair', 'ear'] as const).map((part) => (
              <Part key={part} part={part} />
            ))}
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
          cx="16"
          cy="-92"
          rx="40"
          ry="96"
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
