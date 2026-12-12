// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanView } from '../domain/plan';
import { PLAN_CARDS } from '../domain/pricing';
import { startCheckout } from '../server/actions';
import { PricingPage } from './pricing-page';

vi.mock('../server/actions', () => ({ startCheckout: vi.fn(), openBillingPortal: vi.fn(), refreshPlan: vi.fn() }));
const checkout = vi.mocked(startCheckout);

const FREE: PlanView = { state: 'known', tier: 'free', status: null, validUntil: null, live: true };
const VISITOR_CLOSED: PlanView = { state: 'signed_out', live: false };
const card = (name: string) => screen.getByRole('region', { name });
const main = () => screen.getByRole('main');
/** The page's main actions: buttons and links drawn with the half sun. */
const sunned = () =>
  Array.from(main().querySelectorAll('a, button')).filter((el) => el.querySelector('[data-sky-icon="sun-mark"]'));

describe('PricingPage (#422, Sky material since #688)', () => {
  beforeEach(() => {
    checkout.mockReset();
    checkout.mockResolvedValue({});
  });

  it('shows Free, Plus and Pro with their prices and what each includes, from the one module', () => {
    render(<PricingPage plan={VISITOR_CLOSED} legal={false} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument();
    expect(main()).toHaveTextContent('Start with your brand book for free.');
    for (const plan of PLAN_CARDS) {
      const region = card(plan.name);
      expect(region).toHaveTextContent(plan.summary);
      for (const line of plan.includes) expect(region).toHaveTextContent(line);
    }
    expect(card('Free')).toHaveTextContent('$0');
    expect(card('Plus')).toHaveTextContent('$9 a month');
    expect(card('Pro')).toHaveTextContent('$19 a month');
    expect(within(card('Plus')).getByText('Recommended')).toBeInTheDocument();
    expect(main()).toHaveTextContent('Always free, on every plan');
    expect(main()).toHaveTextContent('Exporting, deleting or moving your data. Every safety limit we keep.');
    expect(main()).toHaveTextContent(
      'Payments by Polar. The price, with any tax where you live, is shown before you pay.',
    );
  });

  it('before sales open: Plus and Pro say Coming soon, stay focusable, and start nothing', async () => {
    const user = userEvent.setup();
    render(<PricingPage plan={VISITOR_CLOSED} legal={false} />);
    expect(main()).toHaveTextContent('Paid plans aren’t on sale yet.');
    for (const name of ['Plus', 'Pro']) {
      const soon = within(card(name)).getByRole('button', { name: `${name}: coming soon` });
      expect(soon).toHaveTextContent('Coming soon');
      expect(soon).toHaveAttribute('aria-disabled', 'true');
      expect(soon).not.toHaveAttribute('type', 'submit');
      expect(soon.closest('form')).toBeNull();
      soon.focus();
      expect(soon).toHaveFocus();
      await user.click(soon);
      await user.keyboard('{Enter}');
    }
    expect(checkout).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^Buy/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Sign in to buy/ })).not.toBeInTheDocument();
    // No period to choose and no pass to buy while nothing is on sale.
    expect(screen.queryByRole('radiogroup', { name: 'Billing period' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '30 days of Plus' })).not.toBeInTheDocument();
  });

  it('keeps Plus first while closed, with its night edge, and no half sun on a button that does nothing', () => {
    render(<PricingPage plan={VISITOR_CLOSED} legal={false} />);
    expect(card('Plus')).toHaveAttribute('data-lead');
    expect(card('Free')).not.toHaveAttribute('data-lead');
    expect(card('Pro')).not.toHaveAttribute('data-lead');
    expect(sunned()).toHaveLength(0);
    // The visitor's way in from Free: sign up.
    expect(within(card('Free')).getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/signup');
  });

  it('has exactly one main action once sales are open: Plus’s, with the half sun', () => {
    for (const plan of [{ state: 'signed_out', live: true } as const, FREE, { ...FREE, tier: 'pro' as const }]) {
      const { unmount } = render(<PricingPage plan={plan} legal={false} />);
      const actions = sunned();
      expect(actions, plan.state).toHaveLength(1);
      expect(card('Plus')).toContainElement(actions[0] as HTMLElement);
      unmount();
    }
  });

  it('for a visitor once sales are open: sign in to buy, and back here', () => {
    render(<PricingPage plan={{ state: 'signed_out', live: true }} legal={false} />);
    expect(within(card('Plus')).getByRole('link', { name: 'Sign in to buy Plus' })).toHaveAttribute(
      'href',
      '/login?next=%2Fpricing',
    );
    expect(within(card('Pro')).getByRole('link', { name: 'Sign in to buy Pro' })).toHaveAttribute(
      'href',
      '/login?next=%2Fpricing',
    );
    expect(screen.queryByRole('button', { name: /^Buy/ })).not.toBeInTheDocument();
  });

  it('sells nothing when it couldn’t tell whether sales are open, and says so', () => {
    render(<PricingPage plan={{ state: 'unavailable', live: null }} legal={false} />);
    expect(screen.getByRole('status')).toHaveTextContent(/couldn’t check your plan/);
    expect(screen.queryByRole('button', { name: /^Buy/ })).not.toBeInTheDocument();
    expect(within(card('Plus')).getByRole('button', { name: 'Plus: coming soon' })).toBeInTheDocument();
  });

  it('buys Plus monthly, or Pro yearly once the period is switched, through the Server Action', async () => {
    const user = userEvent.setup();
    render(<PricingPage plan={FREE} legal={false} />);
    await user.click(within(card('Plus')).getByRole('button', { name: 'Buy Plus, monthly' }));
    await waitFor(() => expect(checkout).toHaveBeenCalledOnce());
    expect(Object.fromEntries(checkout.mock.calls[0]![1].entries())).toEqual({ plan: 'plus', interval: 'month' });

    await user.click(screen.getByRole('radio', { name: 'Yearly' }));
    expect(screen.getByRole('radio', { name: 'Yearly' })).toBeChecked();
    await user.click(within(card('Pro')).getByRole('button', { name: 'Buy Pro, yearly' }));
    await waitFor(() => expect(checkout).toHaveBeenCalledTimes(2));
    expect(Object.fromEntries(checkout.mock.calls[1]![1].entries())).toEqual({ plan: 'pro', interval: 'year' });
  });

  it('buys the pass with no period, once sales are open', async () => {
    render(<PricingPage plan={FREE} legal={false} />);
    await userEvent.click(within(card('30 days of Plus')).getByRole('button', { name: 'Buy 30 days of Plus' }));
    await waitFor(() => expect(checkout).toHaveBeenCalledOnce());
    expect(Object.fromEntries(checkout.mock.calls[0]![1].entries())).toEqual({ plan: 'pass' });
  });

  it('says why a checkout didn’t start', async () => {
    checkout.mockResolvedValue({ error: 'We couldn’t reach Polar, our payment provider. Nothing was charged.' });
    render(<PricingPage plan={FREE} legal={false} />);
    await userEvent.click(within(card('Plus')).getByRole('button', { name: 'Buy Plus, monthly' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was charged.');
  });

  it('marks the plan a person has, and sends them to manage it rather than buy again', () => {
    render(<PricingPage plan={{ ...FREE, tier: 'plus', status: 'active' }} legal={false} />);
    expect(within(card('Plus')).getByText('Your plan')).toBeInTheDocument();
    expect(within(card('Free')).queryByText('Your plan')).not.toBeInTheDocument();
    expect(within(card('Pro')).getByRole('link', { name: 'Manage your plan' })).toHaveAttribute(
      'href',
      '/account/billing',
    );
    expect(screen.queryByRole('button', { name: /^Buy/ })).not.toBeInTheDocument();
  });

  it('sends a person on Free to their dashboard from the Free plan, which is theirs', () => {
    render(<PricingPage plan={{ ...FREE, live: false }} legal={false} />);
    expect(within(card('Free')).getByText('Your plan')).toBeInTheDocument();
    expect(within(card('Free')).getByRole('link', { name: 'Go to your dashboard' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });

  it('links the terms of sale and the refund policy only while those pages are shown', () => {
    const { unmount } = render(<PricingPage plan={VISITOR_CLOSED} legal />);
    expect(within(main()).getByRole('link', { name: 'Terms of sale' })).toHaveAttribute('href', '/terms-of-sale');
    expect(within(main()).getByRole('link', { name: 'Refund policy' })).toHaveAttribute('href', '/refunds');
    unmount();
    render(<PricingPage plan={VISITOR_CLOSED} legal={false} />);
    expect(within(main()).queryByRole('link', { name: 'Terms of sale' })).not.toBeInTheDocument();
    expect(within(main()).queryByRole('link', { name: 'Refund policy' })).not.toBeInTheDocument();
    expect(main()).toHaveTextContent(/shown before you pay\.$/);
  });
});
