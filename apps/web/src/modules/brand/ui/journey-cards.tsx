'use client';
// Your journey on every screen (#736): the pocket atlas the founder chose on 2026-12-14 (design M3, the design library's
// journey/project/Final-Phone.dc.html), as they rearranged it on 2026-12-17 and 2026-12-18: the title *Your journey*;
// a carousel of eleven leaning parchment cards (one page of the chart per stop) that swipes, drags and answers the arrow
// keys, the traveller on his card; under it the road strip of numbered stops on the page's own ground, no box, each a
// button that turns the carousel to its card (no count, no traveller, no dots or back link: the numbers do that), twice
// the board's size since #758 and sliding sideways where the page is narrower than it, the stop of the card shown kept
// in the middle; red seals on the stops done; and the note's one button under them. Every look a stage can have is
// drawn here, for the position the map is first drawn at (`from`, else where the person is); `journey-cards-motion.ts`
// moves it to where the person is, as the design library's round4/MOTION.md says. The chart's art comes from the server
// (`WithJourneyCardsArt` in `journey-cards-server.tsx`), so it never ships in this component's bundle.
import Link from 'next/link';
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type SvgNode, SvgTree } from '@/modules/landing/ui/svg-tree';
import { ButtonLink } from '@/shared/ui/links';
import { SkyIcon } from '@/shared/ui/sky-icon';
import {
  JOURNEY_ROAD_STOPS,
  JOURNEY_STATUS_LABELS,
  type JourneyStop,
  parsePosition,
  positionKey,
  samePosition,
} from '../domain/journey-map';
import { CARDS_GEOMETRY as G, type JourneyCardArt, type JourneyCardsArt } from './journey-cards-geometry';
import {
  CARD_COUNT,
  type CardsStage,
  CardsMotion,
  type ChipLook,
  cardRoad,
  chipOf,
  lean,
  lookOf,
  stageOf,
  stripRoad,
  titleLines,
} from './journey-cards-motion';
import styles from './journey-cards.module.css';
import { type JourneyViewProps, REDUCED_MOTION_QUERY } from './journey-view';

/** The cards' props: a layout's (`JourneyViewProps`), and the chart's art when no `JourneyCardsArtProvider` gives it. */
export interface JourneyCardsProps extends JourneyViewProps {
  /** `JOURNEY_CARDS_ART` (`journey-cards-art.ts`, server only); by default the provider's. */
  readonly art?: JourneyCardsArt;
}

const ArtContext = createContext<JourneyCardsArt | null>(null);

/**
 * Gives the cards below it the chart's art, which the server passes in (`WithJourneyCardsArt` in
 * `journey-cards-server.tsx`), so the art travels as data once and never in a client bundle.
 */
export function JourneyCardsArtProvider({
  art,
  children,
}: {
  readonly art: JourneyCardsArt;
  readonly children: ReactNode;
}) {
  return <ArtContext.Provider value={art}>{children}</ArtContext.Provider>;
}

// The board's colours.
const INK = '#3D2918';
const LAND = '#F1DFB2';
const RED = '#8F2417';
const GOLD = '#FDB022';
const ARC = '#9C5B12';
// The start's mark (since 2026-12-18, the founder's, in place of the anchor): Xomoni's X, the logo's two arms turned 11°
// and its head dot, drawn in line at the anchor's size and weight (the design library's round4 xmark). Only M and C, so
// the stamp can scale and turn it through its geometry (`transformPath`).
const X_ARMS = 'M-2.77 -5.24C-2.14 -0.8 3.73 3.03 2.77 8.23M5.09 -3.71C2.85 0.17 -4.03 1.52 -5.09 6.7';
const X_DOT = { cx: '1.62', cy: '-6.83', r: '1.4' } as const;
// The same on the road strip, .8125 of it, as the anchor was there (closer.seal at r = 10.5).
const STRIP_X_ARMS = 'M-2.25 -4.26C-1.74 -0.65 3.03 2.46 2.25 6.69M4.14 -3.01C2.32 0.14 -3.27 1.24 -4.14 5.44';
const STRIP_X_DOT = { cx: '1.32', cy: '-5.55', r: '1.14' } as const;
const CHIP_WORDS: Readonly<Record<ChipLook, string>> = {
  done: JOURNEY_STATUS_LABELS.done,
  now: JOURNEY_STATUS_LABELS.here,
  ahead: JOURNEY_STATUS_LABELS.ahead,
  closed: JOURNEY_STATUS_LABELS.closed,
};
const SIDE_WORDS = CHIP_WORDS;
const CHIP_CLASS: Readonly<Record<ChipLook, string | undefined>> = {
  done: styles.chipDone,
  now: styles.chipNow,
  ahead: styles.chipAhead,
  closed: styles.chipAhead,
};

