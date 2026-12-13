// The pieces the tests' pictures are painted from (#690): the paper grain, a gouache cloud, the traveller seen from
// behind (the home page's, in his camel coat and red scarf), and the glyphs of the twelve archetypes and the five
// traits, Xomoni's own on a 24 grid. Drawn in SVG user units; each picture places them.
import type { ReactNode } from 'react';
import styles from './test-card.module.css';

/** A circle as path data, for glyphs made of several shapes in one path. */
function circle(cx: number, cy: number, r: number): string {
  return `M${String(cx - r)} ${String(cy)}a${String(r)} ${String(r)} 0 1 0 ${String(2 * r)} 0a${String(r)} ${String(r)} 0 1 0 ${String(-2 * r)} 0z`;
}

/** The twelve archetypes' glyphs, in the order of the dial, starting at the top and going clockwise. */
export const ARCHETYPE_GLYPHS: readonly string[] = [
  `${circle(12, 13, 7)}M12 2c3 0 4 2 4 3-2 0-4-1-4-3z`, // innocent: a seed
  'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z', // explorer: a compass star
  `M2 12c3-5 7-7 10-7s7 2 10 7c-3 5-7 7-10 7S5 17 2 12z${circle(12, 12, 3)}`, // sage: an eye
  'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z', // hero: a shield
  'M13 2L4 14h6l-1 8 9-12h-6z', // outlaw: a bolt
  'M15 3a9 9 0 1 0 6 15A8 8 0 0 1 15 3z', // magician: a crescent
  'M12 3l9 8h-3v9H6v-9H3z', // everyperson: a house
  'M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z', // lover: a heart
  `${circle(5.5, 15, 2.8)}${circle(12, 7, 2.8)}${circle(18.5, 15, 2.8)}`, // jester: three balls
  `M3 11h18a9 9 0 0 1-18 0z${circle(12, 6, 2.6)}`, // caregiver: a bowl
  'M12 2l6 9-6 11-6-11z', // creator: a nib
  'M3 18L2 7l5.5 4L12 4l4.5 7L22 7l-1 11z', // ruler: a crown
];

/** The five traits' glyphs: openness, conscientiousness, extraversion, agreeableness, emotional stability. */
export const TRAIT_GLYPHS: readonly string[] = [
  'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z',
  'M9 16.2L4.8 12l-2 2L9 20.2 21.2 8l-2-2z',
  `${circle(12, 12, 4.5)}${circle(12, 3.2, 1.9)}${circle(12, 20.8, 1.9)}${circle(3.2, 12, 1.9)}${circle(20.8, 12, 1.9)}`,
  `${circle(8.5, 12, 6)}${circle(15.5, 12, 6)}`,
  'M2 11c3-4 6-4 9 0s6 4 9 0l2-2v5l-2 2c-3 4-6 4-9 0s-6-4-9 0z',
];

/** A glyph from a 24 grid, centred on (`cx`, `cy`) at `size` units, filled with `fill`. */
export function Glyph({
  d,
  cx,
  cy,
  size,
  fill,
  opacity,
}: {
  d: string;
  cx: number;
  cy: number;
  size: number;
  fill: string;
  opacity?: number;
}) {
  const s = size / 24;
  return (
    <path
      d={d}
      fill={fill}
      fillRule="evenodd"
      opacity={opacity}
      transform={`translate(${(cx - 12 * s).toFixed(1)} ${(cy - 12 * s).toFixed(1)}) scale(${s.toFixed(3)})`}
    />
  );
}

/**
 * Sky material's paper grain as an SVG filter, `id` for `filter="url(#id)"`: fractal noise kept to what the filtered
 * shapes cover and laid over them, so a picture's edges stay clean.
 */
export function Grain({ id }: { id: string }) {
  return (
    <filter id={id} x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} result="noise" />
      <feColorMatrix in="noise" values="0 0 0 0 .35  0 0 0 0 .28  0 0 0 0 .2  0 0 0 .22 0" result="grain" />
      <feComposite in="grain" in2="SourceGraphic" operator="in" result="kept" />
      <feMerge>
        <feMergeNode in="SourceGraphic" />
        <feMergeNode in="kept" />
      </feMerge>
    </filter>
  );
}

