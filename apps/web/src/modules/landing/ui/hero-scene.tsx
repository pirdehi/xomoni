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
        <mask id="hero-ghost" maskUnits="userSpaceOnUse" x="-50" y="-205" width="120" height="215">
          <rect x="-50" y="-205" width="120" height="215" fill={ref('hero-ghost-fade')} />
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
const TRAVELLER_BOX: Box = { x: -44, y: -208, width: 108, height: 220 };
const AURA_BOX: Box = { x: -72, y: -246, width: 176, height: 300 };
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
      [0, '#3c4c7c', 1],
      [0.5, '#546a9f', 1],
      [1, '#6c80b6', 1],
    ],
  ],
  [
    'hero-sleeve-near',
    -28,
    -2,
    [
      [0, '#2f3e6c', 1],
      [1, '#4d6199', 1],
    ],
  ],
  [
    'hero-sleeve-far',
    30,
    46,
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
    19,
    38,
    [
      [0, '#8ea0cf', 0],
      [0.45, '#9fb0d8', 0.85],
      [0.8, '#c9c3b4', 1],
      [1, '#e8d6b0', 1],
    ],
  ],
];

/** Each part's flat base colour. */
const TRAVELLER_PAINT: Record<TravellerPart, string> = {
  backLeg: ref('hero-trousers-back'),
  frontLeg: ref('hero-trousers-front'),
  backFoot: '#2f3858',
  frontFoot: '#3a4568',
  upperArmR: ref('hero-sleeve-far'),
  forearmR: ref('hero-sleeve-far'),
  handR: '#d9a079',
  jacket: ref('hero-jacket'),
  upperArmL: ref('hero-sleeve-near'),
  forearmL: ref('hero-sleeve-near'),
  handL: '#c48b65',
  fingers: '#c48b65',
  neck: '#c08a66',
  collar: '#5d72aa',
  face: '#d7a07a',
  hair: '#3b2a22',
  ear: '#d29a72',
};

/** Where the door's light comes from, as a unit vector in the traveller's units: up and to the right. */
const LIGHT: Point = { x: 0.62, y: -0.78 };

/** A plane of light or shade on a part, kept inside it: [part, path, fill, opacity]. */
type Plane = readonly [TravellerPart, string, string, number];

/**
 * The two planes a limb gets from the door's light: a shade plane shifted away from the light, then a thinner lit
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
 * The planes of light and shade laid on each part, in the order painted. The far arm's shade and light. The jacket:
 * its near half in shade, its far side lit by the door, the shoulders' top edge, the collar's shadow, the tension folds
 * from the raised arm's armpit towards the far hip, a shoulder blade, the hem and its gathering. The near arm's shade
 * and light, the sleeve gathered at the elbow, the cuff slipped down the raised forearm. The hands: the back of the
 * raised hand lit on its door side and shaded on its outer edge, the far hand at the hip. The neck, stretched as the
 * head tilts up, shaded under the hair and lit on its far side. The collar's lit top edge and underside. The cheekbone
 * and the jaw. The hair: the crown lit with a hot edge towards the door, the nape dark, a mid-tone over the ear, clumps
 * cut into the mass. The ear's hollow.
 */