/** The look a stop's status has on the map (the domain's `here` is the motion's `now`). */
function chipFor(stop: JourneyStop): ChipLook {
  return stop.status === 'here' ? 'now' : stop.status;
}

/**
 * A tree ready for this instance: its `jc-` ids and their `url(#jc-…)` references start with `prefix` instead (ids
 * must be unique in the document, which may hold another journey kept hidden), and a path whose `d` is `@name` draws
 * the card's shape `name`. The tree given is not changed.
 */
export function readyArt(
  nodes: readonly SvgNode[],
  prefix: string,
  shapes: Readonly<Record<string, string>> = {},
): SvgNode[] {
  return nodes.map((node) => {
    const attrs = Object.fromEntries(
      Object.entries(node.attrs).map(([name, value]) => {
        if (typeof value !== 'string') return [name, value];
        if (name === 'd' && value.startsWith('@')) return [name, shapes[value.slice(1)] ?? ''];
        if (name === 'id') return [name, value.startsWith('jc-') ? `${prefix}${value.slice(3)}` : value];
        return [name, value.replaceAll('url(#jc-', `url(#${prefix}`)];
      }),
    ) as SvgNode['attrs'];
    return {
      tag: node.tag,
      attrs,
      ...(node.children ? { children: readyArt(node.children, prefix, shapes) } : {}),
      ...(node.text === undefined ? {} : { text: node.text }),
    };
  });
}

/** One card's art, ready to draw: its shapes in place and its references renamed to this instance's ids. */
interface CardDrawing {
  readonly pre: SvgNode[];
  readonly a: SvgNode[];
  readonly b: SvgNode[];
  readonly c1: SvgNode[];
  readonly c2: SvgNode[];
  readonly d8: SvgNode[];
  readonly edge: string | null;
  readonly land: string | null;
}

function drawing(card: JourneyCardArt, prefix: string): CardDrawing {
  const ready = (nodes: readonly SvgNode[]) => readyArt(nodes, prefix, card.shapes);
  const shape = (ref: string | null) => (ref ? (card.shapes[ref.slice(1)] ?? null) : null);
  return {
    pre: ready(card.pre),
    a: ready(card.a),
    b: ready(card.b),
    c1: ready(card.c1),
    c2: ready(card.c2),
    d8: ready(card.d8),
    edge: shape(card.edge),
    land: shape(card.land),
  };
}

/** Shows a look's shapes at full alpha, or hides them (fill and stroke, which they inherit). */
const shown = (on: boolean) => ({ fillOpacity: on ? 1 : 0, strokeOpacity: on ? 1 : 0 });

/** The text of a stop's number on the strip and the chart. */
function Num({
  i,
  size,
  y,
  fill,
}: {
  readonly i: number;
  readonly size: string;
  readonly y: string;
  readonly fill: string;
}) {
  return (
    <text className={styles.fell} y={y} textAnchor="middle" fontSize={size} fill={fill} stroke="none">
      <tspan>{i}</tspan>
    </text>
  );
}

/** A stop's three looks on the road strip, one shown (round4's strip_marks). */
function StripMark({
  i,
  x,
  stage,
  seal,
}: {
  readonly i: number;
  readonly x: number;
  readonly stage: CardsStage;
  readonly seal: readonly [string, string];
}) {
  const look = lookOf(stage, i);
  const num = (fill: string) => (i === 0 ? null : <Num i={i} size="11" y="4" fill={fill} />);
  return (
    <g transform={`translate(${String(x)} ${String(STRIP.y)})`}>
      <circle
        data-ink="s"
        data-stop={i}
        r="11.8"
        fill="none"
        stroke={RED}
        strokeWidth="1.3"
        style={{ strokeOpacity: 0 }}
      />
      <g data-m="s" data-stop={i} data-look="ahead" style={shown(look === 'ahead')}>
        <circle r="10.5" fill={LAND} stroke={INK} strokeWidth="1.2" />
        {num(INK)}
      </g>
      <g data-m="s" data-stop={i} data-look="now" style={shown(look === 'now')}>
        <circle
          data-glow="s"
          data-stop={i}
          data-r={G.glowStrip}
          r="16.3"
          fill={GOLD}
          style={{ fillOpacity: look === 'now' ? G.glowStrip : 0 }}
        />
        <circle r="10.5" fill={LAND} stroke={GOLD} strokeWidth="2.9" />
        <circle className={styles.stripInk} r="12.4" fill="none" stroke={INK} strokeWidth=".7" />
        <circle
          data-arc="s"
          data-stop={i}
          r="14.7"
          transform="rotate(-90)"
          pathLength={100}
          fill="none"
          stroke={ARC}
          strokeWidth="1.8"
          strokeLinecap="butt"
          strokeDasharray="100 101"
          style={{ strokeDashoffset: i === stage.at ? 100 - 100 * stage.prog : 100 }}
        />
        {num(INK)}
      </g>
      <g data-m="s" data-stop={i} data-look="done" style={shown(look === 'done')}>
        <path d={seal[0]} fill={INK} opacity=".3" />
        <path d={seal[1]} fill={RED} />
        <circle r="7.6" fill="none" stroke="#C35A47" strokeWidth="1" />
        {i === 0 ? (
          <>
            <path d={STRIP_X_ARMS} stroke="#F0C7B4" strokeWidth="1.16" strokeLinecap="round" fill="none" />
            <circle {...STRIP_X_DOT} fill="#F0C7B4" stroke="none" />
          </>
        ) : (
          <Num i={i} size="11" y="4" fill="#F3CDB9" />
        )}
      </g>
    </g>
  );
}

