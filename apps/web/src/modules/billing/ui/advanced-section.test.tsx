// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdvancedLevel } from '../domain/advanced';
import { BILLING_ERROR_MESSAGES } from '../domain/checkout';
import { buyAdvanced } from '../server/actions';
import { AdvancedSection } from './advanced-section';

vi.mock('../server/actions', () => ({ buyAdvanced: vi.fn() }));
const buy = vi.mocked(buyAdvanced);

const UNTIL = new Date('2027-06-07T12:00:00Z');
const level = (over: Partial<Extract<AdvancedLevel, { live: boolean }>> = {}): AdvancedLevel => ({
  state: 'none',
  validUntil: null,
  refreshEligible: false,
  founding: false,
  live: true,
  open: false,
  mark: null,
  outOfDate: false,
  ...over,
});
const region = () => screen.getByRole('region', { name: 'Advanced tests' });
const button = (name: string) => screen.queryByRole('button', { name });

describe('AdvancedSection (#620)', () => {
  beforeEach(() => {
    buy.mockReset().mockResolvedValue({});
  });

  it('offers the level to a person who never bought it, with no amount, and the founding price while seats last', () => {
    render(<AdvancedSection level={level()} foundingOpen />);
    expect(region()).toHaveTextContent('The basic level of each test is free.');
    expect(region()).toHaveTextContent('valid for six months');
    expect(region()).toHaveTextContent('You haven’t bought the advanced level.');
    expect(region()).toHaveTextContent('A founding price for the first beta buyers, while seats last.');
    expect(region()).toHaveTextContent('The price, with any tax where you live, is shown on Polar’s checkout');
    expect(button('Buy the advanced level')).toBeInTheDocument();
    expect(region().textContent).not.toMatch(/[$€£]\s?\d|\d\s?(USD|EUR)/);
  });

  it('says nothing of a founding price once the seats are taken or it can’t tell', () => {
    const { unmount } = render(<AdvancedSection level={level()} foundingOpen={false} />);
    expect(region()).not.toHaveTextContent('founding price');
    unmount();
    render(<AdvancedSection level={level()} foundingOpen={null} />);
    expect(region()).not.toHaveTextContent('founding price');
  });

  it('shows an active level until its date, with nothing to buy', () => {
    render(
      <AdvancedSection
        level={level({ state: 'active', validUntil: UNTIL, founding: true, open: true, mark: 'purchase' })}
        foundingOpen
      />,
    );
    expect(region()).toHaveTextContent('Active until June 7, 2027.');
    expect(region()).toHaveTextContent('Bought at the founding price.');
    expect(region()).not.toHaveTextContent('A founding price for the first beta buyers');
    expect(button('Buy the advanced level')).toBeNull();
    expect(button('Refresh the advanced level')).toBeNull();
  });

  it('marks a level that ran out as out of date, its results kept, and offers the refresh at half the price', () => {
    render(
      <AdvancedSection
        level={level({ state: 'expired', validUntil: UNTIL, refreshEligible: true, outOfDate: true })}
        foundingOpen
      />,
    );
    expect(region()).toHaveTextContent('Out of date since June 7, 2027.');
    expect(region()).toHaveTextContent('Your advanced results stay readable, marked out of date.');
    expect(region()).toHaveTextContent('A refresh costs half the price');
    expect(region()).not.toHaveTextContent('A founding price');
    expect(button('Refresh the advanced level')).toBeInTheDocument();
    expect(button('Buy the advanced level')).toBeNull();
  });

  it('sells nothing before sales open, and says the level is a preview', () => {
    render(<AdvancedSection level={level({ live: false, open: true, mark: 'preview' })} foundingOpen />);
    expect(region()).toHaveTextContent('The advanced level isn’t on sale yet.');
    expect(button('Buy the advanced level')).toBeNull();
  });

  it('sells nothing without the paywall, and says the level is open', () => {
    render(<AdvancedSection level={level({ open: true, mark: null })} foundingOpen />);
    expect(region()).toHaveTextContent('The advanced level is open on this site.');
    expect(button('Buy the advanced level')).toBeNull();
  });

  it('says a level it couldn’t read is unknown, never not bought, and sells nothing', () => {
    render(<AdvancedSection level={{ state: 'unavailable', open: false }} foundingOpen />);
    expect(region()).toHaveTextContent('We couldn’t check your advanced level right now.');
    expect(region()).not.toHaveTextContent('You haven’t bought');
    expect(button('Buy the advanced level')).toBeNull();
  });

  it('says it is confirming a payment until the level shows', () => {
    const { unmount } = render(<AdvancedSection level={level()} foundingOpen justPaid />);
    expect(screen.getByRole('status')).toHaveTextContent('Confirming your payment…');
    unmount();
    render(<AdvancedSection level={level({ state: 'active', validUntil: UNTIL, open: true })} foundingOpen justPaid />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('buys through the Server Action, and shows its refusal as an alert', async () => {
    buy.mockResolvedValue({ error: BILLING_ERROR_MESSAGES.polar_unreachable });
    render(<AdvancedSection level={level()} foundingOpen />);
    await userEvent.click(button('Buy the advanced level')!);
    await waitFor(() => expect(buy).toHaveBeenCalledOnce());
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t reach Polar');
  });
});
