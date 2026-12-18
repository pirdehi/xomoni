'use client';
// Your journey on one page (#736): the pocket atlas on every screen, as the founder chose on 2026-12-14 after seeing
// the chart live, with *See the whole map* under it, which opens the archipelago chart in a window with a magnifier
// (`journey-whole-map.tsx`). Both are drawn on the server, so the page never waits for the map's words. Once the atlas
// has settled, where the traveller stands is kept in this browser (`client/journey-seen.ts`), so the next visit moves
// only as far as the person has come since.
import { makeStyles, tokens } from '@fluentui/react-components';
import { useCallback } from 'react';
import { rememberJourney } from '../client/journey-seen';
import type { JourneyMap, JourneyPosition } from '../domain/journey-map';
import { JourneyCards } from './journey-cards';
import type { JourneyDirection } from './journey-view';
import { JourneyWholeMap } from './journey-whole-map';

const useStyles = makeStyles({
  layouts: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: tokens.spacingVerticalM },
  // The page's column as a container: the atlas's strip is as wide as it allows, wider than the atlas itself on a
  // computer, and slides sideways where it is narrower than the strip (#758).
  cards: { containerType: 'inline-size' },
});

/**
 * The atlas, moving from `from` (where the traveller was last seen, or the start on a first visit; null when nothing
 * moves) to `map.position`, then keeping that position as seen; and the way to the whole map.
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
    <div className={s.layouts}>
      <div className={s.cards} data-journey-layout="cards">
        <JourneyCards map={map} from={from} direction={direction} onSettled={settled} />
      </div>
      <JourneyWholeMap map={map} />
    </div>
  );
}
