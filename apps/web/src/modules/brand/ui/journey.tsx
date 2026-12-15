// Your journey's map (#736), for the server's page: the roadmap as the map's stops (`domain/journey-map.ts`), and what
// moves from where the traveller was last seen in this browser, worked out before anything is drawn, so the first frame
// is already the start of the move, and both layouts' still art, made here on the server and handed to them as data.
// Null on the five tests, which have no map yet: the page shows the list alone.
import type { ReactNode } from 'react';
import { type JourneyPosition, journeyMap, journeyMotion } from '../domain/journey-map';
import type { Roadmap } from '../domain/roadmap';
import { WithJourneyCardsArt } from './journey-cards-server';
import { WithJourneyChartArt } from './journey-chart-layers';
import { JOURNEY_FONT_CLASSES } from './journey-fonts';
import { JourneyLayouts } from './journey-layouts';

/** Whether `roadmap` has a map: the four tests do; the five (#635) have none yet, and the page keeps its list alone. */
export function hasJourneyMap(roadmap: Roadmap): boolean {
  return journeyMap(roadmap) !== null;
}

/**
 * The map of `roadmap`, moving from `seen` (the position its cookie kept, null on a first visit) to where the person is;
 * null when there is no map for their tests.
 */
export function YourJourneyMap({
  roadmap,
  seen,
}: {
  readonly roadmap: Roadmap;
  readonly seen: JourneyPosition | null;
}): ReactNode {
  const map = journeyMap(roadmap);
  if (!map) return null;
  const motion = journeyMotion(seen, map.position);
  return (
    <section className={JOURNEY_FONT_CLASSES} aria-label="Your journey’s map" data-journey>
      {/* The art of both layouts comes from here, the server, so it never travels in a JavaScript chunk. */}
      <WithJourneyChartArt>
        <WithJourneyCardsArt>
          <JourneyLayouts map={map} from={motion?.from ?? null} direction={motion?.direction ?? null} />
        </WithJourneyCardsArt>
      </WithJourneyChartArt>
    </section>
  );
}