const PLANES: readonly Plane[] = [
  ...limbPlanes('upperArmR', rig.shoulderR, 7, rig.elbowR, 6, '#aab6dc', '#3a4a7c'),
  ...limbPlanes('forearmR', rig.elbowR, 6, rig.wristR, 4.6, '#b6c0e0', '#3a4a7c'),
  ['jacket', 'M-8 -152 L14 -152 C13 -128 13.6 -106 14.4 -82 L-8 -82 Z', '#2f3f6e', 0.3],
  [
    'jacket',
    'M19 -151 L37 -139 C38 -126 38 -112 36.6 -100 C36.4 -94 35.8 -89 35 -86 L23.4 -84.2 C25 -100 24.4 -120 21.4 -140 C20.8 -144.6 20 -148 19 -151 Z',
    ref('hero-lit'),
    1,
  ],
  [
    'jacket',
    'M-3 -143 C3 -148 8 -150.4 12 -151 L24 -150 C29 -148.6 34 -144 37 -139 L35 -138.4 C32.6 -143 28 -147 23.6 -148 L12.6 -149 C8.6 -148 3.6 -146 -1.4 -141.6 Z',
    '#a6b4dd',
    0.6,
  ],
  ['jacket', 'M6.4 -146.4 C11 -143.2 20 -142.8 28 -146.4 C24.4 -140.4 11 -140.2 6.4 -146.4 Z', '#2b3a66', 0.55],
  ['jacket', 'M-5 -134 C6 -124 18 -110 31 -94 L29.2 -93 C16.6 -108 5 -121 -5.8 -131.6 Z', '#2b3a66', 0.5],
  ['jacket', 'M-5.6 -126 C4 -117 14 -106 24 -94 L22.6 -93.4 C12.8 -104.6 3.2 -115 -6 -124 Z', '#2b3a66', 0.32],
  [
    'jacket',
    'M-2.6 -134.6 C4.4 -126 12 -116 20 -103 L18.4 -102.6 C10.6 -114.6 3 -124.4 -3.6 -132.6 Z',
    '#8a9dcd',
    0.35,
  ],
  ['jacket', 'M24 -144 C29 -140 30.6 -132 29 -124 C26.6 -128 24.6 -134 23 -142 Z', '#a9b8e0', 0.35],
  ['jacket', 'M-1 -86.4 C12 -84 27 -84 35 -86 L35.4 -89 C27 -86.8 12 -86.8 -1.6 -89.2 Z', '#2b3a66', 0.45],
  ['jacket', 'M9 -84.4 L11.4 -84.2 L10.4 -89 Z', '#26345c', 0.5],
  ['jacket', 'M21 -84 L23.4 -84 L22 -88.4 Z', '#26345c', 0.5],
  ...limbPlanes('upperArmL', rig.shoulderL, 8.2, rig.elbowL, 7.2, '#8498cb', '#243258'),
  ...limbPlanes('forearmL', rig.elbowL, 7, rig.wristL, 5.2, '#8a9dcd', '#243258'),
  [
    'upperArmL',
    'M-24.6 -149 C-21 -152.6 -16.6 -154.6 -12 -154.4 L-12.2 -156.2 C-17 -156.4 -21.8 -154.4 -25.6 -150.6 Z',
    '#243258',
    0.6,
  ],
  [
    'upperArmL',
    'M-23.6 -152.6 C-20.4 -155.4 -16.6 -157 -12.4 -157 L-12.4 -158.2 C-16.8 -158.2 -20.8 -156.6 -24.2 -153.8 Z',
    '#8a9dcd',
    0.45,
  ],
  [
    'forearmL',
    'M-19.6 -170 C-16.6 -168.4 -13 -168.6 -9.4 -170.6 L-9 -173.2 C-12.8 -171.2 -16.8 -171 -20 -172.6 Z',
    '#243258',
    0.6,
  ],
  [
    'forearmL',
    'M-20 -172.6 C-16.8 -171 -12.8 -171.2 -9 -173.2 L-8.9 -174.1 C-12.8 -172.1 -16.9 -171.9 -20.1 -173.5 Z',
    '#7d91c5',
    0.6,
  ],
  [
    'handL',
    'M-16.8 -175 C-17.8 -179.6 -16.8 -185.4 -13.6 -187.8 L-12.4 -186 C-14.8 -184 -15.4 -179.8 -14.6 -175.4 Z',
    '#9c6a4c',
    0.65,
  ],
  [
    'handL',
    'M-11.2 -187.4 C-9.8 -186.6 -9 -184.2 -9 -181.4 C-9 -179 -9.4 -177 -9.8 -175.6 L-11.6 -175.8 C-11.2 -177.6 -11 -180 -11 -182 C-11 -184.4 -11.4 -186 -12.2 -187 Z',
    '#e6b08a',
    0.8,
  ],
  ['handR', 'M34.4 -98 C32.6 -94 33 -89.2 35.6 -87.2 L36.4 -88.6 C34.6 -90.4 34.4 -94 35.8 -97.6 Z', '#9c6a4c', 0.6],
  [
    'neck',
    'M12.4 -158 C15 -156.6 19 -156.2 23.6 -157.6 C26 -158.4 27.8 -158 28.6 -157 L28.2 -155 C24 -154.2 18 -153.8 12.8 -154.8 Z',
    '#8f5e44',
    0.75,
  ],
  [
    'neck',
    'M26.2 -156.6 L28.6 -157 C28.2 -154.8 27.6 -152.6 27 -150.6 L25.2 -150.6 C25.8 -152.8 26.2 -154.8 26.2 -156.6 Z',
    '#e3b08a',
    0.8,
  ],
  [
    'collar',
    'M6.4 -146.4 C9.4 -150.6 14 -153.4 19.4 -153.6 C23.6 -153.8 26.6 -151.4 28 -148 L26.6 -148 C25.2 -150.4 23 -152 19.4 -152.2 C14.6 -152 10.6 -149.8 7.8 -146.2 Z',
    '#aab8df',
    0.85,
  ],
  [
    'collar',
    'M7.8 -146.2 C12 -148.6 17 -149.6 22 -149.2 C24.8 -149 26.6 -148.4 28 -148 C25 -149.6 21 -150.8 16.2 -150.6 C12.4 -150.4 9 -148.8 6.4 -146.4 Z',
    '#3a4a7c',
    0.6,
  ],
  [
    'face',
    'M27.6 -167 C30.4 -166.6 32.6 -163.4 32.4 -159.4 L30.8 -159.4 C30.8 -162.6 29.4 -165 27.2 -165.8 Z',
    '#f0c29a',
    0.9,
  ],
  [
    'face',
    'M32.4 -159.4 C32.2 -156.6 31 -154.2 29 -153 C27.8 -152.4 26.8 -152.6 26.2 -153 L26.2 -155.6 C27.8 -155.2 29.8 -156 30.8 -159 Z',
    '#a86f4f',
    0.7,
  ],
  [
    'hair',
    'M17 -178.2 C23.4 -178.6 27.6 -176 29.2 -171.6 C30 -169.4 29.6 -166.6 28.4 -164.6 L25.2 -166 C26.4 -170.2 24 -174.6 18.8 -175.6 Z',
    '#6b4d3b',
    0.95,
  ],
  [
    'hair',
    'M20.4 -178.4 C25.4 -178 28.4 -175 29.2 -171.4 L27.8 -170.8 C26.8 -173.8 24.2 -176.4 20.2 -177 Z',
    '#a47c5e',
    0.85,
  ],
  ['hair', 'M10.6 -158.4 C14 -156 16.6 -155 20.6 -156.2 C19.6 -159.2 15.4 -161.4 9.8 -162.6 Z', '#1c1310', 0.75],
  [
    'hair',
    'M24.2 -167.4 C26.2 -165.4 27.2 -163.2 26 -161.6 C24 -158.6 21 -156.4 18.4 -155.6 L17.4 -157.6 C20.4 -159.2 23 -162.6 24.2 -167.4 Z',
    '#3f2d25',
    0.8,
  ],
  [
    'hair',
    'M14.2 -174.8 C16.2 -170.6 17.2 -166.6 16.6 -162.6 L15.4 -162.6 C15.8 -166.6 14.8 -170.6 12.8 -174.2 Z',
    '#3a2922',
    0.7,
  ],
  [
    'hair',
    'M22 -177.4 C24.4 -173.6 25.4 -169.6 25 -165.6 L23.8 -165.6 C24 -169.6 23 -173.2 20.8 -176.8 Z',
    '#3a2922',
    0.6,
  ],
  [
    'hair',
    'M10.4 -167.4 C11.6 -164.4 13 -161.4 15.2 -159 L14.2 -158.4 C12 -160.6 10.6 -163.8 9.6 -167 Z',
    '#1f1613',
    0.6,
  ],
  [
    'ear',
    'M26.4 -163.8 C27.6 -164 28.2 -162.2 27.6 -160.8 C27.2 -160 26.6 -160 26.4 -160.6 C26.7 -161.7 26.7 -162.8 26.4 -163.8 Z',
    '#a86f4f',
    0.75,
  ],
];

