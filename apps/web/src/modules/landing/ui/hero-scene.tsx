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
        {(
          [
            [
              'hero-jacket',
              -8,
              36,
              [
                [0, '#3c4c7b'],
                [0.5, '#5a6fa3'],
                [1, '#8193c4'],
              ],
            ],
            [
              'hero-sleeve-near',
              -8,
              9,
              [
                [0, '#33426c'],
                [1, '#4d6197'],
              ],
            ],
            [
              'hero-sleeve-far',
              29,
              37,
              [
                [0, '#6c80b5'],
                [1, '#9aa9d3'],
              ],
            ],
            [
              'hero-trousers-back',
              -6,
              14,
              [
                [0, '#9a6d33'],
                [1, '#bd8d45'],
              ],
            ],
            [
              'hero-trousers-front',
              12,
              42,
              [
                [0, '#b98a45'],
                [0.6, '#d6a756'],
                [1, '#e8bf6c'],
              ],
            ],
          ] as const
        ).map(([id, x1, x2, stops]) => (
          <linearGradient key={id} id={id} x1={x1} y1="0" x2={x2} y2="0" gradientUnits="userSpaceOnUse">
            {stops.map(([offset, color]) => (
              <stop key={offset} offset={offset} stopColor={color} />
            ))}
          </linearGradient>
        ))}
        <linearGradient id="hero-ghost-fade" x1="0" y1="-178" x2="0" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.86" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.5" />
        </linearGradient>
        <mask id="hero-ghost" maskUnits="userSpaceOnUse" x="-40" y="-185" width="110" height="195">
          <rect x="-40" y="-185" width="110" height="195" fill={ref('hero-ghost-fade')} />
        </mask>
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
  neck: '#b98260',
  collar: '#4d6197',
  face: '#d6a07a',
  hair: '#2b211e',
  ear: '#c98f68',
};

/** The trousers' painted shadows: the inside of the back leg, under the front knee, the crease falling to the foot. */
const TROUSER_SHADOWS: readonly [string, string, number][] = [
  ['M2.4 -88 C2 -70 0.6 -46 -4.6 -9 L-0.6 -9 C3 -40 4.6 -70 6.6 -88 Z', '#7c5426', 0.45],
  ['M33.4 -52 C37 -50 41.6 -50.6 45.4 -53 C45 -48 44.2 -44 43.4 -41 C39.4 -42.6 35 -44 34 -45.4 Z', '#8a5f2b', 0.35],
  ['M20 -86 C24 -80 28 -74 31 -67 C30 -72 27.4 -79 24.4 -86 Z', '#8a5f2b', 0.3],
];

/** The jacket's painted shadows: its back-left side under the arm, and its hem. */
const JACKET_SHADOWS: readonly [string, number][] = [
  [
    'M-5.8 -130 C-6.4 -121 -5.6 -110 -5 -100 C-4.6 -94 -4.4 -90 -4.6 -86 L4 -85 C3 -100 2.6 -120 3.6 -138 C1 -138 -3 -135 -5.8 -130 Z',
    0.4,
  ],
  ['M-4.6 -86 C3 -84.4 11 -84 18 -84.4 C24 -84.8 29.6 -85.8 33.6 -87.4 L33.4 -90.4 C26 -88.6 14 -88 -4.4 -89.4 Z', 0.3],
];

/** The jacket's soft lines: its back seam and two folds; the near sleeve's elbow; strands in the hair. */
const SOFT_LINES: readonly [string, string, number, number][] = [
  ['M14.6 -146 C15 -130 15.4 -110 15.8 -85.6', '#26345e', 0.9, 0.35],
  ['M22 -120 C24 -112 25 -104 24.6 -96', '#26345e', 0.8, 0.22],
  ['M8 -128 C9.6 -118 10 -108 9.2 -98', '#26345e', 0.8, 0.2],
  ['M-7 -114 C-4 -111.6 -0.6 -111.4 3.4 -112.6', '#26345e', 0.9, 0.4],
  ['M12.6 -167 C15.6 -163.6 17 -159 16.6 -153.6', '#45362f', 0.9, 0.6],
  ['M19.6 -172.4 C22.6 -168.6 24 -164.6 24 -160', '#4d3d35', 0.8, 0.5],
];

/** Light from the door along the upper body's right side: the head, the face, the shoulder, the far sleeve. */
const RIM_UPPER = [
  'M20 -172.8 C25.4 -172 28 -167 27.4 -160.6',
  'M24.8 -159.6 C26.8 -158 27.4 -155 26.4 -152.6',
  'M26.4 -145 C30 -143.6 32.6 -141 33 -137.4',
  'M31 -138 C34.6 -132 36.4 -122 36.2 -113 C36 -106 34.6 -100 32.6 -95.6',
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
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  filter: ref('hero-rim-blur'),
  style: { mixBlendMode: 'screen' },
} as const;

/**
 * The traveller: soft shadows on the steps, then the figure, fading a little into light at the feet. The far sleeve
 * and hand go behind the legs, the rest of the upper body in front, both leaning by `TRAVELLER_LEAN`. Every path and
 * value is the approved figure's.
 */
function Traveller() {
  const paint = (part: TravellerPart) => <path key={part} d={TRAVELLER[part]} fill={TRAVELLER_PAINT[part]} />;
  return (
    <Layer part="traveller" box={aroundTraveller(TRAVELLER_BOX)} inShift>
      <g transform={AT_TRAVELLER}>
        <ellipse cx="-12" cy="1.4" rx="24" ry="3.4" fill="#2b3a6b" opacity="0.24" filter={ref('hero-rim-blur')} />
        <ellipse cx="30" cy="-17.8" rx="16" ry="2.6" fill="#2b3a6b" opacity="0.2" filter={ref('hero-rim-blur')} />
        <g mask={ref('hero-ghost')} filter={ref('hero-fig-soft')}>
          <g transform={TRAVELLER_LEAN}>{(['farSleeve', 'farHand'] as const).map(paint)}</g>
          {(['backLeg', 'frontLeg'] as const).map(paint)}
          {TROUSER_SHADOWS.map(([d, fill, opacity]) => (
            <path key={d} d={d} fill={fill} opacity={opacity} />
          ))}
          {(['backFoot', 'frontFoot'] as const).map(paint)}
          <g transform={TRAVELLER_LEAN}>
            {paint('jacket')}
            {JACKET_SHADOWS.map(([d, opacity]) => (
              <path key={d} d={d} fill="#2b3a66" opacity={opacity} />
            ))}
            {(['nearSleeve', 'nearHand', 'neck', 'collar', 'face', 'hair', 'ear'] as const).map(paint)}
            <g fill="none" strokeLinecap="round">
              {SOFT_LINES.map(([d, stroke, width, opacity]) => (
                <path key={d} d={d} stroke={stroke} strokeWidth={width} opacity={opacity} />
              ))}
            </g>
            <g {...RIM}>
              {RIM_UPPER.map((d) => (
                <path key={d} d={d} opacity="0.9" />
              ))}
            </g>
          </g>
          <g {...RIM}>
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
