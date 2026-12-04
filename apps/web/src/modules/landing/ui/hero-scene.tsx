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
  TRAVELLER_SILHOUETTE,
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
        <linearGradient id="hero-coat" x1="0" y1="-156" x2="0" y2="-30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6c81ba" />
          <stop offset="0.5" stopColor="#3f5492" />
          <stop offset="1" stopColor="#27366a" />
        </linearGradient>
        <linearGradient id="hero-coat-warm" x1="-24" y1="0" x2="30" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0.3" stopColor="#ffcf8a" stopOpacity="0" />
          <stop offset="1" stopColor="#ffd9a0" stopOpacity="0.8" />
        </linearGradient>
        <linearGradient id="hero-scarf" x1="9" y1="0" x2="-39" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e3ae63" />
          <stop offset="0.55" stopColor="#e9bb78" stopOpacity="0.75" />
          <stop offset="1" stopColor="#f4d6a4" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hero-ghost-fade" x1="0" y1="-158" x2="0" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.6" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.18" />
        </linearGradient>
        <mask id="hero-ghost" maskUnits="userSpaceOnUse" x="-70" y="-175" width="160" height="200">
          <rect x="-70" y="-175" width="160" height="200" fill={ref('hero-ghost-fade')} />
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
const TRAVELLER_BOX: Box = { x: -72, y: -172, width: 124, height: 196 };
const AURA_BOX: Box = { x: -74, y: -218, width: 160, height: 264 };
const MIST_BOX: Box = { x: -24, y: -40, width: 82, height: 54 };

/** A box of the traveller's, on the canvas (still in the door's group). */
function aroundTraveller(box: Box): Box {
  return { ...box, x: box.x + TRAVELLER_AT.x, y: box.y + TRAVELLER_AT.y };
}

const TRAVELLER_PAINT: Record<TravellerPart, string> = {
  backLeg: '#1f2b52',
  backFoot: '#15131d',
  frontLeg: '#28365f',
  frontFoot: '#15131d',
  armR: '#5a70ad',
  handR: '#c48b65',
  coat: ref('hero-coat'),
  armL: '#33477f',
  scarfTail: ref('hero-scarf'),
  neck: '#bf8660',
  scarf: '#d9a25a',
  hair: '#2e2320',
  ear: '#d29a72',
};

/** The coat's own lines: back seam and vent, belt, the folds of the stride, a shoulder-blade crease. */
const COAT_LINES: readonly [string, number, number][] = [
  ['M6.6 -122 C6.2 -104 5.6 -88 5.2 -79', 1.1, 0.32],
  ['M4.6 -76 C4 -62 3.2 -50 2.4 -37', 1.2, 0.42],
  ['M-15.6 -79 C-4 -76 10 -76 22.8 -79.4', 2.6, 0.45],
  ['M-10 -74 C-13 -62 -17.6 -50 -24 -40.6', 1, 0.3],
  ['M14 -74 C16 -64 19 -55 22.6 -46.6', 1, 0.26],
  ['M-3 -72 C-4 -60 -5 -48 -6 -37.4', 0.9, 0.2],
  ['M-6 -112 C-2 -106 0 -98 -1 -90', 0.9, 0.2],
];

/** Light from the door along the traveller's right side. */
const RIM_LIGHT = [
  'M14 -157.6 C19.6 -156.8 22.8 -151 22 -143.4',
  'M19.6 -121 C22.6 -118 24.2 -113.6 23.6 -106 C23 -98 22 -86 22.6 -76',
  'M22.6 -76 C23.8 -66 25.4 -56 26.4 -47.6',
  'M21 -119.6 C26.6 -113 29.6 -101 30.2 -90 C30.6 -83 30 -76.6 28.6 -71',
  'M27.6 -40 C29.2 -34 30.2 -28 30.4 -22.6',
  'M5.4 -127.8 C9 -131 14.2 -131 17.4 -128.2',
];

