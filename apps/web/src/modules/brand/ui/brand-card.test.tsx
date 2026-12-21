// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PROFILE } from '@test/fakes/brand';
import { BUILT_PAGES, brandCard, journey } from '../domain/journey';
import { BrandBookCard } from './brand-card';
import { CARD_LEAD, CARD_LEAD_FIVE } from './content';

describe('BrandBookCard (#544, #565)', () => {
  it('offers the brand book to a person who never started, leading to the brand roadmap', () => {
    render(<BrandBookCard card={brandCard(journey(null))!} />);

    const card = screen.getByRole('region', { name: 'Get your brand book' });
    expect(card).toHaveTextContent(CARD_LEAD);
    expect(within(card).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute('href', '/journey');
  });

  it('gives a person on their way their next step, leading to the brand roadmap', () => {
    render(<BrandBookCard card={brandCard(journey(PROFILE))!} />);

    const card = screen.getByRole('region', { name: 'Your brand book' });
    expect(card).toHaveTextContent('Your next step: Continue your tests.');
    expect(within(card).getByRole('link', { name: 'Open your journey' })).toHaveAttribute('href', '/journey');
  });

  it('says five tests to a person who never started while the five are on (#680)', () => {
    render(<BrandBookCard card={brandCard(journey(null, BUILT_PAGES, { five: true, fiveDone: false }))!} />);

    const card = screen.getByRole('region', { name: 'Get your brand book' });
    expect(card).toHaveTextContent(CARD_LEAD_FIVE);
    expect(card).not.toHaveTextContent(/Four short tests/);
  });
});
