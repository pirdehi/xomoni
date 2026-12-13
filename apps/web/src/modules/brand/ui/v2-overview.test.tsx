// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { V2_WORDS } from './v2-content';
import { TestsV2Invitation, TestsV2Overview, standing } from './v2-overview';
import { sampleCards } from './v2-sample';

describe('TestsV2Overview (#617)', () => {
  it('lists each test with its state, each level’s size and its way in', () => {
    render(<TestsV2Overview cards={sampleCards()} />);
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
    expect(screen.queryByText(/Available with|locked/i)).toBeNull();
  });

  it('ends with the way to other people’s view, which My Discovery holds (#619, #630)', () => {
    render(<TestsV2Overview cards={sampleCards()} />);
    const raters = screen.getByRole('region', { name: 'Other people’s view' });
    expect(within(raters).getByRole('link', { name: 'Invite people to share their view' })).toHaveAttribute(
      'href',
      '/brand/raters',
    );
  });

  it('leaves the way to other people’s view out of the sample, which saves nothing', () => {
    render(<TestsV2Overview cards={sampleCards()} raters={false} />);
    expect(screen.queryByRole('region', { name: 'Other people’s view' })).not.toBeInTheDocument();
  });

  it('says when no test is open', () => {
    render(<TestsV2Overview cards={[]} />);
    expect(screen.getByText(/No tests are open just now/)).toBeInTheDocument();
  });

  it('words where a test stands, and invites to the five from the four tests’ page', () => {
    const [notStarted] = sampleCards();
    expect(notStarted && standing(notStarted)).toEqual({ label: 'Not started', color: 'informative' });
    render(<TestsV2Invitation />);
    expect(screen.getByRole('link', { name: 'See your five tests' })).toHaveAttribute('href', '/brand/tests/v2');
  });
});
