// The pictures of the home page's chapters (the redesign the founder approved on 2026-12-05), painted as the hero is:
// an open book on a cloud with the door's light rising from its pages, the content pillars as three islands of cloud,
// the sun's arc as the week, a trail of footprints at dusk, the person's values as a constellation that draws Xomoni's
// figure, and the door again, far away, at dawn. Static SVG drawn on the server from fixed, seeded geometry: the same on
// every render, with nothing that moves. Every picture is decoration (`aria-hidden`): what it shows is said in words
// beside it.
import { Fragment } from 'react';
import type { SkyLight } from '../domain/day-sky';
import { type Cloud, cloud, round, seededRandom } from '../domain/hero-scene';
import { CloudBody, PaintFilters } from './hero-scene';

const n = (value: number) => round(value, 2);
const ref = (id: string) => `url(#${id})`;

/** The chapters' shared paint: the hero's filters under `story-`, finer ones for phones, and the pictures' gradients. */
export function StoryDefinitions() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} focusable="false" aria-hidden>
      <defs>
        <PaintFilters prefix="story" />
        <PaintFilters prefix="story-fine" fine />
        <filter id="story-rough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="11" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="3" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="story-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <radialGradient id="story-sun">
          <stop offset="0" stopColor="#fff7e0" />
          <stop offset="0.45" stopColor="#ffd58a" />
          <stop offset="1" stopColor="#ffb35a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="story-page-glow">
          <stop offset="0" stopColor="#fff6d8" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#ffe2a0" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffd27a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="story-violet">
          <stop offset="0" stopColor="#8d86d6" stopOpacity="0.35" />
          <stop offset="1" stopColor="#8d86d6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="story-beam" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#fff3c8" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fff3c8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="story-page-left" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#e7d6b6" />
          <stop offset="0.25" stopColor="#fbf3e2" />
          <stop offset="1" stopColor="#fffaf0" />
        </linearGradient>
        <linearGradient id="story-page-right" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e2cfac" />
          <stop offset="0.25" stopColor="#f8eedb" />
          <stop offset="1" stopColor="#fff8ea" />
        </linearGradient>
        <linearGradient id="story-cover" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2f5a52" />
          <stop offset="1" stopColor="#173a34" />
        </linearGradient>
        <linearGradient id="story-door-in" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c2561c" />
          <stop offset="0.5" stopColor="#f59a3c" />
          <stop offset="1" stopColor="#ffe7a8" />
        </linearGradient>
        <linearGradient id="story-door-frame" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff6e6" />
          <stop offset="0.7" stopColor="#f1dfc0" />
          <stop offset="1" stopColor="#cdb08a" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** A still cloud for a picture, from its own seed, so each picture's clouds are stable on their own. */
function stillCloud(id: string, seed: number, x: number, y: number, w: number, flat: number): Cloud {
  return cloud(id, 'mid', { x, y, w, flat, opacity: 1, soft: false, duration: 0, amplitude: 0 }, seededRandom(seed));
}

/** A picture's cloud, painted in its time of day. */
function PictureCloud({ c, light }: { c: Cloud; light: SkyLight }) {
  return <CloudBody cloud={c} light={light} filter="story-paint" />;
}

const BOOK_CLOUD = stillCloud('story-book-cloud', 61, 300, 470, 470, 0.32);

