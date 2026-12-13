// The painted picture inside each test's card on the tests' overview (#690), in Sky material: the dial of the twelve
// signs for the archetypes, the five rays for the Big Five, the path under a star for values and the map for the
// professional profile, as the founder chose them on the design canvas (2026-12-13). Each is drawn twice, a tile for
// the card's right side and a band for a narrow card; CSS shows one. Pure decoration, hidden from assistive technology.
// Ids are made per picture with `useId`, since a page Next.js keeps hidden stays in the document (ADR-0059).
import { type ReactNode, useId } from 'react';
import { type TestArtName, testArtFor } from '../domain/test-art';
import { ARCHETYPE_GLYPHS, Cloud, Glyph, TRAIT_GLYPHS, Traveller } from './test-art-parts';
import styles from './test-card.module.css';

/** The tile's size, and the band's: the band is drawn wide and cropped at its sides to the card's width. */
export const TILE = { w: 232, h: 236 } as const;
/** The band's drawing size. */
export const BAND = { w: 480, h: 140 } as const;

const GROUND: Readonly<Record<TestArtName, string>> = {
  dial: '#FFFDF8',
  rays: '#F6E3C0',
  path: '#161B3D',
  map: '#FFE6A8',
  mirror: '#D6E4FA',
};

/** A seeded random number generator (mulberry32), so a picture's stars fall in the same places on every render. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (value: number) => value.toFixed(1);

/** Draws a picture made at the tile's size centred in any frame, its ground filling the rest. */
function Fitted({ w, h, ground, children }: { w: number; h: number; ground: string; children: ReactNode }) {
  const s = w / h > 1.4 ? (h / TILE.h) * 1.05 : Math.min(w / TILE.w, h / TILE.h);
  const tx = (w - TILE.w * s) / 2;
  const ty = (h - TILE.h * s) / 2;
  return (
    <>
      <rect width={w} height={h} fill={ground} />
      <g transform={`translate(${n(tx)} ${n(ty)}) scale(${s.toFixed(3)})`}>{children}</g>
    </>
  );
}

/** The archetypes: a printed dial of the twelve signs, its night pointer ticking from one to the next. */
function Dial() {
  const cx = 116;
  const cy = 122;
  return (
    <>
      <circle cx={cx} cy={cy} r={112} fill="#CFE2FB" opacity={0.55} />
      <circle cx={cx} cy={cy} r={100} fill="#FFFFFF" stroke="#121514" strokeWidth={1.4} />
      <circle cx={cx} cy={cy} r={94} fill="none" stroke="#121514" strokeWidth={0.6} />
      <circle cx={cx} cy={cy} r={58} fill="none" stroke="#121514" strokeWidth={0.6} />
      {ARCHETYPE_GLYPHS.map((d, i) => {
        const a = ((-90 + i * 30) * Math.PI) / 180;
        const b = ((-75 + i * 30) * Math.PI) / 180;
        return (
          <g key={d} data-sign={i}>
            <path
              d={`M${n(cx + 58 * Math.cos(b))} ${n(cy + 58 * Math.sin(b))}L${n(cx + 94 * Math.cos(b))} ${n(cy + 94 * Math.sin(b))}`}
              stroke="#121514"
              strokeWidth={0.6}
            />
            <Glyph d={d} cx={cx + 76 * Math.cos(a)} cy={cy + 76 * Math.sin(a)} size={15} fill="#121514" opacity={0.8} />
          </g>
        );
      })}
      <g className={styles.tick}>
        {/* Centres the pointer's box on the dial's, so it turns about the hub. */}
        <circle cx={cx} cy={cy} r={96} fill="none" />
        <path
          d={`M${String(cx)} ${String(cy - 92)}L${String(cx + 9)} ${String(cy - 52)}L${String(cx)} ${String(cy - 58)}L${String(cx - 9)} ${String(cy - 52)}Z`}
          fill="#161B3D"
        />
        <path d={`M${String(cx)} ${String(cy - 50)}V${String(cy + 30)}`} stroke="#161B3D" strokeWidth={3} />
      </g>
      <circle cx={cx} cy={cy} r={16} fill="#161B3D" />
      <path d={`M${String(cx - 9)} ${String(cy + 4)}a9 9 0 0 1 18 0z`} fill="#FDB022" />
    </>
  );
}