/** A stop's three looks on a card's map, at the chart's scale (map.seal_group, as round4's chart_marks draws it). */
function ChartMark({
  i,
  card,
  stage,
  seal,
}: {
  readonly i: number;
  readonly card: number;
  readonly stage: CardsStage;
  readonly seal: readonly [string, string];
}) {
  const [x, y] = G.stops[i] ?? [0, 0];
  const look = lookOf(stage, i);
  const att = { 'data-in': card, 'data-stop': i };
  const xMark = (scale: string, colour?: string) => (
    <g transform={`scale(${scale})`} {...(colour ? { stroke: colour } : {})}>
      <path d={X_ARMS} strokeWidth="1.5" strokeLinecap="round" />
      <circle {...X_DOT} fill={colour ?? INK} stroke="none" />
    </g>
  );
  const num = (size: string, dy: string) => (i === 0 ? xMark('.9') : <Num i={i} size={size} y={dy} fill={INK} />);
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <circle data-ink="c" {...att} r="13" stroke={RED} strokeWidth="1.6" fill="none" style={{ strokeOpacity: 0 }} />
      <g data-m="c" {...att} data-look="ahead" style={shown(look === 'ahead')}>
        <circle r="11.5" fill={LAND} strokeWidth="1.4" />
        {num('13.5', '4.6')}
      </g>
      <g data-m="c" {...att} data-look="now" style={shown(look === 'now')}>
        <circle
          data-glow="c"
          {...att}
          data-r={G.glowChart}
          r="19"
          fill={GOLD}
          stroke="none"
          style={{ fillOpacity: look === 'now' ? G.glowChart : 0 }}
        />
        <circle r="13" fill={LAND} stroke={GOLD} strokeWidth="3.4" />
        <circle r="15.2" strokeWidth=".8" />
        <circle
          data-arc="c"
          {...att}
          r="17.6"
          transform="rotate(-90)"
          pathLength={100}
          stroke={ARC}
          strokeWidth="2.2"
          strokeLinecap="butt"
          strokeDasharray="100 101"
          style={{ strokeDashoffset: i === stage.at ? 100 - 100 * stage.prog : 100 }}
        />
        {num('14', '4.8')}
      </g>
      <g data-m="c" {...att} data-look="done" style={shown(look === 'done')}>
        <path d={seal[0]} fill={INK} stroke="none" opacity=".3" />
        <path d={seal[1]} fill={RED} stroke="none" />
        <circle r="8.6" stroke="#C35A47" strokeWidth="1.2" />
        {i === 0 ? xMark('.82', '#F0C7B4') : <Num i={i} size="13" y="4.6" fill="#F3CDB9" />}
      </g>
    </g>
  );
}

/** The traveller, the hero's, in his own units (about 400 tall, his toe at the origin). */
function Traveller({ figure }: { readonly figure: readonly SvgNode[] }) {
  return <SvgTree nodes={figure} />;
}

/**
 * The strip's own layout since 2026-12-18 (#758, the founder's: each stop twice the size, easier to tap and to see), in
 * place of the board's (`G.strip`, which the motion's traveller numbers keep). In the board's units, drawn at `scale`
 * px each: discs of 21 units (42 px), 27 units (54 px) apart, so every number is a 44 px target with room between; the
 * ring of the card shown (15.5 + .8) and the glow of the stop now (16.3) stop short of the next disc (27 − 10.5). The
 * first and last stops 24 units in, so that ring keeps 15 px from the screen's edge on a phone, where the strip runs
 * edge to edge. The view is the stops and their names: 318 × 46 units, 636 × 92 px.
 */
