'use client';
// Your journey on a computer (#736): D3, the archipelago, the antique sea chart the founder approved on 2026-12-14.
// Eleven islands, one a stop; the traveller waits on the quay of the next one, his ship moored by it, a "You are here"
// banderole over him; each stop done wears a red wax seal, its region's wash and a flag; the red course runs behind
// him; content help waits in the fog. A note pinned on the sea says where he is and holds the one button; a counter says
// how many stops are behind. The still art arrives from the server (`journey-chart-layers.ts`); this component draws the
// marks that change, at `from` first (so nothing flashes), then plays the move to where the person is
// (`journey-chart-motion.ts`, round4/MOTION.md) with the Web Animations API on its own parts, and writes the end into
// the page so the settled chart is the last frame. A person who asked for less motion gets a 240 ms cross-fade.
import {
  type CSSProperties,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { SvgTree } from '@/modules/landing/ui/svg-tree';
import { ButtonLink } from '@/shared/ui/links';
import { SkyIcon } from '@/shared/ui/sky-icon';
import {
  JOURNEY_ROAD_STOPS,
  type JourneyMap,
  type JourneyNote,
  type JourneyPosition,
  LAST_OPEN_STOP,
} from '../domain/journey-map';
import { CHART_GEOMETRY, CHART_MARKS } from './journey-chart-marks';
import {
  CHART_STOPS,
  type ChartPosition,
  type MotionHandle,
  type PartStyle,
  chartCourse,
  chartLook,
  chartParts,
  clothOn,
  commitLook,
  isBackwards,
  planFade,
  planIdle,
  planStep,
  playSpecs,
} from './journey-chart-motion';
import s from './journey-chart.module.css';
import { JOURNEY_WIDE_QUERY, type JourneyViewProps, REDUCED_MOTION_QUERY } from './journey-view';

/**
 * The chart's still layers as rendered React nodes, made on the server by `journeyChartLayers()`
 * (`journey-chart-layers.ts`). `washes` has one node per stop, 0 to 9. `idPrefix` is the prefix every id inside starts
 * with.
 */
export interface JourneyChartArt {
  readonly idPrefix: string;
  readonly under: ReactNode;
  readonly washes: readonly ReactNode[];
  readonly over: ReactNode;
  readonly fog: ReactNode;
  readonly labels: ReactNode;
  readonly paper: ReactNode;
  readonly figure: ReactNode;
  readonly hull: ReactNode;
}

const ChartArt = createContext<JourneyChartArt | null>(null);

/**
 * Hands the still layers to every `JourneyChart` under it. Mounted by `WithJourneyChartArt` on the server, so the
 * layers travel in the page's HTML and payload and never in a JavaScript chunk.
 */
export function JourneyChartArtProvider({
  art,
  children,
}: {
  readonly art: JourneyChartArt;
  readonly children: ReactNode;
}) {
  return <ChartArt value={art}>{children}</ChartArt>;
}

/** The chart's props: the layout's (`JourneyViewProps`), its still art from the server, and an optional heading. */
export interface JourneyChartProps extends JourneyViewProps {
  /** The still layers; when left out, those of the nearest `WithJourneyChartArt` (`journey-chart-layers.ts`). */
  readonly art?: JourneyChartArt;
  /**
   * The page's title and lead, set beside the counter as the board sets them (the counter sits at the row's end, on
   * the lead's last line). Without it the counter stands alone above the chart, at its right.
   */
  readonly heading?: ReactNode;
  /**
   * The map alone, without the counter above it and the note under it: the whole map's window (`journey-whole-map.tsx`),
   * whose page already says both.
   */
  readonly mapOnly?: boolean;
}

/** `position` as the chart draws it: `at` within 0 to 9, the seals of 0 to 9 once each and in order, progress 0 to 1. */
export function chartPositionOf(position: JourneyPosition): ChartPosition {
  const at = Number.isFinite(position.at) ? Math.min(LAST_OPEN_STOP, Math.max(0, Math.round(position.at))) : 0;
  const done = [...new Set(position.done.filter((i) => Number.isInteger(i) && i >= 0 && i <= LAST_OPEN_STOP))].sort(
    (a, b) => a - b,
  );
  const p = position.progress;
  const frac = p === null || !Number.isFinite(p) ? 0 : Math.min(1, Math.max(0, p));
  return { at, done, frac };
}

/** A position's key: the same key, the same drawing. */
export function chartKey(position: ChartPosition): string {
  return `${String(position.at)}|${position.done.join(',')}|${String(position.frac)}`;
}

function positionOfKey(key: string): ChartPosition {
  const [at = '0', done = '', frac = '0'] = key.split('|');
  return { at: Number(at), done: done ? done.split(',').map(Number) : [], frac: Number(frac) };
}

/**
 * What the chart says to a screen reader, from where the person really is (`map.position`, not where the move starts):
 * *Your journey: 2 of 10 stops behind you; you are at stop 3, Values*.
 */
export function chartLabel(map: JourneyMap): string {
  const behind = `Your journey: ${String(map.behind)} of ${String(JOURNEY_ROAD_STOPS)} stops behind you`;
  if (map.complete) return `${behind}; your brand book is ready, and content help opens next`;
  const { at, progress } = map.position;
  const stop = map.stops[at];
  if (at === 0) return `${behind}; you are at the start, ${stop?.title ?? 'your goal and consent'}`;
  const detail = progress !== null && stop?.detail ? `, ${stop.detail}` : '';
  return `${behind}; you are at stop ${String(at)}, ${stop?.short ?? ''}${detail}`;
}

/** The words of the note where the traveller was (`position`), from the map's stops: what the old card says as it lifts. */
export function noteOfPosition(
  map: JourneyMap,
  position: ChartPosition,
  inProgress: boolean,
): Pick<JourneyNote, 'eyebrow' | 'title' | 'text'> {
  const { at } = position;
  const stop = map.stops[at];
  if (at === LAST_OPEN_STOP && position.done.includes(at))
    return {
      eyebrow: `Stop ${String(at)} of ${String(JOURNEY_ROAD_STOPS)} · the road so far`,
      title: 'Your brand book is ready',
      text: stop?.detail ?? '',
    };
  return {
    eyebrow:
      at === 0
        ? 'The start'
        : `Stop ${String(at)} of ${String(JOURNEY_ROAD_STOPS)}${inProgress ? ' · in progress' : ''}`,
    title: stop?.title ?? '',
    text: stop?.detail ?? '',
  };
}

/** A part's look as React's inline style. */
function css(style: PartStyle | undefined): CSSProperties {
  const out: CSSProperties = {};
  if (!style) return out;
  if (style.opacity) out.opacity = style.opacity;
  if (style.transform) out.transform = style.transform;
  if (style['stroke-dashoffset']) out.strokeDashoffset = style['stroke-dashoffset'];
  if (style.visibility === 'hidden') out.visibility = 'hidden';
  return out;
}

const W = CHART_GEOMETRY.width;
const H = CHART_GEOMETRY.height;
const VIEW = `0 0 ${String(W)} ${String(H)}`;
const INK = '#3D2918';

/** The translate-and-scale of a mark placed at `[x, y]`. */
function place([x, y]: readonly [number, number], k: number): string {
  return `translate(${String(x)} ${String(y)}) scale(${String(k)})`;
}

/** The note's one button as the board draws it, a real link; or, on the old card, its picture. */
function NoteButton({ label, href }: { readonly label: string; readonly href: string | null }) {
  const sun = <SkyIcon name="sun-mark" size={18} style={{ color: '#FDB022' }} />;
  if (href === null)
    return (
      <span className={s.button}>
        {sun}
        {label}
      </span>
    );
  return (
    <ButtonLink href={href} appearance="primary" size="large" icon={sun} className={s.button}>
      {label}
    </ButtonLink>
  );
}

interface NoteCardProps {
  readonly side: 'from' | 'to';
  readonly eyebrow: string;
  readonly title: string;
  readonly text: string;
  readonly action: JourneyNote['action'];
  readonly soon: string | null;
  readonly look: ReadonlyMap<string, PartStyle>;
}

/** The pinned note: chip and eyebrow, title, text, and the button (or the *soon* line). The old card is a picture only. */
function NoteCard({ side, eyebrow, title, text, action, soon, look }: NoteCardProps) {
  const old = side === 'from';
  return (
    <div
      className={s.note}
      data-part={`note-${side}`}
      style={css(look.get(`note-${side}`))}
      aria-hidden={old ? true : undefined}
      inert={old ? true : undefined}
    >
      <span className={s.lift} data-part={`lift-${side}`} aria-hidden="true" style={css(look.get(`lift-${side}`))} />
      <span className={s.pin} data-part={`pin-${side}`} aria-hidden="true" />
      <div className={s.body} data-part={`body-${side}`}>
        <div className={s.row}>
          <span className={s.chip}>
            <span className={s.dot} aria-hidden="true" />
            You are here
          </span>
          <span className={s.eyebrow}>{eyebrow}</span>
        </div>
        {old ? <p className={s.title}>{title}</p> : <h2 className={s.title}>{title}</h2>}
        <p className={s.text}>{text}</p>
        {action ? (
          <NoteButton label={action.label} href={old ? null : action.href} />
        ) : (
          soon && <p className={s.soon}>{soon}</p>
        )}
      </div>
    </div>
  );
}

/**
 * Your journey's chart on a computer. Draws `from` (or `map.position`) first, on the server and in the first frame; on
 * mount, plays the move to `map.position` (forward: the whole step; back, or with less motion asked: a 240 ms
 * cross-fade), jumping to its end at once when the chart isn't the layout on screen (narrower than
 * `JOURNEY_WIDE_QUERY`), while the page is hidden it waits, and a focus inside it ends the move. `onSettled` is called
 * once per position it settles at. After a settle, idle life plays once, at most 5 s. `from` is read at mount only.
 */
export function JourneyChart({
  map,
  from,
  direction,
  onSettled,
  art: given,
  heading,
  mapOnly = false,
}: JourneyChartProps) {
  const provided = useContext(ChartArt);
  const art = given ?? provided;
  if (!art) throw new Error('JourneyChart draws its still art from the server: mount it inside <WithJourneyChartArt>.');
  const rootRef = useRef<HTMLDivElement>(null);
  const [first] = useState(() => {
    const start = chartPositionOf(from ?? map.position);
    const target = chartPositionOf(map.position);
    return {
      start,
      direction: from ? direction : null,
      // Every move swaps the note, as the board's does, even on the same stop (its progress or its words changed).
      note: chartKey(start) === chartKey(target) ? null : noteOfPosition(map, start, (from?.progress ?? null) !== null),
    };
  });
  const target = chartPositionOf(map.position);
  const targetKey = chartKey(target);
  const shownRef = useRef<ChartPosition>(first.start);
  const settledRef = useRef<string | null>(null);
  const onSettledRef = useRef(onSettled);
  const finishRef = useRef<(() => void) | null>(null);
  const fogRef = useRef(0);

  useEffect(() => {
    onSettledRef.current = onSettled;
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const to = positionOfKey(targetKey);
    const from = shownRef.current;
    const parts = chartParts(root);
    const fog = parts.get('fog')?.[0];
    const query = (q: string) => (typeof window.matchMedia === 'function' ? window.matchMedia(q) : null);
    const wide = query(JOURNEY_WIDE_QUERY);
    const reduced = query(REDUCED_MOTION_QUERY);
    const isWide = () => wide?.matches ?? true;
    const isReduced = () => reduced?.matches ?? false;
    // A browser without the Web Animations API (none the site supports) gets the end at once, as a narrow screen does.
    const canMove = typeof root.animate === 'function';
    let step: MotionHandle | null = null;
    let idle: MotionHandle | null = null;
    let waiting = false;
    let live = true;

    const moving = (on: boolean) => {
      // While something moves nothing gets a compositor layer of its own, so the first and last frames are painted as
      // the settled chart is (the board's finding: promoted marks blurred the ink).
      if (on) root.style.setProperty('will-change', 'contents');
      else root.style.removeProperty('will-change');
    };
    const report = () => {
      if (settledRef.current === chartKey(to)) return;
      settledRef.current = chartKey(to);
      onSettledRef.current?.();
    };
    const fogAt = (x: number) => fog?.style.setProperty('transform', `translateX(${x.toFixed(2)}px)`);
    const stopIdle = () => {
      if (!idle) return;
      if (fog) {
        const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(fog).transform);
        const x = m ? Number(m[1]?.split(',')[4] ?? fogRef.current) : fogRef.current;
        fogRef.current = Number.isFinite(x) ? x : fogRef.current;
        fogAt(fogRef.current);
      }
      idle.cancel();
      idle = null;
      moving(false);
    };
    const startIdle = () => {
      if (!canMove || !isWide() || isReduced() || idle) return;
      const plan = planIdle(to, fogRef.current);
      const handle = playSpecs(parts, plan.specs, 'journey-idle');
      idle = handle;
      moving(true);
      if (document.hidden) handle.pause();
      void handle.finished.then((done) => {
        if (!live || !done || idle !== handle) return;
        fogRef.current = plan.fogTo;
        fogAt(plan.fogTo);
        handle.cancel();
        idle = null;
        moving(false);
      });
    };
    const settle = () => {
      waiting = false;
      commitLook(parts, chartLook(to, 'to'));
      root.setAttribute('data-cloth', clothOn(to) ? '1' : '0');
      shownRef.current = to;
      step?.cancel();
      step = null;
      moving(false);
      report();
      startIdle();
    };
    const begin = () => {
      waiting = false;
      const swap = first.note !== null && chartKey(from) === chartKey(first.start);
      const fade = isReduced() || first.direction === 'back' || isBackwards(from, to);
      const plan = fade ? planFade(from, to, swap) : planStep(from, to, swap);
      stopIdle();
      moving(true);
      const handle = playSpecs(parts, plan.specs, 'journey-step');
      step = handle;
      void handle.finished.then((done) => {
        if (live && done && step === handle) settle();
      });
    };
    const finishNow = () => {
      if (step || waiting) settle();
    };
    finishRef.current = finishNow;

    if (chartKey(from) === chartKey(to)) settle();
    else if (!isWide() || !canMove) settle();
    else if (document.hidden) waiting = true;
    else begin();

    const onVisibility = () => {
      if (document.hidden) {
        step?.pause();
        idle?.pause();
      } else if (waiting) begin();
      else {
        step?.play();
        idle?.play();
      }
    };
    const onChange = () => {
      if (isReduced() || !isWide()) {
        finishNow();
        stopIdle();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    reduced?.addEventListener('change', onChange);
    wide?.addEventListener('change', onChange);
    return () => {
      live = false;
      finishRef.current = null;
      document.removeEventListener('visibilitychange', onVisibility);
      reduced?.removeEventListener('change', onChange);
      wide?.removeEventListener('change', onChange);
      step?.cancel();
      stopIdle();
      moving(false);
    };
  }, [targetKey, first]);

  const look = chartLook(first.start, first.note ? 'from' : 'to');
  const sealsLook = (part: string, k: number) => css(look.get(`${part}:${String(k)}`));
  const length = chartCourse().length.toFixed(2);
  const countStyle = (n: number) => css(look.get(`count:${String(n)}`));
  const note = map.note;

  return (
    <div
      ref={rootRef}
      className={s.chart}
      data-journey-chart=""
      data-map-only={mapOnly ? '' : undefined}
      data-cloth={clothOn(first.start) ? '1' : '0'}
      onFocus={() => finishRef.current?.()}
    >
      <div className={s.head}>
        {heading !== undefined && <div className={s.heading}>{heading}</div>}
        <p className={s.counter}>
          <strong>
            <span className={s.digits} aria-hidden="true">
              {Array.from({ length: JOURNEY_ROAD_STOPS + 1 }, (_, n) => (
                <span key={n} className={s.digit} data-part="count" data-stop={n} style={countStyle(n)}>
                  {n}
                </span>
              ))}
            </span>
            <span aria-hidden="true"> of {JOURNEY_ROAD_STOPS} stops behind you</span>
            <span className={s.srOnly}>
              {map.behind} of {JOURNEY_ROAD_STOPS} stops behind you
            </span>
          </strong>
        </p>
      </div>
      <div className={s.stage}>
        <div className={s.map}>
          <svg className={s.base} viewBox={VIEW} role="img" aria-label={chartLabel(map)}>
            {art.under}
            {art.washes.map((wash, k) => (
              <g key={k} className={s.wash} data-part="wash" data-stop={k} style={sealsLook('wash', k)}>
                {wash}
              </g>
            ))}
            {art.over}
          </svg>
          <svg className={s.layer} viewBox={VIEW} aria-hidden="true" focusable="false" data-part="fog">
            {art.fog}
          </svg>
          <svg className={s.layer} viewBox={VIEW} aria-hidden="true" focusable="false">
            <g stroke={INK} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path
                data-part="red"
                d={CHART_MARKS.courseD}
                pathLength={Number(length)}
                stroke={CHART_MARKS.red.stroke}
                strokeWidth={CHART_MARKS.red.strokeWidth}
                strokeLinecap="butt"
                strokeDasharray={`${length} ${length}`}
                style={css(look.get('red'))}
              />
              <g data-part="ship" style={css(look.get('ship'))}>
                <g data-part="wake" style={css(look.get('wake'))}>
                  <SvgTree nodes={CHART_MARKS.wake} />
                </g>
                <g>{art.hull}</g>
              </g>
              {CHART_MARKS.flags.map((at, k) => (
                <g key={k} transform={place(at, CHART_MARKS.flagK)}>
                  <g data-part="flag" data-stop={k} style={sealsLook('flag', k)}>
                    <SvgTree nodes={CHART_MARKS.flag} />
                  </g>
                </g>
              ))}
              {CHART_MARKS.seals.slice(0, CHART_STOPS).map((seal, k) => (
                <g key={k} transform={place(seal.at, CHART_MARKS.sealK)}>
                  <g data-part="ahead" data-stop={k} style={sealsLook('ahead', k)}>
                    <SvgTree nodes={seal.ahead} />
                  </g>
                  <g data-part="now" data-stop={k} style={sealsLook('now', k)}>
                    <circle
                      data-part="glow"
                      data-stop={k}
                      r={CHART_MARKS.glow.r}
                      fill={CHART_MARKS.glow.fill}
                      fillOpacity={CHART_MARKS.glow.fillOpacity}
                      stroke="none"
                      style={sealsLook('glow', k)}
                    />
                    <SvgTree nodes={seal.ring} />
                    <circle
                      data-part="arc"
                      data-stop={k}
                      r={CHART_MARKS.arc.r}
                      stroke={CHART_MARKS.arc.stroke}
                      strokeWidth={CHART_MARKS.arc.strokeWidth}
                      strokeLinecap="butt"
                      transform="rotate(-90)"
                      strokeDasharray={`${String(CHART_GEOMETRY.arcLength)} ${String(CHART_GEOMETRY.arcLength)}`}
                      style={sealsLook('arc', k)}
                    />
                    <SvgTree nodes={seal.mark} />
                  </g>
                  <g data-part="done" data-stop={k} style={sealsLook('done', k)}>
                    <SvgTree nodes={seal.done} />
                  </g>
                  <circle
                    data-part="ink"
                    data-stop={k}
                    r={CHART_MARKS.ink.r}
                    stroke={CHART_MARKS.ink.stroke}
                    strokeWidth={CHART_MARKS.ink.strokeWidth}
                    style={sealsLook('ink', k)}
                  />
                </g>
              ))}
              <SvgTree nodes={CHART_MARKS.fogSeal} />
            </g>
          </svg>
          <svg className={s.layer} viewBox={VIEW} aria-hidden="true" focusable="false">
            {art.labels}
          </svg>
          <svg className={`${s.layer} ${s.paper}`} viewBox={VIEW} aria-hidden="true" focusable="false">
            {art.paper}
          </svg>
          <svg className={s.layer} viewBox={VIEW} aria-hidden="true" focusable="false">
            {CHART_MARKS.bands.map((at, k) => (
              <g key={k} transform={place(at, CHART_MARKS.bandK)}>
                <g data-part="band" data-stop={k} style={sealsLook('band', k)}>
                  <SvgTree nodes={CHART_MARKS.band} />
                </g>
              </g>
            ))}
            <g data-part="trav" style={css(look.get('trav'))}>
              <g data-part="shadow" style={css(look.get('shadow'))}>
                <SvgTree nodes={CHART_MARKS.shadow} />
              </g>
              {art.figure}
            </g>
          </svg>
        </div>
        <div className={s.notes}>
          {first.note && <NoteCard side="from" {...first.note} action={note.action} soon={note.soon} look={look} />}
          <NoteCard
            side="to"
            eyebrow={note.eyebrow}
            title={note.title}
            text={note.text}
            action={note.action}
            soon={note.soon}
            look={look}
          />
        </div>
      </div>
    </div>
  );
}