/** The Big Five: the sun under the horizon with five rays, one per trait, shining in turn. */
function Rays({ w, h, p }: { w: number; h: number; p: string }) {
  const s = h / 220;
  const hz = h * 0.8;
  const cx = w / 2;
  const cy = hz + 24 * s;
  const rm = Math.min(114 * s, w / 2 - 22);
  return (
    <>
      <defs>
        <linearGradient id={`${p}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#BBD4F6" />
          <stop offset="0.62" stopColor="#F6E3C0" />
          <stop offset="0.95" stopColor="#FFD9A0" />
        </linearGradient>
        <radialGradient id={`${p}sun`} cx="0.5" cy="0.4">
          <stop offset="0" stopColor="#FFE39A" />
          <stop offset="1" stopColor="#FDB022" />
        </radialGradient>
        <radialGradient id={`${p}halo`}>
          <stop offset="0" stopColor="#FDB022" stopOpacity={0.55} />
          <stop offset="1" stopColor="#FDB022" stopOpacity={0} />
        </radialGradient>
      </defs>
      <g>
        <rect width={w} height={h} fill={`url(#${p}sky)`} />
        <Cloud x={-30 * s} y={70 * s} w={100 * s} opacity={0.7} />
        <Cloud x={w - 70 * s} y={56 * s} w={96 * s} opacity={0.65} />
        <circle className={styles.breathe} cx={cx} cy={cy} r={80 * s} fill={`url(#${p}halo)`} />
        {TRAIT_GLYPHS.map((d, i) => {
          const a = ((204 + i * 33) * Math.PI) / 180;
          const [ca, sa] = [Math.cos(a), Math.sin(a)];
          const [r0, r1, wd] = [40 * s, rm - 20 * s, 6 * s];
          const [x0, y0, x1, y1] = [cx + r0 * ca, cy + r0 * sa, cx + r1 * ca, cy + r1 * sa];
          const ray = `M${n(x0 - sa * wd)} ${n(y0 + ca * wd)}L${n(x1)} ${n(y1)}L${n(x0 + sa * wd)} ${n(y0 - ca * wd)}Z`;
          return (
            <g key={d} data-trait={i}>
              <path
                className={styles.ray}
                style={{ animationDelay: `${String(i * 0.5)}s` }}
                d={ray}
                fill="#FDB022"
                opacity={0.55}
              />
              <circle cx={cx + rm * ca} cy={cy + rm * sa} r={15 * s} fill="#FFFFFF" />
              <Glyph d={d} cx={cx + rm * ca} cy={cy + rm * sa} size={15 * s} fill="#6B4300" />
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r={36 * s} fill={`url(#${p}sun)`} />
        <rect x={0} y={hz} width={w} height={h - hz} fill="#F6E7CC" />
        <path d={`M0 ${n(hz)}H${String(w)}`} stroke="#D9BF95" strokeWidth={1.5} />
        {[0, 1, 2].map((j) => (
          <path
            key={j}
            d={`M${n(cx - 30 * s - j * 26 * s)} ${n(hz + 6 * s + j * 7 * s)}H${n(cx + 30 * s + j * 26 * s)}`}
            stroke="#E7CFA4"
            strokeWidth={2}
            opacity={0.8 - j * 0.15}
          />
        ))}
      </g>
    </>
  );
}

/** Values: a path into the dusk under one bright star, the traveller on it, a few stars twinkling. */
function Path({ w, h, p }: { w: number; h: number; p: string }) {
  const k = Math.min(w / TILE.w, h / TILE.h);
  const [sx, sy, r] = [w * 0.64, h * 0.27, 26 * k];
  const random = seeded(5);
  const stars = Array.from({ length: Math.floor((w * h) / 2000) }, (_, i) => ({
    i,
    x: random() * w,
    y: random() * h * 0.47,
    o: 0.2 + random() * 0.4,
    twinkles: random() < 0.3,
    delay: random() * 3,
  }));
  const [fx, fy] = [w / TILE.w, h / TILE.h];
  const points: readonly (readonly [number, number])[] = [
    [sx, sy - r],
    [sx + 3 * k, sy - 3 * k],
    [sx + r, sy],
    [sx + 3 * k, sy + 3 * k],
    [sx, sy + r],
    [sx - 3 * k, sy + 3 * k],
    [sx - r, sy],
    [sx - 3 * k, sy - 3 * k],
  ];
  const star = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${n(x)} ${n(y)}`).join('');
  return (
    <>
      <defs>
        <linearGradient id={`${p}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#161B3D" />
          <stop offset="0.6" stopColor="#4B3F7A" />
          <stop offset="1" stopColor="#C98A8E" />
        </linearGradient>
        <radialGradient id={`${p}glow`}>
          <stop offset="0" stopColor="#FFF4D6" stopOpacity={0.9} />
          <stop offset="1" stopColor="#FFF4D6" stopOpacity={0} />
        </radialGradient>
      </defs>
      <g>
        <rect width={w} height={h} fill={`url(#${p}sky)`} />
        {stars.map((dot) => (
          <circle
            key={dot.i}
            className={dot.twinkles ? styles.twinkle : undefined}
            style={dot.twinkles ? { animationDelay: `${dot.delay.toFixed(1)}s` } : undefined}
            cx={n(dot.x)}
            cy={n(dot.y)}
            r={0.9}
            fill="#F3F5F8"
            opacity={dot.o.toFixed(2)}
          />
        ))}
        <circle className={styles.breathe} cx={sx} cy={sy} r={34 * k} fill={`url(#${p}glow)`} />
        <path d={`${star}Z`} fill="#FFF4D6" />
        <g transform={`scale(${fx.toFixed(3)} ${fy.toFixed(3)})`}>
          <path d="M0 150Q60 128 120 142T232 136V236H0Z" fill="#2B2552" />
          <path d="M0 172Q80 154 160 166T232 160V236H0Z" fill="#1F1B40" />
          <path
            d="M148 150C108 170 60 180 92 200S150 222 120 236H164C190 220 120 206 116 196S158 166 154 150Z"
            fill="#E7CFA4"
            opacity={0.85}
          />
        </g>
        <Traveller x={122 * fx} y={214 * fy} scale={0.44 * k} />
      </g>
    </>
  );
}

/** The professional profile: a folded map whose route runs from where you are to the X you aim for. */
function MapArt() {
  // Three panels, each from x0 to x1, its top edge at t0 and t1, 156 high, so the map looks folded.
  const panels = [
    [24, 85, 44, 36],
    [85, 147, 36, 44],
    [147, 208, 44, 36],
  ] as const;
  const route = 'M46 176C70 160 66 120 98 116S128 150 150 128 160 86 184 80';
  return (
    <>
      {panels.map(([x0, x1, t0, t1], i) => (
        <path
          key={x0}
          d={`M${String(x0)} ${String(t0)}L${String(x1)} ${String(t1)}L${String(x1)} ${String(t1 + 156)}L${String(x0)} ${String(t0 + 156)}Z`}
          fill={i % 2 === 0 ? '#FFFDF8' : '#F1E8D4'}
          stroke="#E3C98A"
        />
      ))}
      <path
        d="M40 150c10-20 30-24 42-12s24 18 36 4 26-22 40-10"
        fill="none"
        stroke="#CDEDD9"
        strokeWidth={16}
        strokeLinecap="round"
        opacity={0.9}
      />
      <path d="M120 70c14-6 30-4 40 6" fill="none" stroke="#CFE2FB" strokeWidth={12} strokeLinecap="round" />
      {(
        [
          [58, 88],
          [70, 96],
          [164, 140],
          [176, 132],
        ] as const
      ).map(([x, y]) => (
        <path key={x} d={`M${String(x)} ${String(y - 12)}l7 12h-14z`} fill="#0B5C36" opacity={0.7} />
      ))}
      <path d={route} fill="none" stroke="#161B3D" strokeWidth={2.4} strokeDasharray="5 5" data-route />
      <path className={styles.sweep} d={route} fill="none" stroke="#FFE6A8" strokeWidth={4} data-sweep />
      <circle cx={46} cy={176} r={6} fill="#161B3D" />
      <circle className={styles.breathe} cx={184} cy={80} r={14} fill="#FDB022" opacity={0.35} />
      <path d="M177 73l14 14M191 73l-14 14" stroke="#7A2318" strokeWidth={3.5} strokeLinecap="round" />
    </>
  );
}

/** A door's outline: `w` wide and `h` high, standing on `base`, centred on `cx`, its top a half circle. */
function doorPath(cx: number, base: number, w: number, h: number): string {
  const r = w / 2;
  return `M${n(cx - r)} ${n(base)}V${n(base - h + r)}A${n(r)} ${n(r)} 0 0 1 ${n(cx + r)} ${n(base - h + r)}V${n(base)}Z`;
}

/** Three people as the mirror shows them, standing side by side: a head and shoulders each, their placing in the glass. */
const GLIMPSES = [
  { x: 88, y: 128, s: 0.9 },
  { x: 116, y: 116, s: 1.05 },
  { x: 144, y: 128, s: 0.9 },
] as const;

/**
 * Brand perception (#712): a door-shaped mirror the traveller looks into. Other people appear in it in turn, as they see
 * the person, and a light glints across the glass. Still, all three stand in it.
 */
function Mirror({ p }: { p: string }) {
  const cx = 116;
  return (
    <>
      <defs>
        <linearGradient id={`${p}glass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#E9F1FD" />
          <stop offset="1" stopColor="#BCD3F5" />
        </linearGradient>
        <radialGradient id={`${p}glow`}>
          <stop offset="0" stopColor="#FFFFFF" stopOpacity={0.8} />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </radialGradient>
        <clipPath id={`${p}glassclip`}>
          <path d={doorPath(cx, 176, 92, 150)} />
        </clipPath>
      </defs>
      <circle cx={cx} cy={96} r={110} fill={`url(#${p}glow)`} />
      <path d={doorPath(cx + 5, 182, 112, 166)} fill="#0E1230" />
      <path d={doorPath(cx, 180, 112, 166)} fill="#161B3D" />
      <path d={doorPath(cx, 176, 92, 150)} fill={`url(#${p}glass)`} />
      <g clipPath={`url(#${p}glassclip)`}>
        {GLIMPSES.map((g, i) => (
          <g
            key={g.x}
            className={styles.glimpse}
            style={{ animationDelay: `${String(i * 2)}s` }}
            transform={`translate(${String(g.x)} ${String(g.y)}) scale(${String(g.s)})`}
            data-glimpse={i}
          >
            <circle cx={0} cy={-26} r={9} fill="#1D3F78" />
            <path d="M-17 4C-17 -10 -9 -15 0 -15S17 -10 17 4Z" fill="#1D3F78" />
          </g>
        ))}
        <path
          className={styles.glint}
          d={`M${String(cx - 80)} 30L${String(cx - 56)} 30L${String(cx - 104)} 190L${String(cx - 128)} 190Z`}
          fill="#FFFFFF"
          opacity={0.45}
        />
      </g>
      <path d={doorPath(cx, 176, 102, 158)} fill="none" stroke="#FDB022" strokeWidth={1.2} />
      <Cloud x={-20} y={TILE.h + 4} w={110} />
      <Cloud x={140} y={TILE.h + 6} w={120} />
      <Traveller x={cx - 2} y={TILE.h - 10} scale={0.5} />
    </>
  );
}

/** Draws the picture `name` at `w` × `h` user units, its ids prefixed with `p`. */
function draw(name: TestArtName, w: number, h: number, p: string): ReactNode {
  switch (name) {
    case 'dial':
      return (
        <Fitted w={w} h={h} ground={GROUND.dial}>
          <Dial />
        </Fitted>
      );
    case 'rays':
      return <Rays w={w} h={h} p={p} />;
    case 'path':
      return <Path w={w} h={h} p={p} />;
    case 'map':
      return (
        <Fitted w={w} h={h} ground={GROUND.map}>
          <MapArt />
        </Fitted>
      );
    case 'mirror':
      return (
        <Fitted w={w} h={h} ground={GROUND.mirror}>
          <Mirror p={p} />
        </Fitted>
      );
  }
}

/** An id that is safe in `url(#…)`: `useId`'s, without its punctuation. */
function useArtId(prefix: string): string {
  return `${prefix}${useId().replace(/[^A-Za-z0-9]/g, '')}`;
}

/**
 * The picture inside the card of the test `testKey`, or nothing for a test without one. It is decoration: the card's
 * title and text say what the test is, so the picture is hidden from assistive technology and never takes focus.
 */
export function TestArt({ testKey }: { testKey: string }) {
  const p = useArtId('art');
  const name = testArtFor(testKey);
  if (!name) return null;
  return (
    <div className={styles.art} style={{ background: GROUND[name] }} data-test-art={name} aria-hidden="true">
      <svg
        className={styles.tile}
        viewBox={`0 0 ${String(TILE.w)} ${String(TILE.h)}`}
        preserveAspectRatio="xMidYMid meet"
        focusable="false"
      >
        {draw(name, TILE.w, TILE.h, `${p}t`)}
      </svg>
      <svg
        className={styles.band}
        viewBox={`0 0 ${String(BAND.w)} ${String(BAND.h)}`}
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        {draw(name, BAND.w, BAND.h, `${p}b`)}
      </svg>
    </div>
  );
}

/** The traveller scratching his head, beside the note that no test is begun yet. Decoration, like the cards'. */
export function WonderingTraveller() {
  const p = useArtId('wonder');
  return (
    <svg className={styles.noteArt} viewBox="0 0 64 64" aria-hidden="true" focusable="false" data-test-art="wonder">
      <defs>
        <radialGradient id={`${p}disk`} cx="0.5" cy="0.4">
          <stop offset="0" stopColor="#E4EEFC" />
          <stop offset="1" stopColor="#B9D2F6" />
        </radialGradient>
      </defs>
      <circle cx={32} cy={32} r={32} fill={`url(#${p}disk)`} />
      <Traveller x={32} y={62.7} scale={0.5} pose="wonder" />
      <g className={styles.wonder}>
        <circle cx={47.4} cy={12.8} r={7} fill="#FFFFFF" />
        <text x={47.4} y={17.3} textAnchor="middle" fontWeight={700} fontSize={12} fill="#1D3F78">
          ?
        </text>
      </g>
    </svg>
  );
}
