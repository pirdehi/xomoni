// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE } from '@test/fakes/brand';
import { FOUR_TESTS, journey } from '../domain/journey';
import { JOURNEY_SEEN_COOKIE, journeyMap } from '../domain/journey-map';
import { type RoadmapInputs, roadmap } from '../domain/roadmap';
import type { BrandStage } from '../domain/stages';
import { WithJourneyCardsArt } from './journey-cards-server';
import { WithJourneyChartArt } from './journey-chart-layers';
import { JourneyLayouts } from './journey-layouts';
import { YourJourneyMap, hasJourneyMap } from './journey';

const NOTHING: RoadmapInputs = { cards: null, analyses: null, primary: null };
const at = (stage: BrandStage) => roadmap(journey({ ...PROFILE, stage }, undefined, FOUR_TESTS), NOTHING);

afterEach(() => vi.restoreAllMocks());

describe('Your journey’s map on the page (#736)', () => {
  it('has a map on the four tests, and none on the five, which keep the list alone', () => {
    expect(hasJourneyMap(at('started'))).toBe(true);
    const five = roadmap(
      journey({ ...PROFILE, stage: 'started' }, undefined, { five: true, fiveDone: false }),
      NOTHING,
    );
    expect(hasJourneyMap(five)).toBe(false);
    expect(YourJourneyMap({ roadmap: five, seen: null })).toBeNull();
  });

  it('draws the atlas with its art from the server, the way to the whole map, and the map’s fonts on its section', () => {
    render(<>{YourJourneyMap({ roadmap: at('started'), seen: { at: 1, done: [0], progress: null } })}</>);
    const section = screen.getByRole('region', { name: 'Your journey’s map' });
    expect(section.className).toMatch(/\S/);
    expect(section.querySelector('[data-journey-layout="cards"]')).not.toBeNull();
    // The chart isn't on the page until the whole map's window opens.
    expect(section.querySelector('[data-journey-chart]')).toBeNull();
    expect(within(section).getByRole('button', { name: 'See the whole map' })).toBeInTheDocument();
    // The one button of the step to do now, in the atlas's note.
    expect(within(section).getByRole('link', { name: 'Take your tests' })).toBeInTheDocument();
  }, 120_000);

  it('keeps where the traveller stands once the map has settled', async () => {
    const set = vi.spyOn(document, 'cookie', 'set');
    const map = journeyMap(at('started'));
    if (!map) throw new Error('The four tests have a map.');
    render(
      <WithJourneyChartArt>
        <WithJourneyCardsArt>
          <JourneyLayouts map={map} from={null} direction={null} />
        </WithJourneyCardsArt>
      </WithJourneyChartArt>,
    );
    await waitFor(() =>
      expect(set).toHaveBeenCalledWith(expect.stringContaining(`${JOURNEY_SEEN_COOKIE}=v1_1_0_n; Path=/journey`)),
    );
  }, 120_000);
});
