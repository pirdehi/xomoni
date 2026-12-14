// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { V2_WORDS } from './v2-content';
import { NEXT_MARKS } from './content';
import { TestsV2Invitation, TestsV2Overview, standing, v2State } from './v2-overview';
import { sampleCards } from './v2-sample';

describe('TestsV2Overview (#617)', () => {
  it('lists each test with its state, each level’s size and its way in', () => {
    render(<TestsV2Overview cards={sampleCards()} />);
    expect(screen.getByRole('heading', { level: 1, name: V2_WORDS.overviewTitle })).toBeInTheDocument();
    const first = screen.getByRole('region', { name: 'Sample: your personality' });
    expect(within(first).getByText('Not started')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: /Start/ })).toHaveAttribute('href', '/brand/tests/v2/personality');
    const second = screen.getByRole('region', { name: 'Sample: your values and your why' });
    expect(within(second).getByText('Basic in progress')).toBeInTheDocument();
    expect(within(second).getByText(/Basic: 5 of 14 answered/)).toBeInTheDocument();
    expect(within(second).getByRole('link', { name: /Continue/ })).toBeInTheDocument();
    const third = screen.getByRole('region', { name: 'Sample: your strengths and interests' });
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

describe('the five tests’ cards in Sky material (#712)', () => {
  const primaries = () => [...document.querySelectorAll('[data-appearance="primary"]')];
  const one = (key: string, take: 'none' | 'open' | 'done') => {
    const [none, open, done] = sampleCards();
    const source = take === 'none' ? none : take === 'open' ? open : done;
    return { ...source!, listing: { ...source!.listing, key, title: `Test ${key}` } };
  };

  it('each card carries its own picture beside its text, and its title has no number', () => {
    render(<TestsV2Overview cards={sampleCards()} />);
    const pictures = { personality: 'rays', 'values-why': 'path', 'strengths-career': 'map' } as const;
    for (const [key, name] of Object.entries(pictures)) {
      const card = document.querySelector(`[data-test-card="${key}"]`)!;
      expect(card.querySelector(`[data-test-art="${name}"]`)).toHaveAttribute('aria-hidden', 'true');
    }
    expect(screen.queryByRole('heading', { name: /^\d\. / })).not.toBeInTheDocument();
  });

  it('archetype and shadow carries the dial, brand perception the mirror with its three people', () => {
    render(<TestsV2Overview cards={[one('archetype-shadow', 'none'), one('brand-perception', 'none')]} />);
    expect(document.querySelector('[data-test-card="archetype-shadow"] [data-test-art="dial"]')).not.toBeNull();
    const mirror = document.querySelector('[data-test-card="brand-perception"] [data-test-art="mirror"]')!;
    expect(mirror.querySelector('svg')!.querySelectorAll('[data-glimpse]')).toHaveLength(3);
  });

  it('before any test: the first is marked Start here, and its Start is the only primary action', () => {
    render(<TestsV2Overview cards={[one('personality', 'none'), one('values-why', 'none')]} />);
    const marks = document.querySelectorAll('[data-next-test]');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent(NEXT_MARKS['start-here']);
    expect(marks[0]!.closest('[data-test-card]')).toHaveAttribute('data-test-card', 'personality');
    expect(primaries()).toEqual([screen.getByRole('link', { name: 'Start Test personality' })]);
    expect(screen.getByRole('link', { name: 'Start Test values-why' })).toHaveAttribute('data-appearance', 'secondary');
  });

  it('once a test is begun: the first one not done is Your next test, and its action alone is primary', () => {
    render(<TestsV2Overview cards={sampleCards()} />);
    const marks = document.querySelectorAll('[data-next-test]');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent(NEXT_MARKS.next);
    expect(primaries()).toEqual([screen.getByRole('link', { name: /^Start Sample: your personality/ })]);
    expect(screen.getByRole('link', { name: /^Continue/ })).toHaveAttribute('data-appearance', 'secondary');
    expect(screen.getByRole('link', { name: /^Open/ })).toHaveAttribute('data-appearance', 'secondary');
  });

  it('a test in progress after a done one is the next, with Continue', () => {
    render(<TestsV2Overview cards={[one('personality', 'done'), one('values-why', 'open')]} />);
    expect(document.querySelector('[data-next-test]')!.closest('[data-test-card]')).toHaveAttribute(
      'data-test-card',
      'values-why',
    );
    expect(primaries()).toEqual([screen.getByRole('link', { name: 'Continue Test values-why' })]);
  });

  it('once every test is done, none is marked and nothing is primary', () => {
    render(<TestsV2Overview cards={[one('personality', 'done'), one('values-why', 'done')]} />);
    expect(document.querySelector('[data-next-test]')).toBeNull();
    expect(primaries()).toEqual([]);
  });

  it('counts a test done once its take is finished, at whichever level', () => {
    const [none, open, done] = sampleCards();
    expect([none, open, done].map((card) => v2State(card!))).toEqual(['not_started', 'in_progress', 'completed']);
  });
});
