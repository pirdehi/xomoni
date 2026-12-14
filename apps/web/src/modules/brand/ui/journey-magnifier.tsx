'use client';
// A magnifying glass over Your journey's whole map (#736): the founder asked on 2026-12-14 that every screen show the
// pocket atlas, and that the whole chart open on demand under a magnifier, so a person can see all of it and look
// closely at any part. Pressed (by a click, a tap, Enter or Space), the map is drawn 2.5 times larger around the point
// pressed and follows the pointer, as a glass moved over paper; the arrow keys move it, and pressing again or Escape
// puts it down. Only the map's own transform changes: nothing is drawn twice.
import { makeStyles, tokens } from '@fluentui/react-components';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useRef, useState } from 'react';

/** How much larger the map is drawn under the glass. */
export const MAGNIFY_SCALE = 2.5;

/** How far an arrow key moves the glass, in percent of the map. */
export const MAGNIFY_STEP = 8;

/** Where the glass is, in percent of the map from its top left. */
export interface GlassAt {
  readonly x: number;
  readonly y: number;
}

/** `value` kept within 0 to 100. */
const within = (value: number) => Math.min(100, Math.max(0, value));

/** The point `clientX`, `clientY` of a pointer in percent of `box`, kept within the map. */
export function glassAt(
  box: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  clientX: number,
  clientY: number,
): GlassAt {
  if (box.width <= 0 || box.height <= 0) return { x: 50, y: 50 };
  return { x: within(((clientX - box.left) / box.width) * 100), y: within(((clientY - box.top) / box.height) * 100) };
}

/** Where an arrow key moves the glass from `at`; null for any other key. */
export function glassMoved(at: GlassAt, key: string): GlassAt | null {
  if (key === 'ArrowLeft') return { ...at, x: within(at.x - MAGNIFY_STEP) };
  if (key === 'ArrowRight') return { ...at, x: within(at.x + MAGNIFY_STEP) };
  if (key === 'ArrowUp') return { ...at, y: within(at.y - MAGNIFY_STEP) };
  if (key === 'ArrowDown') return { ...at, y: within(at.y + MAGNIFY_STEP) };
  return null;
}

const useStyles = makeStyles({
  frame: {
    position: 'relative',
    overflow: 'hidden',
    cursor: 'zoom-in',
    touchAction: 'pan-y',
    outlineStyle: 'none',
    ':focus-visible': { boxShadow: `0 0 0 2px ${tokens.colorStrokeFocus2}` },
  },
  magnified: { cursor: 'zoom-out', touchAction: 'none' },
  content: {
    transformOrigin: '50% 50%',
    transitionProperty: 'transform',
    transitionDuration: '240ms',
    transitionTimingFunction: 'cubic-bezier(.22,1,.36,1)',
    '@media (prefers-reduced-motion: reduce)': { transitionDuration: '0ms' },
  },
  // While the glass follows the pointer, it moves with it at once.
  following: { transitionProperty: 'none' },
  hint: {
    margin: `${tokens.spacingVerticalS} 0 0`,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
});

/**
 * `children` (the whole map) in a frame a person can magnify: pressed, the map grows around the point pressed and the
 * glass follows the pointer; the arrow keys move it; pressed again, or Escape, it is put down. `label` names the frame
 * for assistive technology.
 */
export function JourneyMagnifier({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  const s = useStyles();
  const frameRef = useRef<HTMLDivElement>(null);
  const [glass, setGlass] = useState<GlassAt | null>(null);
  const [following, setFollowing] = useState(false);
  const at = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const frame = frameRef.current;
    return frame ? glassAt(frame.getBoundingClientRect(), event.clientX, event.clientY) : { x: 50, y: 50 };
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    setFollowing(false);
    setGlass(glass ? null : at(event));
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!glass) return;
    setFollowing(true);
    setGlass(at(event));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setFollowing(false);
      setGlass(glass ? null : { x: 50, y: 50 });
      return;
    }
    if (event.key === 'Escape' && glass) {
      // The glass is put down first; a second Escape closes the window around it.
      event.stopPropagation();
      setGlass(null);
      return;
    }
    const moved = glass ? glassMoved(glass, event.key) : null;
    if (moved) {
      event.preventDefault();
      setFollowing(false);
      setGlass(moved);
    }
  };

  const transform = glass ? `scale(${String(MAGNIFY_SCALE)})` : 'none';
  const origin = glass ? `${glass.x.toFixed(2)}% ${glass.y.toFixed(2)}%` : '50% 50%';
  return (
    <>
      <div
        ref={frameRef}
        className={`${s.frame}${glass ? ` ${s.magnified}` : ''}`}
        role="group"
        aria-label={label}
        aria-roledescription="magnifier"
        tabIndex={0}
        data-magnified={glass ? '' : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
      >
        <div
          className={`${s.content}${following ? ` ${s.following}` : ''}`}
          style={{ transform, transformOrigin: origin }}
          data-part="magnified"
        >
          {children}
        </div>
      </div>
      <p className={s.hint} aria-live="polite">
        {glass
          ? 'Move the glass with your mouse or the arrow keys. Click, or press Escape, to put it down.'
          : 'Click any part of the map, or press Enter, to look closer.'}
      </p>
    </>
  );
}
