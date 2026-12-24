// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BOOK_SECTIONS } from '../domain/book';
import { PREMIUM } from './book-content';
import { PREMIUM_HREF, PremiumEdition } from './premium-edition';

describe('the Premium edition of the brand book (#760)', () => {
  it('says what Premium adds, under its own heading', () => {
    render(<PremiumEdition />);
    const premium = screen.getByRole('region', { name: PREMIUM.title });
    expect(within(premium).getByRole('heading', { level: 2, name: PREMIUM.title })).toBeInTheDocument();
    expect(within(premium).getByText(PREMIUM.edition)).toBeInTheDocument();
    expect(within(premium).getByText(PREMIUM.text)).toBeInTheDocument();
    expect(within(premium).getByText(PREMIUM.terms)).toBeInTheDocument();
  });

  it('is locked: its chapters are grey lines, never a name a person could read', () => {
    render(<PremiumEdition />);
    const locked = screen.getByRole('img', { name: PREMIUM.locked });
    expect(locked.textContent).toBe('');
    expect(locked.children.length).toBeGreaterThan(0);
    for (const section of BOOK_SECTIONS) expect(screen.queryByText(section.title)).toBeNull();
  });

  it('leads to the plans, saying it is coming, as Premium can’t be bought yet', () => {
    render(<PremiumEdition />);
    const unlock = screen.getByRole('link', { name: `${PREMIUM.action} ${PREMIUM.soon}` });
    expect(unlock).toHaveAttribute('href', PREMIUM_HREF);
    expect(PREMIUM_HREF).toBe('/pricing');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('hides its pictures from screen readers: the words say the same', () => {
    const { container } = render(<PremiumEdition />);
    for (const svg of container.querySelectorAll('svg')) expect(svg).toHaveAttribute('aria-hidden', 'true');
  });
});
