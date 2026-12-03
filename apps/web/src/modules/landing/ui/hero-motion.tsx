'use client';
// The hero's only client code (#571): the four questions taking turns, and the control that pauses every motion in the
// hero (WCAG 2.2.2). The scene itself is static markup from the server (`hero-scene.tsx`); its clouds, light and dust
// move by CSS only while the hero says `data-motion="running"`, which this sets: once the page is hydrated (so it can
// be stopped), while the hero is on screen, in a visible tab, and not paused by the visitor.
//
// A turn is a few Web Animations (`domain/hero.ts`, `turnMotion`): the question on show blurs and fades up, a veil of
// cloud crosses, and the next one sharpens out of it; under `prefers-reduced-motion` they only cross-fade. The questions
// are decoration for sighted readers: the heading's own text, read once, is the four questions in order.
import {
  type CSSProperties,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { HERO_QUESTIONS, QUESTION_PERIOD, type MotionStep, nextQuestion, turnMotion } from '../domain/hero';
import css from './home-hero.module.css';

/** Where the hero's motion stands: not started (server, hydrating), running, paused by the visitor, or idle. */
export type HeroMotionState = 'running' | 'paused' | 'idle';

interface HeroMotionValue {
  /** The question whose turn it is (its index in `HERO_QUESTIONS`). */
  current: number;
  /** Moves the turn to `index`. */
  setCurrent: (index: number) => void;
  /** Whether anything may move now. */
  running: boolean;
  /** Whether the visitor paused the motion. */
  paused: boolean;
  togglePaused: () => void;
  /** Whether the system asks for reduced motion. */
  reduced: boolean;
}

const HeroMotionContext = createContext<HeroMotionValue | null>(null);

function useHeroMotion(): HeroMotionValue {
  const value = useContext(HeroMotionContext);
  if (!value) throw new Error('The question cycle and the pause control belong inside <HeroMotion>.');
  return value;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** Whether the system asks for reduced motion, following its changes; `false` on the server and while hydrating. */
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(REDUCED_MOTION);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}

const noChange = () => () => undefined;

/** Whether the page runs in the browser: `false` on the server and while hydrating, so both render alike. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noChange,
    () => true,
    () => false,
  );
}

/** Whether the tab is visible, following it; `true` on the server and while hydrating. */
function usePageVisible(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      document.addEventListener('visibilitychange', onChange);
      return () => document.removeEventListener('visibilitychange', onChange);
    },
    () => document.visibilityState !== 'hidden',
    () => true,
  );
}

/**
 * The hero's root, a `<section>` named by `labelledBy` and marked `data-hero` (the site header's cue to take the hero's
 * look over it): it holds the motion's state for the question cycle and the
 * pause control inside it, and tells the hero's CSS by `data-motion` (absent until hydrated, then `running`, `paused`
 * or `idle`) and `data-current` (the question whose turn it is, for the bottom row's marker). It watches whether the
 * hero is on screen (`IntersectionObserver`) and whether the tab is visible, and stops everything while either is not.
 */
export function HeroMotion({
  className,
  style,
  labelledBy,
  children,
}: {
  className: string;
  style?: CSSProperties;
  labelledBy: string;
  children: ReactNode;
}) {
  const section = useRef<HTMLElement>(null);
  const hydrated = useHydrated();
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);
  const [current, setCurrent] = useState(0);
  const visible = usePageVisible();
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const element = section.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setInView(entry.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const running = hydrated && !paused && inView && visible;
  const togglePaused = useCallback(() => setPaused((was) => !was), []);
  const value = useMemo(
    () => ({ current, setCurrent, running, paused, togglePaused, reduced }),
    [current, running, paused, togglePaused, reduced],
  );
  const motion: HeroMotionState | undefined = !hydrated ? undefined : paused ? 'paused' : running ? 'running' : 'idle';
  return (
    <section
      ref={section}
      className={className}
      style={style}
      aria-labelledby={labelledBy}
      data-hero=""
      data-motion={motion}
      data-current={current}
    >
      <HeroMotionContext.Provider value={value}>{children}</HeroMotionContext.Provider>
    </section>
  );
}