/** Places the traveller's local units on the canvas. */
const AT_TRAVELLER = `translate(${TRAVELLER_AT.x} ${TRAVELLER_AT.y})`;

/**
 * The traveller: soft shadows on the steps, a faint after-image of the steps just taken, and the figure itself,
 * fading into light towards the feet, lit along the right by the door. The paths and every value of their treatment
 * are the approved figure's.
 */
function Traveller() {
  return (
    <Layer part="traveller" box={aroundTraveller(TRAVELLER_BOX)} inShift>
      <g transform={AT_TRAVELLER}>
        <ellipse cx="-14" cy="1.6" rx="26" ry="3.6" fill="#2b3a6b" opacity="0.2" filter={ref('hero-rim-blur')} />
        <ellipse cx="22" cy="-17.6" rx="15" ry="2.6" fill="#2b3a6b" opacity="0.16" filter={ref('hero-rim-blur')} />
        {(
          [
            [-20, 11, 0.07],
            [-10, 5.6, 0.15],
          ] as const
        ).map(([dx, dy, o]) => (
          <g key={dx} transform={`translate(${dx} ${dy})`} opacity={o} fill="#e9efff" filter={ref('hero-echo-blur')}>
            {TRAVELLER_SILHOUETTE.map((part) => (
              <path key={part} d={TRAVELLER[part]} />
            ))}
          </g>
        ))}
        <g mask={ref('hero-ghost')} filter={ref('hero-fig-soft')} opacity="0.94">
          {(['backLeg', 'backFoot', 'frontLeg', 'frontFoot', 'armR', 'handR', 'coat'] as const).map((part) => (
            <path key={part} d={TRAVELLER[part]} fill={TRAVELLER_PAINT[part]} />
          ))}
          <path d={TRAVELLER.coat} fill={ref('hero-coat-warm')} style={{ mixBlendMode: 'screen' }} />
          <g fill="none" stroke="#1c2752" strokeLinecap="round">
            {COAT_LINES.map(([d, width, opacity]) => (
              <path key={d} d={d} strokeWidth={width} opacity={opacity} />
            ))}
          </g>
          {(['armL', 'scarfTail', 'neck', 'scarf', 'hair', 'ear'] as const).map((part) => (
            <path key={part} d={TRAVELLER[part]} fill={TRAVELLER_PAINT[part]} />
          ))}
          <g fill="none" strokeLinecap="round">
            <path d="M6 -153 C9 -148.6 10 -142 9.4 -134.4" stroke="#4b3b33" strokeWidth="0.9" opacity="0.55" />
            <path d="M13.6 -157 C16.4 -152 17.4 -145.6 16.6 -138.4" stroke="#5b463b" strokeWidth="0.9" opacity="0.5" />
            <path d="M3.4 -147 C4.4 -142 5.6 -137.6 7.6 -133.6" stroke="#3f312b" strokeWidth="0.8" opacity="0.5" />
          </g>
          <g
            fill="none"
            stroke="#ffdca2"
            strokeWidth="1.8"
            strokeLinecap="round"
            filter={ref('hero-rim-blur')}
            style={{ mixBlendMode: 'screen' }}
          >
            {RIM_LIGHT.map((d) => (
              <path key={d} d={d} opacity="0.95" />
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
          cx="6"
          cy="-86"
          rx="38"
          ry="90"
          fill="#ffe3ae"
          filter={ref('hero-aura-blur')}
          transform={AT_TRAVELLER}
        />
      </Layer>
      <Traveller />
      <Layer part="mist" box={aroundTraveller(MIST_BOX)} inShift className={css.screen}>
        <g transform={AT_TRAVELLER} fill="#fff1d6" filter={ref('hero-echo-blur')}>
          <ellipse cx="2" cy="-3" rx="15" ry="4.6" opacity="0.5" />
          <ellipse cx="31" cy="-20.6" rx="13" ry="4" opacity="0.45" />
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