/** A gouache cloud resting on (`x`, `y`), `w` wide: a lumpy cream top, lighter highlights and a shaded flat base. */
export function Cloud({ x, y, w, opacity = 1 }: { x: number; y: number; w: number; opacity?: number }) {
  const r = w / 5.2;
  const bumps: readonly (readonly [number, number, number])[] = [
    [x + r, y - r * 0.55, r * 0.95],
    [x + r * 2.1, y - r * 1.05, r * 1.25],
    [x + r * 3.35, y - r * 0.8, r * 1.1],
    [x + r * 4.3, y - r * 0.45, r * 0.85],
  ];
  return (
    <g opacity={opacity}>
      <rect x={x + r * 0.2} y={y - r * 0.7} width={w - r * 0.4} height={r * 0.7} fill="#F1E2C4" />
      {bumps.map(([cx, cy, rr]) => (
        <circle key={`b${String(cx)}`} cx={cx} cy={cy} r={rr} fill="#F1E2C4" />
      ))}
      {bumps.slice(0, 3).map(([cx, cy, rr]) => (
        <circle
          key={`h${String(cx)}`}
          cx={cx - rr * 0.25}
          cy={cy - rr * 0.3}
          r={rr * 0.45}
          fill="#FAF1DE"
          opacity={0.7}
        />
      ))}
      <rect
        x={x + r * 0.2}
        y={y - r * 0.28}
        width={w - r * 0.4}
        height={r * 0.32}
        rx={r * 0.16}
        fill="#D9BF95"
        opacity={0.75}
      />
    </g>
  );
}

const SKIN = '#D9A27E';

/**
 * The traveller, seen from behind, feet at (`x`, `y`) and `100 × scale` units tall. Standing, his hands are behind
 * his back; wondering, one hand scratches his head while it tilts. His scarf moves in the wind unless `still`.
 */
export function Traveller({
  x,
  y,
  scale,
  pose = 'stand',
  still = false,
}: {
  x: number;
  y: number;
  scale: number;
  pose?: 'stand' | 'wonder';
  still?: boolean;
}) {
  const wonder = pose === 'wonder';
  const moving = (className: string | undefined) => (still ? undefined : className);
  let arms: ReactNode;
  if (wonder) {
    arms = (
      <>
        <path d="M-18 -72Q-26 -56 -22 -40" stroke="#9A6A40" strokeWidth={7} fill="none" strokeLinecap="round" />
        <circle cx={-22} cy={-38} r={3.6} fill={SKIN} />
      </>
    );
  } else {
    arms = (
      <>
        <path d="M-18 -72Q-25 -58 -14 -47" stroke="#9A6A40" strokeWidth={7} fill="none" strokeLinecap="round" />
        <path d="M18 -72Q25 -58 14 -47" stroke="#9A6A40" strokeWidth={7} fill="none" strokeLinecap="round" />
        <circle cx={-4} cy={-45} r={3.6} fill={SKIN} />
        <circle cx={4} cy={-45} r={3.6} fill={SKIN} />
      </>
    );
  }
  return (
    <g transform={`translate(${String(x)} ${String(y)}) scale(${String(scale)})`} data-traveller={pose}>
      <ellipse cx={0} cy={0} rx={24} ry={4} fill="#1D3F78" opacity={0.18} />
      <rect x={-10} y={-30} width={8} height={28} fill="#2A2F55" />
      <rect x={2} y={-30} width={8} height={28} fill="#2A2F55" />
      <rect x={-11.5} y={-5} width={10} height={5} rx={2} fill="#17182A" />
      <rect x={1.5} y={-5} width={10} height={5} rx={2} fill="#17182A" />
      <path d="M-14 -78Q-20 -76 -21 -68L-24 -26Q-12 -22 0 -23Q12 -22 24 -26L21 -68Q20 -76 14 -78Z" fill="#B07D4E" />
      <path d="M2 -78L14 -78Q20 -76 21 -68L24 -26Q12 -22 2 -23Z" fill="#8E5F38" opacity={0.35} />
      <path d="M0 -50V-24" stroke="#7A4F2C" strokeWidth={1.2} />
      <rect x={-20.5} y={-54} width={41} height={4} fill="#8E5F38" opacity={0.55} />
      {arms}
      <rect x={-4} y={-85} width={8} height={8} fill={SKIN} />
      <g className={wonder ? moving(styles.tilt) : undefined}>
        <ellipse cx={-10} cy={-92} rx={2} ry={3} fill={SKIN} />
        <ellipse cx={10} cy={-92} rx={2} ry={3} fill={SKIN} />
        <circle cx={0} cy={-93} r={10} fill="#3B2A22" />
        <path d="M-6 -101Q0 -105 6 -101" stroke="#5A4034" strokeWidth={2} fill="none" />
      </g>
      <path d="M-11 -82Q0 -77 11 -82L11 -77Q0 -72 -11 -77Z" fill="#C8442B" />
      <path
        className={moving(styles.scarf)}
        d="M-9 -80Q-24 -88 -38 -81Q-27 -79 -21 -74Q-14 -76 -9 -77Z"
        fill="#C8442B"
      />
      {wonder && (
        <g className={moving(styles.scratch)}>
          <path
            d="M17 -73Q31 -84 21 -99Q15 -106 8 -103"
            stroke="#A26F43"
            strokeWidth={7}
            fill="none"
            strokeLinecap="round"
          />
          <circle cx={7} cy={-103} r={4} fill={SKIN} />
        </g>
      )}
    </g>
  );
}