/** Runs one step of a turn on `element`, if the browser has the Web Animations API. */
function play(element: Element | null | undefined, step: MotionStep | undefined): Animation | null {
  if (!element || !step || typeof element.animate !== 'function') return null;
  return element.animate(step.keyframes as Keyframe[], {
    duration: step.duration,
    delay: step.delay,
    easing: step.easing,
    fill: 'both',
  });
}

/**
 * The four questions, one on show at a time, and the veil of cloud that crosses between them: hidden from assistive
 * technology, since the heading around them says all four once. The server renders the first on show; once the motion
 * runs, the next comes every `QUESTION_PERIOD`. A pause, the hero leaving the screen or the tab hiding finishes the
 * turn under way, so a question is never left half dissolved, and keeps the time left until the next one.
 */
export function QuestionCycle() {
  const { current, setCurrent, running, reduced } = useHeroMotion();
  const root = useRef<HTMLSpanElement>(null);
  const turn = useRef<Animation[]>([]);
  // How long until the next turn, kept across pauses.
  const left = useRef(QUESTION_PERIOD);
  const shown = useRef(current);

  useEffect(() => {
    if (!running) return;
    const element = root.current;
    let started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const from = shown.current;
      const to = nextQuestion(from);
      const questions = element?.querySelectorAll('[data-question]');
      const motion = turnMotion(reduced);
      const animations = [
        play(questions?.[from], motion.leave),
        play(element?.querySelector('[data-veil]'), motion.veil),
        play(questions?.[to], motion.enter),
      ].filter((a): a is Animation => a !== null);
      // The last turn's animations hold their end until this turn's take over: cancel them only now.
      for (const animation of turn.current) animation.cancel();
      turn.current = animations;
      shown.current = to;
      setCurrent(to);
      started = Date.now();
      left.current = QUESTION_PERIOD;
      timer = setTimeout(next, QUESTION_PERIOD);
    };
    timer = setTimeout(next, left.current);
    return () => {
      clearTimeout(timer);
      left.current = Math.max(0, left.current - (Date.now() - started));
      for (const animation of turn.current) animation.finish();
    };
  }, [running, reduced, setCurrent]);

  return (
    <span ref={root} className={css.questions} aria-hidden>
      {HERO_QUESTIONS.map((q, i) => (
        <span key={q.id} className={css.question} data-question={q.id} data-shown={i === current ? '' : undefined}>
          {q.lead} <em>{q.accent}</em>
          {i === 0 && (
            <svg className={css.squiggle} viewBox="0 0 400 22" preserveAspectRatio="none" focusable="false">
              <path
                d="M6 12 C 40 2, 70 22, 104 12 S 168 2, 202 12 S 266 22, 300 12 S 364 2, 394 12"
                fill="none"
                stroke="#e8622c"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          )}
        </span>
      ))}
      <span className={css.veil} data-veil />
    </span>
  );
}

/**
 * The control that pauses every motion in the hero: the questions, the clouds, the light and the dust (WCAG 2.2.2,
 * since they move for longer than five seconds). A toggle button, always named *Pause motion*: pressed means paused.
 */
export function MotionToggle() {
  const { paused, togglePaused } = useHeroMotion();
  return (
    <button type="button" className={css.toggle} aria-label="Pause motion" aria-pressed={paused} onClick={togglePaused}>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" focusable="false" aria-hidden>
        {paused ? (
          <path d="M3 1.6 L12.4 7 L3 12.4 Z" />
        ) : (
          <>
            <rect x="2" y="1" width="3.5" height="12" rx="1" />
            <rect x="8.5" y="1" width="3.5" height="12" rx="1" />
          </>
        )}
      </svg>
    </button>
  );
}
