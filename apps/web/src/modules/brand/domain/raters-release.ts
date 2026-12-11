// When the raters' view of the brand perception test is shown (#621, founder's rule of 2026-12-08, ADR-0062): only
// once the person has closed the round, and only with at least three answers (or the test's own `showAfter`, never
// fewer than three). A view that grew answer by answer could be compared with an earlier one to isolate one rater's
// answer (ADR-0061's known limit, "differencing"); a closed round never changes again, so there is one view only.
// The round's state and its pooled result come through a port (#619's tables); this is the rule alone. Pure.
import { RATER_MINIMUM } from './instrument-v2';
import type { RatersResult } from './scoring-v2/perception';

/** The raters' round as the person's results read it: none started, open (answers still coming), or closed. */
export interface RaterRound {
  readonly status: 'none' | 'open' | 'closed';
  /** How many raters answered. A count is all the person sees while the round is open. */
  readonly answered: number;
  /** The pooled view, given only by a closed round. */
  readonly result?: RatersResult;
}

/** Why the raters' view isn't shown yet. */
export type RatersHeld = 'no-round' | 'open' | 'too-few';

/** The raters' view to show, or why it is held, with the count and the minimum. */
export type RatersRelease =
  | { readonly shown: false; readonly reason: RatersHeld; readonly answered: number; readonly needed: number }
  | { readonly shown: true; readonly result: Extract<RatersResult, { released: true }> };

/**
 * Whether the raters' view is shown: a closed round with at least `max(3, showAfter)` answers and a released
 * result. Anything else is held, with only the count: an open round never shows a result, however many answered.
 */
export function releaseRaters(round: RaterRound, showAfter: number | undefined): RatersRelease {
  const needed = Math.max(RATER_MINIMUM, showAfter ?? RATER_MINIMUM);
  const answered = Math.max(0, Math.floor(round.answered));
  if (round.status === 'none') return { shown: false, reason: 'no-round', answered, needed };
  if (round.status === 'open') return { shown: false, reason: 'open', answered, needed };
  const result = round.result;
  if (answered < needed || !result?.released || result.raters < needed)
    return { shown: false, reason: 'too-few', answered, needed };
  return { shown: true, result };
}