const STRIP = { scale: 2, x0: 24, dx: 27, y: 50, w: 318, view: { y: 32, h: 46 } } as const;
/** Each stop's x on the strip, in units. */
const STRIP_XS: readonly number[] = Array.from({ length: 11 }, (_, k) => STRIP.x0 + k * STRIP.dx);
/** The strip's size on the page, px. */
const STRIP_PX = { w: STRIP.w * STRIP.scale, h: STRIP.view.h * STRIP.scale } as const;
/** Where a stop's centre is on the strip, px from its left edge. */
export function stripStopPx(index: number): number {
  return (STRIP_XS[index] ?? 0) * STRIP.scale;
}
/**
 * How far to scroll a strip `view` px wide, holding `content` px, so that `index`'s stop is in the middle: never before
 * the start or past the end, and 0 when the whole strip shows.
 */
export function stripScrollFor(index: number, view: number, content: number): number {
  const max = Math.max(0, content - view);
  return Math.round(Math.min(max, Math.max(0, stripStopPx(index) - view / 2)));
}

/**
 * The road strip under the cards (since 2026-12-17, the founder's): eleven stops and the red road through the sealed
 * ones; the traveller is on the cards alone. Each stop is a button over its mark (`StopButtons`), which turns the
 * carousel to its card. It stands on the page's own ground since 2026-12-18 (#756), with no parchment behind it, so its
 * road, its words and the ring of the card shown carry the classes the dark theme turns light.
 */
function Strip({ stage, art }: { readonly stage: CardsStage; readonly art: JourneyCardsArt }) {
  const xs = STRIP_XS;
  const y = STRIP.y;
  const x0 = xs[0] ?? 0;
  const x9 = xs[9] ?? 0;
  const x10 = xs[10] ?? 0;
  const road = `M${String(x0)} ${String(y)}H${String(x9)}`;
  return (
    <svg
      className={styles.strip}
      viewBox={`0 ${String(STRIP.view.y)} ${String(STRIP.w)} ${String(STRIP.view.h)}`}
      width={STRIP_PX.w}
      height={STRIP_PX.h}
      aria-hidden="true"
      focusable="false"
    >
      <path className={styles.stripInk} d={road} stroke={INK} strokeWidth="1.6" strokeDasharray="4 3.6" opacity=".8" />
      <path
        className={styles.stripInk}
        d={`M${String(x9)} ${String(y)}H${String(x10)}`}
        stroke={INK}
        strokeWidth="2"
        strokeDasharray=".1 5"
        strokeLinecap="round"
        opacity=".6"
      />
      <path
        data-road="s"
        d={road}
        pathLength={1000}
        fill="none"
        stroke={RED}
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeDasharray="1000 1001"
        style={{ strokeDashoffset: stripRoad(stage.at) }}
      />
      <path
        data-ghost=""
        d={road}
        pathLength={1000}
        fill="none"
        stroke={RED}
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeDasharray="1000 1001"
        style={{ strokeDashoffset: stripRoad(stage.at), strokeOpacity: 0 }}
      />
      {xs.map((x, k) => (
        <circle
          key={k}
          className={styles.viewRing}
          data-view={k}
          cx={x}
          cy={y}
          r="15.5"
          fill="none"
          stroke="#161B3D"
          strokeWidth="1.6"
          style={{ opacity: 0 }}
        />
      ))}
      {xs.slice(0, 10).map((x, k) => (
        <StripMark key={k} i={k} x={x} stage={stage} seal={art.stripSeals[k] ?? ['', '']} />
      ))}
      <g transform={`translate(${String(x10)} ${String(y)})`}>
        <circle r="10.5" fill={LAND} stroke={INK} strokeWidth="1.1" strokeDasharray="2 2.4" opacity=".75" />
        <text className={styles.fell} y="4" textAnchor="middle" fontSize="10.1" fill={INK} opacity=".75">
          10
        </text>
      </g>
      {/* The names under the ends at 16 px, not twice the board's 11: the stops are what grew. */}
      <text className={`${styles.fellSc} ${styles.stripWords}`} x={x0 - 10.5} y={y + 24} fontSize="8" fill={INK}>
        Start
      </text>
      <text
        className={`${styles.fell} ${styles.stripWords}`}
        x={x10 + 10.5}
        y={y + 24}
        textAnchor="end"
        fontStyle="italic"
        fontSize="8.4"
        fill={INK}
        opacity=".85"
      >
        in the fog
      </text>
    </svg>
  );
}

/**
 * A button over each stop of the strip, each turning the carousel to its card: the founder asked on 2026-12-17 that the
 * numbers themselves switch the cards. Placed in percent of the strip's size; 44 px targets, the numbers 54 px apart
 * since #758 (28 px and 33 px before).
 */
/** The stops' line, in percent of the strip's height. */
const BUTTON_TOP = `${(((STRIP.y - STRIP.view.y) / STRIP.view.h) * 100).toFixed(3)}%`;

