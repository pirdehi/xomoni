// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PROFILE } from '@test/fakes/brand';
import { FOUR_TESTS, journey } from '../domain/journey';
import { journeyMap } from '../domain/journey-map';
import { roadmap } from '../domain/roadmap';
import { WithJourneyChartArt } from './journey-chart-layers';
import { JourneyWholeMap } from './journey-whole-map';

const map = journeyMap(
  roadmap(journey({ ...PROFILE, stage: 'started' }, undefined, FOUR_TESTS), {
    cards: null,
    analyses: null,
    primary: null,
  }),
);

describe('Your whole map (#736)', () => {
  it('opens the chart in a window, alone, settled, under a magnifier, and closes it', async () => {
    if (!map) throw new Error('The four tests have a map.');
    const user = userEvent.setup();
    render(
      <WithJourneyChartArt>
        <JourneyWholeMap map={map} />
      </WithJourneyChartArt>,
    );
    expect(document.querySelector('[data-journey-chart]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'See the whole map' }));
    const dialog = await screen.findByRole('dialog', { name: 'Your whole map' });
    const chart = dialog.querySelector('[data-journey-chart]');
    expect(chart).toHaveAttribute('data-map-only');
    expect(within(dialog).getByRole('group', { name: 'Your whole map, under a magnifier' })).toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: /you are at stop 1/i })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Your whole map' })).not.toBeInTheDocument();
  }, 120_000);
});
