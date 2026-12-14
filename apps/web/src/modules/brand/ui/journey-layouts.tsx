'use client';
// Your journey's two layouts on one page (#736): the chart from 1024 px wide, the cards below it, as the founder chose
// them on 2026-12-14. Both are drawn on the server, so the page never waits for the map's words; CSS shows the one that
// fits, and the one hidden jumps to the end at once. Once the map has settled, where the traveller stands is kept in
// this browser (`client/journey-seen.ts`), so the next visit moves only as far as the person has come since.
import { makeStyles } from '@fluentui/react-components';
import { useCallback } from 'react';
import { rememberJourney } from '../client/journey-seen';
import type { JourneyMap, JourneyPosition } from '../domain/journey-map';
import { JourneyCards } from './journey-cards';
import { JourneyChart } from './journey-chart';
import type { JourneyDirection } from './journey-view';

const useStyles = makeStyles({
  // The breakpoint is `JOURNEY_WIDE_QUERY`'s: written out, as a style can't read a constant's media query at run time.
  wide: { display: 'none', '@media (min-width: 1024px)': { display: 'block' } },
  narrow: { display: 'block', '@media (min-width: 1024px)': { display: 'none' } },
});

/**
 * The map on a computer and on a phone, moving from `from` (where the traveller was last seen, or the start on a first
 * visit; null when nothing moves) to `map.position`, then keeping that position as seen.
 */
export function JourneyLayouts({
  map,
  from,
  direction,
}: {
  readonly map: JourneyMap;
  readonly from: JourneyPosition | null;
  readonly direction: JourneyDirection | null;
}) {
  const s = useStyles();
  const position = map.position;
  const settled = useCallback(() => rememberJourney(position), [position]);
  return (
    <>
      <div className={s.wide} data-journey-layout="chart">
        <JourneyChart map={map} from={from} direction={direction} onSettled={settled} />
      </div>
      <div className={s.narrow} data-journey-layout="cards">
        <JourneyCards map={map} from={from} direction={direction} onSettled={settled} />
      </div>
    </>
  );
}