function StopButtons({
  stops,
  viewing,
  onPick,
}: {
  readonly stops: readonly JourneyStop[];
  readonly viewing: number;
  readonly onPick: (index: number) => void;
}) {
  return (
    <div className={styles.stopButtons}>
      {stops.map((stop) => {
        const x = STRIP_XS[stop.index] ?? 0;
        return (
          <button
            key={stop.index}
            type="button"
            className={styles.stopButton}
            style={{ left: `${((x / STRIP.w) * 100).toFixed(3)}%`, top: BUTTON_TOP }}
            aria-label={`${stop.label}: ${stop.short}, ${CHIP_WORDS[chipFor(stop)]}`}
            aria-current={stop.index === viewing ? 'true' : undefined}
            data-stop-button={stop.index}
            onClick={() => onPick(stop.index)}
          />
        );
      })}
    </div>
  );
}

/** A card's page of the chart: its window on the map, sliding when the card goes to a side, and the traveller on it. */
function CardMap({
  j,
  stage,
  art,
  card,
  draw,
  figure,
  prefix,
  traveller,
}: {
  readonly j: number;
  readonly stage: CardsStage;
  readonly art: JourneyCardsArt;
  readonly card: JourneyCardArt;
  readonly draw: CardDrawing;
  readonly figure: readonly SvgNode[];
  readonly prefix: string;
  readonly traveller: boolean;
}) {
  const L = lean(j, stage.at);
  const u = G.unit;
  const left = card.x0 - G.extraL;
  const edgeId = `${prefix}c${String(j)}-edge`;
  const landId = `${prefix}c${String(j)}-land`;
  const [sx, sy] = G.stops[j] ?? [0, 0];
  const [bx, by, bw, bh] = G.travBox;
  const done = (i: number) => stage.done.has(i);
  return (
    <div data-shift={j} className={styles.shift} style={{ transform: L.shift }}>
      <svg
        className={styles.mapSvg}
        viewBox={`${String(left)} ${String(card.y0)} ${String(G.viewW)} 122`}
        width={(G.viewW * u).toFixed(1)}
        height={G.winH}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          {draw.edge && (
            <clipPath id={edgeId}>
              <path d={draw.edge} />
            </clipPath>
          )}
          {draw.land && (
            <clipPath id={landId}>
              <path d={draw.land} />
            </clipPath>
          )}
        </defs>
        <SvgTree nodes={draw.pre} />
        <g clipPath={draw.edge ? `url(#${edgeId})` : undefined}>
          <rect width="1200" height="800" fill="#E3C68E" />
          <g clipPath={`url(#${prefix}inner)`} stroke={INK} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <SvgTree nodes={draw.a} />
            {card.washes.length > 0 && draw.land && (
              <g clipPath={`url(#${landId})`}>
                <g filter={`url(#${prefix}wash)`} className={styles.multiply} stroke="none">
                  {card.washes.map((w) => (
                    <path
                      key={w.stop}
                      data-wash={w.stop}
                      data-in={j}
                      d={w.d}
                      fill={w.fill}
                      stroke={w.fill}
                      strokeWidth="14"
                      style={{
                        fillOpacity: done(w.stop) ? G.washFill : 0,
                        strokeOpacity: done(w.stop) ? G.washStroke : 0,
                      }}
                    />
                  ))}
                </g>
              </g>
            )}
            <SvgTree nodes={draw.b} />
            {draw.d8.length > 0 && (
              <g data-d8="" data-in={j} style={shown(done(8))}>
                <SvgTree nodes={draw.d8} />
              </g>
            )}
            <path
              data-road="c"
              data-in={j}
              d={art.route}
              pathLength={1000}
              stroke={RED}
              strokeWidth="3.6"
              strokeDasharray="1000 1001"
              style={{ strokeDashoffset: cardRoad(stage.at) }}
            />
            {card.stops.map((i) => (
              <ChartMark key={i} i={i} card={j} stage={stage} seal={art.chartSeals[i] ?? ['', '']} />
            ))}
            <SvgTree nodes={draw.c1} />
          </g>
          <SvgTree nodes={draw.c2} />
        </g>
      </svg>
      {j < CARD_COUNT - 1 && (
        <svg
          data-trav="c"
          data-in={j}
          className={styles.trav}
          viewBox={`${String(sx + bx)} ${String(sy + by)} ${String(bw)} ${String(bh)}`}
          width={(bw * u).toFixed(2)}
          height={(bh * u).toFixed(2)}
          aria-hidden="true"
          focusable="false"
          style={{
            left: `${((sx + bx - left) * u).toFixed(2)}px`,
            top: `${((sy + by - card.y0) * u).toFixed(2)}px`,
            opacity: j === stage.at ? 1 : 0,
            transform: 'translate(0px, 0px)',
          }}
        >
          {traveller && (
            <g transform={`translate(${String(sx)} ${String(sy)})`}>
              <ellipse cx="-20" cy="2" rx="13" ry="3.4" fill={INK} opacity=".3" />
              <g transform="translate(-20 -.6) scale(.18)">
                <Traveller figure={figure} />
              </g>
            </g>
          )}
        </svg>
      )}
    </div>
  );
}

