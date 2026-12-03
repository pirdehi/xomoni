// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PROFILE } from '@test/fakes/brand';
import { type LaterPage, journey } from '../domain/journey';
import type { BrandStage } from '../domain/stages';
import { EXTENSION_OPTIONAL, NON_CLINICAL_NOTE, OVERVIEW_EMPTY, STEP_SOON } from './content';
import { BrandOverview } from './overview';

const NONE_BUILT: Record<LaterPage, boolean> = { interview: false, analyses: false, book: false, coach: false };
const ALL_BUILT: Record<LaterPage, boolean> = { interview: true, analyses: true, book: true, coach: true };
const at = (stage: BrandStage, built = NONE_BUILT) => journey({ ...PROFILE, stage }, built);

const steps = () => within(screen.getByRole('list')).getAllByRole('listitem');

describe('BrandOverview (#544)', () => {
  it('greets a brand-new person calmly, with the start as the one button and nothing after it to open', () => {
    render(<BrandOverview journey={journey(null)} />);

    expect(screen.getByRole('heading', { level: 1, name: 'My Brand Book' })).toBeInTheDocument();
    const next = screen.getByRole('region', { name: 'Start here' });
    expect(next).toHaveTextContent(OVERVIEW_EMPTY);
    expect(within(next).getByRole('link', { name: 'Start your brand book' })).toHaveAttribute('href', '/brand/start');
    expect(steps()).toHaveLength(5);
    expect(steps()[0]).toHaveAttribute('aria-current', 'step');
    expect(within(steps()[0]!).getByText('Next')).toBeInTheDocument();
    // Only the start is a link: every later step waits.
    expect(
      within(screen.getByRole('list'))
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/brand/start']);
    expect(within(steps()[1]!).getByText('Later')).toBeInTheDocument();
  });

  it('shows what is done and the next step for a person on their way', () => {
    render(<BrandOverview journey={at('testing')} />);

    const next = screen.getByRole('region', { name: 'Your next step' });
    expect(within(next).getByRole('link', { name: 'Continue your tests' })).toHaveAttribute('href', '/brand/tests');
    expect(next).toHaveTextContent('Pick up where you stopped');
    expect(within(steps()[0]!).getByText('Done')).toBeInTheDocument();
    expect(within(steps()[0]!).getByRole('link', { name: 'Your goal and consent' })).toHaveAttribute(
      'href',
      '/brand/start',
    );
    expect(steps()[1]).toHaveAttribute('aria-current', 'step');
    expect(within(steps()[1]!).getByRole('link', { name: 'Four short tests' })).toHaveAttribute('href', '/brand/tests');
  });

  it('never links a step whose page isn’t open yet: it says it opens soon', () => {
    render(<BrandOverview journey={at('tested')} />);

    const next = screen.getByRole('region', { name: 'Your next step' });
    expect(within(next).queryByRole('link')).not.toBeInTheDocument();
    expect(next).toHaveTextContent(`Start your interview. ${STEP_SOON}`);
    expect(within(steps()[2]!).queryByRole('link')).not.toBeInTheDocument();
    expect(within(steps()[2]!).getByText('Soon')).toBeInTheDocument();
  });

  it('links the next step once its page is built', () => {
    render(<BrandOverview journey={at('interviewed', ALL_BUILT)} />);
    expect(screen.getByRole('link', { name: 'See your analyses' })).toHaveAttribute('href', '/brand/analyses');
  });

  it('says when the brand book is ready, and opens it', () => {
    render(<BrandOverview journey={at('book_edited', ALL_BUILT)} />);
    const next = screen.getByRole('region', { name: 'Your brand book is ready' });
    expect(within(next).getByRole('link', { name: 'Open your brand book' })).toHaveAttribute('href', '/brand/book');
    expect(steps().every((step) => within(step).queryByText('Done'))).toBe(true);
    expect(screen.queryByText('Next')).not.toBeInTheDocument();
  });

  it('asks a person whose consent is out of date to agree again', () => {
    render(<BrandOverview journey={journey({ ...PROFILE, consentVersion: 'brand-2020-01-01' })} />);
    expect(screen.getByRole('link', { name: 'Review and agree again' })).toHaveAttribute('href', '/brand/start');
  });

  it('says it is brand insight, not a diagnosis, and offers the extension as a later, optional step', () => {
    render(<BrandOverview journey={journey(null)} />);
    expect(screen.getByText(NON_CLINICAL_NOTE)).toBeInTheDocument();
    const extension = screen.getByRole('region', { name: 'Install the extension' });
    expect(extension).toHaveTextContent(EXTENSION_OPTIONAL);
    expect(within(extension).getByRole('link', { name: 'Install the extension' })).toHaveAttribute('href', '/welcome');
  });
});

describe('the brand at a glance on the overview (#566)', () => {
  it('sits right under the next step once the book is ready', () => {
    render(
      <BrandOverview
        journey={at('book_ready', ALL_BUILT)}
        glance={<section aria-label="Your brand at a glance">The glance</section>}
      />,
    );
    const glance = screen.getByRole('region', { name: 'Your brand at a glance' });
    expect(glance).toHaveTextContent('The glance');
    // Before the journey: the card comes straight after the next step's.
    const next = screen.getByRole('region', { name: 'Your brand book is ready' });
    expect(next.compareDocumentPosition(glance) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const journeyList = screen.getByRole('region', { name: 'Your journey' });
    expect(glance.compareDocumentPosition(journeyList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is not there without one', () => {
    render(<BrandOverview journey={at('analysed', ALL_BUILT)} />);
    expect(screen.queryByRole('region', { name: 'Your brand at a glance' })).toBeNull();
  });
});
