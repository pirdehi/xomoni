// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { V2_WORDS } from './v2-content';
import { TestsV2Invitation, TestsV2Overview, standing } from './v2-overview';
import { sampleCards } from './v2-sample';

describe('TestsV2Overview (#617)', () => {
  it('lists each test with its state, each level’s size and its way in', () => {
    render(<TestsV2Overview cards={sampleCards()} access="none" />);
    expect(screen.getByRole('heading', { level: 1, name: V2_WORDS.overviewTitle })).toBeInTheDocument();
    const first = screen.getByRole('region', { name: /^1\. Sample: your personality/ });
    expect(within(first).getByText('Not started')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: /Start/ })).toHaveAttribute('href', '/brand/tests/v2/personality');
    const second = screen.getByRole('region', { name: /^2\./ });
    expect(within(second).getByText('Basic in progress')).toBeInTheDocument();
    expect(within(second).getByText(/Basic: 5 of 14 answered/)).toBeInTheDocument();
    expect(within(second).getByRole('link', { name: /Continue/ })).toBeInTheDocument();
    const third = screen.getByRole('region', { name: /^3\./ });
    expect(within(third).getByText('Basic done')).toBeInTheDocument();
    expect(within(third).getByRole('link', { name: /Open/ })).toBeInTheDocument();
    expect(within(third).getByText(/Advanced level: Available with Advanced/)).toBeInTheDocument();
  });

  it('shows no lock with the paid level, and says when no test is open', () => {
    const { rerender } = render(<TestsV2Overview cards={sampleCards()} access="active" />);
    expect(screen.queryByText(/Available with Advanced/)).toBeNull();
    rerender(<TestsV2Overview cards={[]} access="none" />);
    expect(screen.getByText(/No tests are open just now/)).toBeInTheDocument();
  });

  it('words where a test stands, and invites to the five from the four tests’ page', () => {
    const [notStarted] = sampleCards();
    expect(notStarted && standing(notStarted)).toEqual({ label: 'Not started', color: 'informative' });
    render(<TestsV2Invitation />);
    expect(screen.getByRole('link', { name: 'See your five tests' })).toHaveAttribute('href', '/brand/tests/v2');
  });
});
