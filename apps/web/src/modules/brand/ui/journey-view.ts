// What the journey's two layouts take (#736): the pocket atlas on every screen (`journey-cards.tsx`, M3, the cards) and
// the chart in the whole map's window (`journey-chart.tsx`, D3, the archipelago), as the founder chose them on
// 2026-12-14. Both draw the same map (`domain/journey-map.ts`) and move by the same contract (the design library's
// round4/MOTION.md).
import type { JourneyMap, JourneyPosition } from '../domain/journey-map';

/** A wide screen, where the chart's motion runs (the atlas is the map on every screen; the chart, the whole map's). */
export const JOURNEY_WIDE_QUERY = '(min-width: 1024px)';

/** The media query of a person who asked their system for less motion. */
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** How the map moves from where it was last seen to where the person is. */
export type JourneyDirection = 'forward' | 'back';

/** One layout's props. */
export interface JourneyViewProps {
  /** Where the person is: every stop, the traveller's position, the note and its one button. */
  readonly map: JourneyMap;
  /**
   * The position drawn first, on the server and in the first frame, when something moves: where the traveller was last
   * seen in this browser, or the start on a first visit. Null when nothing moves: the map is drawn at `map.position`.
   */
  readonly from: JourneyPosition | null;
  /**
   * Forward: the whole choreography (hold, seal, travel, arrive). Back: a 240 ms cross-fade. Ignored when `from` is
   * null. A person who asked for less motion always gets the cross-fade.
   */
  readonly direction: JourneyDirection | null;
  /**
   * Called once the map shows `map.position` and nothing moves any more but the idle life (at most 5 s): when the move
   * ends, at once when nothing moves, or when this layout isn't the one on screen and jumps to the end.
   */
  readonly onSettled?: () => void;
}
