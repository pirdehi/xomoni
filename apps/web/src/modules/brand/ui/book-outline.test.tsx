// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BOOK_SECTIONS } from '../domain/book';
import { bookOutline } from '../domain/book-outline';
import { BUILT_PAGES, FOUR_TESTS, type JourneyTests, journey } from '../domain/journey';
import { BRAND_CONSENT_VERSION } from '../domain/start';
import { OUTLINE_COVER_NOTE, OUTLINE_LEAD, PREMIUM, readyText } from './book-content';
import { BookOutlineView } from './book-outline';

/** The outline of a person at `stage` (null: never started), on the four tests unless `tests` says otherwise. */
function outlineAt(stage: string | null, tests: JourneyTests = FOUR_TESTS, finished: number | null = null) {
  const profile =
    stage === null
      ? null
      : {
          stage,
          goal: 'Be known for product design',
          role: 'Designer',
          careerStage: 'mid',
          consentAt: '2026-12-01T10:00:00.000Z',
          consentVersion: BRAND_CONSENT_VERSION,
        };
  return bookOutline(journey(profile, BUILT_PAGES, tests), finished);
}

const steps = () =>
  within(screen.getByRole('region', { name: 'The steps that fill your book' })).getAllByRole('listitem');
const contents = () => within(screen.getByRole('region', { name: 'Your book' })).getAllByRole('listitem');

describe('your brand book before it can be written (#760)', () => {
  it('opens as an empty book: its title, its edition, and how many sections are ready', () => {
    render(<BookOutlineView outline={outlineAt('started')} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your brand book' })).toBeInTheDocument();
    expect(screen.getAllByText('Free edition').length).toBeGreaterThan(0);
    expect(screen.getByText(OUTLINE_LEAD)).toBeInTheDocument();
    expect(screen.getByText(readyText(2, 20))).toBeInTheDocument();
    const meter = screen.getByRole('progressbar', { name: 'Sections ready' });
    expect(meter).toHaveAttribute('aria-valuenow', '2');
    expect(meter).toHaveAttribute('aria-valuemax', '20');
    expect(meter).toHaveAttribute('aria-valuetext', '2 of 20 sections ready');
  });

  it('shows the five steps in order, each done, the one to do now, or waiting', () => {
    render(<BookOutlineView outline={outlineAt('started')} />);
    const items = steps();
    expect(items.map((item) => within(item).getByRole('heading', { level: 3 }).textContent)).toEqual([
      'Goal and consent',
      'Discovery',
      'Interview',
      'Analysis',
      'Write your book',
    ]);
    expect(within(items[0] as HTMLElement).getByText('Done')).toBeInTheDocument();
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(within(items[1] as HTMLElement).getByText('Next')).toBeInTheDocument();
    expect(within(items[2] as HTMLElement).getByText('Waiting')).toBeInTheDocument();
    expect(within(items[4] as HTMLElement).getByText('Writes all 20')).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText('Fills 5 sections')).toBeInTheDocument();
  });

  it('gives only the step to do now its way on', () => {
    render(<BookOutlineView outline={outlineAt('started')} />);
    const ways = steps().flatMap((item) => within(item).queryAllByRole('link'));
    expect(ways.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([['Take your tests', '/tests']]);
  });

  it('says how many of the five tests are finished, and leads to them', () => {
    render(<BookOutlineView outline={outlineAt('started', { five: true, fiveDone: false }, 2)} />);
    const discovery = steps()[1] as HTMLElement;
    expect(within(discovery).getByText('2 of 5 tests finished')).toBeInTheDocument();
    expect(within(discovery).getByRole('link', { name: 'Take your tests' })).toHaveAttribute('href', '/tests/v2');
  });

  it('lists the twenty sections in the book’s order, each ready or with the step it needs', () => {
    render(<BookOutlineView outline={outlineAt('started')} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Contents' })).toBeInTheDocument();
    const lines = contents();
    expect(lines).toHaveLength(20);
    expect(lines.map((line) => line.textContent)).toEqual(
      BOOK_SECTIONS.map((section, index) => {
        const number = String(index + 1).padStart(2, '0');
        const mark =
          section.key === 'cover' || section.key === 'story'
            ? 'Ready'
            : ['primary-archetype', 'secondary-archetype', 'personality', 'values', 'strengths'].includes(section.key)
              ? 'Needs Discovery'
              : ['identity-prism', 'audience', 'positioning', 'promise-proof'].includes(section.key)
                ? 'Needs Interview'
                : 'Needs Analysis';
        return `${number}${section.title}${mark}`;
      }),
    );
  });

  it('shows the cover blank, and what a section’s mark means', () => {
    render(<BookOutlineView outline={outlineAt(null)} />);
    expect(screen.getByText(OUTLINE_COVER_NOTE)).toBeInTheDocument();
    expect(screen.getByText(readyText(0, 20))).toBeInTheDocument();
    expect(contents().filter((line) => line.textContent.endsWith('Needs Goal'))).toHaveLength(2);
    expect(steps()[0]).toHaveAttribute('aria-current', 'step');
    expect(within(steps()[0] as HTMLElement).getByRole('link', { name: 'Start your brand book' })).toHaveAttribute(
      'href',
      '/start',
    );
  });

  it('ends with the Premium edition, locked', () => {
    render(<BookOutlineView outline={outlineAt('tested')} />);
    const premium = screen.getByRole('region', { name: PREMIUM.title });
    expect(within(premium).getByRole('img', { name: PREMIUM.locked })).toBeInTheDocument();
  });
});