/** The parts that carry planes, each with a clip path of its own silhouette. */
const PLANE_PARTS: readonly TravellerPart[] = [...new Set(PLANES.map(([part]) => part))];

/** The parts whose planes are softened a little, as paint is; the small ones stay crisp. */
const SOFT_PARTS: readonly TravellerPart[] = [
  'jacket',
  'upperArmL',
  'forearmL',
  'upperArmR',
  'forearmR',
  'hair',
  'neck',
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
 * A little light from the door along what faces it: the far shoulder, the crown, the ear's edge, the raised forearm
 * and the hand: [path, width, opacity].
 */
const RIM_UPPER: readonly [string, number, number][] = [
  ['M24 -150 C29 -148.6 34 -144 37 -139', 1.4, 0.7],
  ['M19.4 -178.6 C25.4 -178.2 28.8 -175 29.6 -170.4', 1.2, 0.6],
  ['M25.6 -164.8 C27.8 -165.6 29.2 -163.2 28.6 -160.8', 0.8, 0.7],
  ['M-11.6 -156 C-9 -162 -7.6 -168.4 -7.8 -174.6', 1.2, 0.6],
  ['M-9.4 -176.2 C-8.2 -180 -8.4 -184.6 -9.6 -187.6', 1, 0.6],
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
 * The traveller: soft shadows on the steps, then the figure, fading a little into light at the feet. The far arm goes
 * behind the legs, the upper body in front of them, both leaning by `TRAVELLER_LEAN`. Every path and value is the
 * approved figure's.
 */
function Traveller() {
  return (
    <Layer part="traveller" box={aroundTraveller(TRAVELLER_BOX)} inShift>
      <g transform={AT_TRAVELLER}>
        <ellipse cx="-12" cy="1.4" rx="24" ry="3.4" fill="#2b3a6b" opacity="0.24" filter={ref('hero-rim-blur')} />
        <ellipse cx="30" cy="-17.8" rx="16" ry="2.6" fill="#2b3a6b" opacity="0.2" filter={ref('hero-rim-blur')} />
        <g mask={ref('hero-ghost')} filter={ref('hero-fig-soft')}>
          <g transform={TRAVELLER_LEAN}>
            {(['upperArmR', 'forearmR', 'handR'] as const).map((part) => (
              <Part key={part} part={part} />
            ))}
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
            {(
              ['jacket', 'neck', 'collar', 'face', 'hair', 'ear', 'upperArmL', 'forearmL', 'handL', 'fingers'] as const
            ).map((part) => (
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
          cx="14"
          cy="-96"
          rx="44"
          ry="100"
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