/** An open book on a cloud, with light rising from its pages and a red ribbon: the brand book. 600 × 600. */
export function BookArt() {
  const rays: Array<[number, number]> = [
    [-70, 70],
    [-28, 90],
    [10, 80],
    [52, 74],
  ];
  return (
    <svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" focusable="false" aria-hidden>
      <circle cx="300" cy="300" r="250" fill={ref('story-page-glow')} />
      <g opacity="0.85">
        {rays.map(([dx, wd], i) => (
          <path
            key={dx}
            d={`M${n(300 + dx - wd * 0.2)} 330 L${n(300 + dx * 2.2 - wd * 0.7)} 40 L${n(300 + dx * 2.2 + wd * 0.7)} 40 L${n(300 + dx + wd * 0.2)} 330 Z`}
            fill={ref('story-beam')}
            opacity={n(0.35 + i * 0.08)}
          />
        ))}
      </g>
      <PictureCloud c={BOOK_CLOUD} light="noon" />
      <g filter={ref('story-rough')}>
        <path
          d="M120 380 Q210 350 300 384 Q390 350 480 380 L486 398 Q390 372 300 404 Q210 372 114 398 Z"
          fill={ref('story-cover')}
        />
        <path d="M128 372 Q210 330 300 372 L300 392 Q210 356 126 388 Z" fill="#d9c39c" />
        <path d="M472 372 Q390 330 300 372 L300 392 Q390 356 474 388 Z" fill="#d4bc93" />
        <path d="M132 364 Q210 318 300 362 L300 380 Q210 340 128 380 Z" fill={ref('story-page-left')} />
        <path d="M468 364 Q390 318 300 362 L300 380 Q390 340 472 380 Z" fill={ref('story-page-right')} />
        <path d="M300 362 L300 382" stroke="#b89b70" strokeWidth="2" />
        {[0, 1, 2, 3, 4].map((i) => (
          <Fragment key={i}>
            <path
              d={`M${160 + i * 4} ${352 - i * 7} Q220 ${336 - i * 8} 284 ${360 - i * 5}`}
              stroke="#cdb790"
              strokeWidth="2"
              fill="none"
              opacity="0.7"
            />
            <path
              d={`M316 ${360 - i * 5} Q380 ${336 - i * 8} ${440 - i * 4} ${352 - i * 7}`}
              stroke="#cdb790"
              strokeWidth="2"
              fill="none"
              opacity="0.7"
            />
          </Fragment>
        ))}
        <path d="M318 372 L318 430 L326 420 L334 432 L334 370 Z" fill="#c24a1c" />
      </g>
      <circle cx="300" cy="330" r="26" fill="#fff6dc" filter={ref('story-glow')} opacity="0.9" />
    </svg>
  );
}

/** The example pillars the islands carry, as the strategy's example card names them. */
export const EXAMPLE_PILLARS = [
  { name: 'Craft', share: 40 },
  { name: 'Lessons learned', share: 35 },
  { name: 'Behind the work', share: 25 },
] as const;

const ISLAND_AT = [
  { x: 140, y: 110, flag: '#c24a1c' },
  { x: 440, y: 160, flag: '#e8a33c' },
  { x: 300, y: 270, flag: '#2f6a5f' },
] as const;

const ISLANDS = EXAMPLE_PILLARS.map((pillar, i) => {
  const at = ISLAND_AT[i % ISLAND_AT.length] ?? ISLAND_AT[0];
  return {
    ...at,
    label: pillar.name,
    cloud: stillCloud(`story-island-${i}`, 71 + i, at.x, at.y + 30, 230 - i * 10, 0.34),
  };
});

