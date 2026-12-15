// @vitest-environment happy-dom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { JourneyMap } from '../domain/journey-map';
import { JourneyCards } from './journey-cards';
import { WithJourneyCardsArt } from './journey-cards-server';

const map: JourneyMap = {
  stops: Array.from({ length: 11 }, (_, i) => ({
    index: i,
    label: i === 0 ? 'Start' : `Stop ${String(i)}`,
    title: `Stop title ${String(i)}`,
    short: `Short ${String(i)}`,
    detail: null,
    status: i === 0 ? 'here' : i === 10 ? 'closed' : 'ahead',
    href: i === 0 ? '/brand/start' : null,
  })),
  position: { at: 0, done: [], progress: null },
  note: { eyebrow: 'The start', title: 'Your goal and consent', text: 'About 2 minutes.', action: null, soon: 'Soon.' },
  behind: 0,
  complete: false,
};

describe('WithJourneyCardsArt (#736)', () => {
  it('gives the cards under it the art from the server, through a client layout', () => {
    const { container } = render(
      <WithJourneyCardsArt>
        <div data-layout="">
          <JourneyCards map={map} from={null} direction={null} />
        </div>
      </WithJourneyCardsArt>,
    );
    expect(container.querySelectorAll('[data-card]')).toHaveLength(11);
    // the shared defs are drawn once, renamed for this instance
    expect(container.querySelector('[id$="-paper-road"]')).not.toBeNull();
    expect(container.querySelector('[id^="jc-"]')).toBeNull();
  }, 120_000);
});