/** One card: a leaning page of parchment with its map, its stop's chip, title and line, and the side cards' text. */
function Card({
  stop,
  stage,
  art,
  draw,
  figure,
  prefix,
  traveller,
  active,
  current,
  onLinkClick,
}: {
  readonly stop: JourneyStop;
  readonly stage: CardsStage;
  readonly art: JourneyCardsArt;
  readonly draw: CardDrawing;
  readonly figure: readonly SvgNode[];
  readonly prefix: string;
  readonly traveller: boolean;
  readonly active: boolean;
  readonly current: boolean;
  readonly onLinkClick: (e: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const j = stop.index;
  const card = art.cards[j];
  if (!card) return null;
  const L = lean(j, stage.at);
  const two = titleLines(stop.title) === 2;
  const height = two ? G.cardH2 : G.cardH;
  const torn = card.torn[two ? 1 : 0];
  const looks: ChipLook[] = j === CARD_COUNT - 1 ? ['closed'] : ['done', 'now', 'ahead'];
  const drawn = chipOf(stage, j);
  const real = chipFor(stop);
  const title = stop.href ? (
    <Link href={stop.href} className={styles.titleLink} tabIndex={active ? 0 : -1} onClick={onLinkClick}>
      {stop.title}
    </Link>
  ) : (
    stop.title
  );
  return (
    <li
      data-card={j}
      className={styles.card}
      tabIndex={active ? 0 : -1}
      aria-current={current ? 'step' : undefined}
      style={{
        left: `calc(50cqw + ${String(G.pitch * j - G.cardW / 2)}px)`,
        height: `${String(height)}px`,
        transform: L.t,
        opacity: L.op,
        zIndex: L.z,
      }}
    >
      <svg
        data-lift={j}
        className={styles.lift}
        width={G.cardW}
        height={height}
        aria-hidden="true"
        focusable="false"
        style={{ opacity: L.lift }}
      >
        <path d={torn} transform="translate(0 7)" fill="rgba(61,41,24,.34)" filter={`url(#${prefix}lift)`} />
      </svg>
      <div className={styles.sheet}>
        <article className={styles.page} style={{ clipPath: `path('${torn}')` }}>
          <svg className={styles.paper} aria-hidden="true" focusable="false">
            <rect width="100%" height="100%" filter={`url(#${prefix}paper-card${String(j)})`} opacity=".6" />
          </svg>
          <div className={styles.window}>
            <CardMap
              j={j}
              stage={stage}
              art={art}
              card={card}
              draw={draw}
              figure={figure}
              prefix={prefix}
              traveller={traveller}
            />
          </div>
          <div
            data-text="big"
            data-in={j}
            className={two ? `${styles.big} ${styles.bigTwo}` : styles.big}
            style={{ opacity: L.big }}
          >
            <div className={styles.head}>
              <span className={styles.label}>{stop.label}</span>
              <span className={styles.chips}>
                {looks.map((look) => (
                  <span
                    key={look}
                    data-chip={look}
                    data-in={j}
                    className={styles.chipSlot}
                    aria-hidden={look === real ? undefined : 'true'}
                    style={{ opacity: look === drawn ? 1 : 0, transform: 'scale(1)' }}
                  >
                    <span className={`${styles.chip ?? ''} ${CHIP_CLASS[look] ?? ''}`}>
                      {look === 'now' && <span className={styles.chipDot} aria-hidden="true" />}
                      {CHIP_WORDS[look]}
                    </span>
                  </span>
                ))}
              </span>
            </div>
            <span className={styles.title}>{title}</span>
            <span className={styles.detail}>{stop.detail ?? ' '}</span>
          </div>
          {(['before', 'after'] as const).map((which) => (
            <div
              key={which}
              data-text={which}
              data-in={j}
              className={which === 'after' ? `${styles.side} ${styles.sideAfter}` : styles.side}
              aria-hidden="true"
              style={{ opacity: L[which] }}
            >
              <span className={styles.sideLabel}>{stop.label}</span>
              <span className={styles.sideTitle}>{stop.short}</span>
              <span className={styles.sideWords}>
                {looks.map((look) => (
                  <span key={look} data-side={look} data-in={j} style={{ opacity: look === drawn ? 1 : 0 }}>
                    {SIDE_WORDS[look]}
                  </span>
                ))}
              </span>
            </div>
          ))}
        </article>
      </div>
    </li>
  );
}

/**
 * Marks the sides of the sliding strip that have stops beyond them (`data-more-start`, `data-more-end`), which its CSS
 * fades: none when the whole strip shows.
 */
function markRoadEdges(road: HTMLElement): void {
  const max = road.scrollWidth - road.clientWidth;
  road.toggleAttribute('data-more-start', max > 1 && road.scrollLeft > 1);
  road.toggleAttribute('data-more-end', max > 1 && road.scrollLeft < max - 1);
}

/**
 * The pocket atlas (M3), on every screen since the founder chose it for computers too (2026-12-14): the title *Your
 * journey*, the carousel of eleven leaning cards (swipe, drag, click a side card, or the arrow keys), the road strip
 * under them, whose numbers turn the cards, and the note's one button. It draws `from` (else `map.position`) first, on the server too, then moves to
 * `map.position` on mount: the whole step forward, or a 240 ms cross-fade back and for less motion. `onSettled` is called once the map shows where the person
 * is. Needs `JOURNEY_FONT_CLASSES` (`journey-fonts.ts`) on an ancestor, and the art from the server: under
 * `WithJourneyCardsArt`, or as `art`.
 */
export function JourneyCards({ art, ...view }: JourneyCardsProps) {
  const provided = useContext(ArtContext);
  const given = art ?? provided;
  if (!given)
    throw new Error('JourneyCards has no art: mount it under WithJourneyCardsArt (journey-cards-server.tsx).');
  return <Atlas {...view} art={given} />;
}

function Atlas({ map, from, direction, onSettled, art }: JourneyViewProps & { readonly art: JourneyCardsArt }) {
  // Ids unique in the document, which may hold another journey (the chart's ids start with `jc-`).
  const prefix = `jcard${useId().replace(/[^A-Za-z0-9]/g, '')}-`;
  // What the first render draws; after mount the motion owns every style it animates, so later renders keep this.
  const [initial] = useState(() => stageOf(from ?? map.position));
  const [active, setActive] = useState(initial.at);
  const rootRef = useRef<HTMLElement>(null);
  const roadRef = useRef<HTMLDivElement>(null);
  const roadMovedRef = useRef(false);
  const engineRef = useRef<CardsMotion | null>(null);
  const shownRef = useRef<CardsStage>(initial);
  const firstRef = useRef(true);
  const settledRef = useRef<string | null>(null);
  const onSettledRef = useRef(onSettled);
  const targetKey = positionKey(map.position);
  const move = useRef({ from, direction });

  useLayoutEffect(() => {
    onSettledRef.current = onSettled;
  });

  const defs = useMemo(() => readyArt(art.defs, prefix), [art, prefix]);
  const figure = useMemo(() => readyArt(art.figure, prefix), [art, prefix]);
  const drawings = useMemo(() => art.cards.map((card) => drawing(card, prefix)), [art, prefix]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const media = (query: string) => (typeof window.matchMedia === 'function' ? window.matchMedia(query) : null);
    const reduced = media(REDUCED_MOTION_QUERY);
    const key = targetKey;
    const engine = new CardsMotion(root, {
      reduced: () => reduced?.matches ?? false,
      // The atlas is the map on every screen since 2026-12-14 (the founder's choice): it is always the one shown.
      shown: () => true,
      onView: setActive,
      onSettle: (stage) => {
        shownRef.current = stage;
        firstRef.current = false;
        if (settledRef.current === key) return;
        settledRef.current = key;
        onSettledRef.current?.();
      },
    });
    engineRef.current = engine;
    engine.init(shownRef.current);
    const target = parsePosition(key);
    if (!target) return () => engine.destroy();
    const to = stageOf(target);
    const { from: was, direction: way } = move.current;
    if (firstRef.current && was && !samePosition(was, target))
      engine.go(to, way === 'back' || reduced?.matches ? 'fade' : 'forward');
    else engine.jumpTo(to);

    const onVisibility = () => engine.visibility(document.hidden);
    const onReduced = () => engine.reducedChanged();
    document.addEventListener('visibilitychange', onVisibility);
    reduced?.addEventListener('change', onReduced);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      reduced?.removeEventListener('change', onReduced);
      engine.destroy();
      engineRef.current = null;
    };
  }, [targetKey]);

  // The strip follows the card shown (#758): where the page is narrower than the strip (a phone), its stop comes to the
  // middle, at once on the first render and smoothly after, unless the person asked for less motion.
  useLayoutEffect(() => {
    const road = roadRef.current;
    if (!road) return;
    const left = stripScrollFor(active, road.clientWidth, road.scrollWidth);
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const smooth = roadMovedRef.current && !reduced;
    roadMovedRef.current = true;
    if (typeof road.scrollTo === 'function') road.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
    else road.scrollLeft = left;
    markRoadEdges(road);
  }, [active]);

  useEffect(() => {
    const onResize = () => {
      const road = roadRef.current;
      if (!road) return;
      road.scrollLeft = stripScrollFor(active, road.clientWidth, road.scrollWidth);
      markRoadEdges(road);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active]);

  const focusCard = useCallback((j: number) => {
    const card = rootRef.current?.querySelector<HTMLElement>(`[data-card="${String(j)}"]`);
    card?.focus({ preventScroll: true });
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    const keys: Readonly<Record<string, (c: number) => number>> = {
      ArrowRight: (c) => c + 1,
      ArrowLeft: (c) => c - 1,
      Home: () => 0,
      End: () => CARD_COUNT - 1,
    };
    const next = keys[e.key];
    if (!next || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const j = Math.max(0, Math.min(CARD_COUNT - 1, next(engine.centre())));
    engine.scrollToCard(j);
    setActive(j);
    focusCard(j);
  };

  const onLinkClick = (e: MouseEvent<HTMLAnchorElement>) => {
    engineRef.current?.click(e.nativeEvent);
  };
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!e.defaultPrevented) engineRef.current?.click(e.nativeEvent);
  };

  const at = map.position.at;
  const here = map.stops[at];
  const whereWords = at === 0 ? 'you are at the start' : `you are at stop ${String(at)}, ${here?.short ?? ''}`;
  const travellers = new Set([initial.at, at]);
  const note = map.note;
  const action: ReactNode = note.action ? (
    <ButtonLink
      href={note.action.href}
      appearance="primary"
      size="large"
      className={styles.cta}
      icon={<SkyIcon name="sun-mark" size={18} style={{ color: GOLD }} />}
    >
      {note.action.label}
    </ButtonLink>
  ) : (
    <p className={styles.soon}>{note.soon}</p>
  );

  return (
    <section ref={rootRef} className={styles.root} aria-labelledby={`${prefix}title`}>
      <h2 id={`${prefix}title`} className={styles.srOnly}>
        Your stops
      </h2>
      <svg className={styles.defs} width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          <SvgTree nodes={defs} />
        </defs>
      </svg>
      <p className={styles.srOnly}>
        {`${String(map.behind)} of ${String(JOURNEY_ROAD_STOPS)} stops behind you; ${whereWords}.`}
      </p>
      {/* Above the cards since 2026-12-18 (#756, the founder's): the page's h1 says it to assistive technology. */}
      <p className={styles.atlasTitle} data-atlas-title="" aria-hidden="true">
        Your journey
      </p>
      <div
        data-scroller=""
        className={styles.scroller}
        role="region"
        aria-roledescription="carousel"
        aria-label="Your stops, one page of the map each. Swipe, or use the arrow keys."
        onScroll={() => engineRef.current?.onScroll()}
        onPointerDown={(e) => engineRef.current?.pointerDown(e.nativeEvent)}
        onPointerMove={(e) => engineRef.current?.pointerMove(e.nativeEvent)}
        onPointerUp={(e) => engineRef.current?.pointerUp(e.nativeEvent)}
        onPointerCancel={(e) => engineRef.current?.pointerUp(e.nativeEvent)}
        onWheel={() => engineRef.current?.wheel()}
        onClick={onClick}
        onKeyDown={onKeyDown}
        style={{ scrollSnapType: 'none' }}
      >
        <div
          data-track=""
          className={styles.track}
          style={{ transform: `translateX(${String(-initial.at * G.pitch)}px)` }}
        >
          <div className={styles.lead} />
          {map.stops.map((stop) => (
            <div key={stop.index} className={styles.snap} />
          ))}
          <div className={styles.lead} />
          <ul className={styles.list} aria-label="Your stops">
            {map.stops.map((stop) => {
              const draw = drawings[stop.index];
              return draw ? (
                <Card
                  key={stop.index}
                  stop={stop}
                  stage={initial}
                  art={art}
                  draw={draw}
                  figure={figure}
                  prefix={prefix}
                  traveller={travellers.has(stop.index)}
                  active={stop.index === active}
                  current={stop.index === at}
                  onLinkClick={onLinkClick}
                />
              ) : null;
            })}
          </ul>
        </div>
      </div>
      <div
        ref={roadRef}
        className={styles.road}
        data-road-strip=""
        style={{ '--journey-strip-w': `${String(STRIP_PX.w)}px` } as CSSProperties}
        onScroll={(e) => markRoadEdges(e.currentTarget)}
      >
        <div className={styles.stripBox}>
          <Strip stage={initial} art={art} />
          <StopButtons
            stops={map.stops}
            viewing={active}
            onPick={(index) => {
              engineRef.current?.scrollToCard(index);
              setActive(index);
            }}
          />
        </div>
      </div>
      <div className={styles.note}>
        <h3 className={styles.srOnly}>{`${note.eyebrow}: ${note.title}`}</h3>
        {action}
        <p className={styles.noteText}>{note.text}</p>
      </div>
    </section>
  );
}