/** Three islands of cloud, each with a flag and a pillar's name, joined by one dotted path: the strategy. 600 × 600. */
export function IslandsArt() {
  return (
    <svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMin slice" focusable="false" aria-hidden>
      <path
        d="M140 115 C 250 60, 360 100, 440 165 S 380 250, 300 275"
        fill="none"
        stroke="#c9782e"
        strokeWidth="3"
        strokeDasharray="2 11"
        strokeLinecap="round"
        opacity="0.8"
      />
      {ISLANDS.map((island) => (
        <g key={island.label}>
          <PictureCloud c={island.cloud} light="after" />
          <path
            d={`M${island.x} ${island.y + 6} L${island.x} ${island.y - 46}`}
            stroke="#7a4a1c"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d={`M${island.x} ${island.y - 46} L${island.x + 30} ${island.y - 38} L${island.x} ${island.y - 28} Z`}
            fill={island.flag}
          />
          <text
            x={island.x}
            y={island.y + 74}
            textAnchor="middle"
            fontFamily="var(--font-hero-serif), Georgia, serif"
            fontSize="21"
            fontStyle="italic"
            fill="#10302a"
          >
            {island.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** The days of a week, as the arc and the phone's row show them, with the days an example week posts on. */
export const WEEK = [
  { day: 'Mon', post: false },
  { day: 'Tue', post: true },
  { day: 'Wed', post: false, sun: true },
  { day: 'Thu', post: true },
  { day: 'Fri', post: true },
  { day: 'Sat', post: false },
  { day: 'Sun', post: false },
] as const;

/** A lantern: the mark of a day with a post. */
function Lantern({ x, y }: { x: number; y: number }) {
  return (
    <>
      <circle cx={n(x)} cy={n(y)} r="26" fill={ref('story-sun')} />
      <path d={`M${n(x - 7)} ${n(y - 10)} h14 l3 18 h-20 z`} fill="#fff3d0" stroke="#9a5a22" strokeWidth="1.6" />
    </>
  );
}

/** The sun's arc across the sky as the week, the sun at midweek and a lantern on each day with a post. 1200 × 250. */
export function SunArc() {
  const cx = 600;
  const cy = 200;
  const rx = 540;
  const ry = 175;
  return (
    <svg viewBox="0 0 1200 250" preserveAspectRatio="xMidYMax meet" focusable="false" aria-hidden>
      <path
        d={`M${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`}
        fill="none"
        stroke="#fff4dc"
        strokeWidth="2.5"
        strokeDasharray="3 10"
        strokeLinecap="round"
      />
      {WEEK.map((d, i) => {
        const a = Math.PI - ((i + 0.5) / WEEK.length) * Math.PI;
        const x = cx + rx * Math.cos(a);
        const y = cy - ry * Math.sin(a);
        const sun = 'sun' in d && d.sun;
        return (
          <g key={d.day}>
            {sun ? (
              <>
                <circle cx={n(x)} cy={n(y)} r="70" fill={ref('story-sun')} />
                <circle cx={n(x)} cy={n(y)} r="22" fill="#fff6dc" />
              </>
            ) : d.post ? (
              <Lantern x={x} y={y} />
            ) : (
              <circle cx={n(x)} cy={n(y)} r="5" fill="#fff4dc" />
            )}
            <text
              x={n(x)}
              y={n(y + (sun ? 50 : 38))}
              textAnchor="middle"
              fontFamily="var(--font-hero-sans), system-ui, sans-serif"
              fontSize="13"
              fontWeight="600"
              letterSpacing="1.6"
              fill="#6b3f1c"
            >
              {d.day.toUpperCase()}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const TRAIL_CLOUD = stillCloud('story-trail-cloud', 81, 300, 330, 640, 0.2);

/** Where each footprint of the trail stands, and whether it is kept (it glows) or fading (it dissolves into light). */
const TRAIL = (() => {
  const rand = seededRandom(83);
  const steps = 11;
  return Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    const kept = i === 3 || i === 7 || i >= 9;
    const motes = kept
      ? []
      : Array.from({ length: 6 }, () => ({
          cx: n((rand() - 0.5) * 40),
          cy: n(-10 - rand() * 46),
          r: n(0.8 + rand() * 1.8),
          opacity: n(0.3 + rand() * 0.5),
        }));
    return {
      x: n(40 + t * 520),
      y: n(300 - Math.sin(t * Math.PI * 0.9) * 60 - t * 150 + (i % 2 ? 18 : -18)),
      angle: n(72 - t * 10),
      opacity: kept ? 1 : n(0.2 + t * 0.3),
      kept,
      motes,
    };
  });
})();

/** A trail of footprints over a dusk cloud, from the past (faint, dissolving) to now (bright), some kept. 600 × 600. */
export function FootprintsArt() {
  return (
    <svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMin slice" focusable="false" aria-hidden>
      <PictureCloud c={TRAIL_CLOUD} light="dusk" />
      {TRAIL.map((step) => (
        <g
          key={`${step.x}-${step.y}`}
          transform={`translate(${step.x} ${step.y}) rotate(${step.angle}) scale(1.5)`}
          opacity={step.opacity}
        >
          {step.kept && <ellipse rx="20" ry="26" fill="#ffd9a0" filter={ref('story-glow')} opacity="0.9" />}
          <ellipse cy="-5" rx="7" ry="11" fill={step.kept ? '#fff1d6' : '#f2d2d6'} />
          <ellipse cy="11" rx="5" ry="5.4" fill={step.kept ? '#fff1d6' : '#f2d2d6'} />
          {step.motes.map((m) => (
            <circle key={`${m.cx}-${m.cy}`} cx={m.cx} cy={m.cy} r={m.r} fill="#ffe6c8" opacity={m.opacity} />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** The example values the constellation names, one at each end of the figure's arms, in the logo's four colours. */
export const EXAMPLE_VALUES = [
  { name: 'Curiosity', at: [150, 160], mid: [228, 236], colour: '#f04438' },
  { name: 'Craft', at: [450, 160], mid: [372, 236], colour: '#fdb022' },
  { name: 'Generosity', at: [176, 492], mid: [236, 408], colour: '#12b76a' },
  { name: 'Courage', at: [424, 492], mid: [364, 408], colour: '#2e90fa' },
] as const;

/** A star: a glow in its colour, a four-pointed spark if it is one of the big ones, and a white core. */
function Spark({ x, y, r, colour, big }: { x: number; y: number; r: number; colour: string; big: boolean }) {
  const s = r * 3.2;
  const k = r * 0.5;
  return (
    <g>
      <circle cx={x} cy={y} r={n(r * 4)} fill={colour} opacity="0.35" filter={ref('story-glow')} />
      {big && (
        <path
          d={`M${x} ${n(y - s)} L${n(x + k)} ${n(y - k)} L${n(x + s)} ${y} L${n(x + k)} ${n(y + k)} L${x} ${n(y + s)} L${n(x - k)} ${n(y + k)} L${n(x - s)} ${y} L${n(x - k)} ${n(y - k)} Z`}
          fill="#fff"
        />
      )}
      <circle cx={x} cy={y} r={r} fill="#fff" />
    </g>
  );
}

/**
 * The person's values as stars that draw Xomoni's figure (ADR-0054's mark: a chromosome X with a dot for the head, so
 * also a person with raised arms), each arm ending in one of the logo's four colours, the head in its red. 600 × 600.
 */
export function Constellation() {
  const centre = [300, 318] as const;
  return (
    <svg viewBox="0 0 600 600" focusable="false" aria-hidden>
      <circle cx="300" cy="300" r="260" fill={ref('story-violet')} opacity="0.5" />
      <g stroke="#e9e6ff" strokeWidth="1.4" opacity="0.55" strokeLinecap="round" fill="none">
        {EXAMPLE_VALUES.map((v) => (
          <path key={v.name} d={`M${centre[0]} ${centre[1]} L${v.mid[0]} ${v.mid[1]} L${v.at[0]} ${v.at[1]}`} />
        ))}
      </g>
      <Spark x={centre[0]} y={centre[1]} r={3.2} colour="#ffffff" big={false} />
      {EXAMPLE_VALUES.map((v) => (
        <Spark key={`m-${v.name}`} x={v.mid[0]} y={v.mid[1]} r={2.2} colour="#cfd4ff" big={false} />
      ))}
      {EXAMPLE_VALUES.map((v) => {
        const [x, y] = v.at;
        const left = x < 300;
        return (
          <g key={v.name}>
            <Spark x={x} y={y} r={4.2} colour={v.colour} big />
            <text
              x={x + (left ? -18 : 18)}
              y={y + (y < 300 ? -22 : 40)}
              textAnchor={left ? 'end' : 'start'}
              fontFamily="var(--font-hero-serif), Georgia, serif"
              fontStyle="italic"
              fontSize="24"
              fill="#fff3e0"
            >
              {v.name}
            </text>
          </g>
        );
      })}
      <Spark x={300} y={82} r={6} colour="#f04438" big />
      <text
        x="300"
        y="40"
        textAnchor="middle"
        fontFamily="var(--font-hero-sans), system-ui, sans-serif"
        fontWeight="600"
        fontSize="12"
        letterSpacing="2.6"
        fill="#c9c4f0"
      >
        YOU
      </text>
    </svg>
  );
}

const DOOR_CLOUD = stillCloud('story-door-cloud', 91, 130, 290, 300, 0.3);

/** The hero's door again, small and far away on a dawn cloud, glowing: where the page ends. 260 × 300. */
export function DoorArt() {
  return (
    <svg viewBox="0 0 260 330" focusable="false" aria-hidden>
      <ellipse cx="130" cy="170" rx="130" ry="140" fill={ref('story-page-glow')} />
      <g filter={ref('story-rough')}>
        <path d="M70 260 L70 110 A60 60 0 0 1 190 110 L190 260 Z" fill={ref('story-door-frame')} />
        <path d="M92 260 L92 116 A38 38 0 0 1 168 116 L168 260 Z" fill={ref('story-door-in')} />
        <ellipse cx="130" cy="232" rx="30" ry="26" fill="#fff4cf" filter={ref('story-glow')} />
      </g>
      <PictureCloud c={DOOR_CLOUD} light="dawn" />
    </svg>
  );
}
