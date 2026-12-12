// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE, ALL_TAKEN, ANALYSES, PROFILE, RECORDS, SESSIONS, analysisSummary } from '@test/fakes/brand';
import { testCards } from '../domain/history';
import { type LaterPage, journey } from '../domain/journey';
import { type RoadmapInputs, roadmap } from '../domain/roadmap';
import { BRAND_ROUTES } from '../domain/routes';
import type { BrandStage } from '../domain/stages';
import { startTest } from '../server/actions';
import { sectionAnchor } from './book-reader';
import { EXTENSION_OPTIONAL, NON_CLINICAL_NOTE, OVERVIEW_EMPTY, ROADMAP_INCOMPLETE, STEP_SOON } from './content';
import { BrandRoadmap } from './roadmap';

vi.mock('../server/actions', () => ({ startTest: vi.fn() }));
const start = vi.mocked(startTest);

const NOTHING: RoadmapInputs = { cards: null, analyses: null, primary: null };
const at = (stage: BrandStage, inputs: RoadmapInputs = NOTHING, built?: Record<LaterPage, boolean>) =>
  roadmap(journey({ ...PROFILE, stage }, built), inputs);
const ALL_THREE = [analysisSummary('archetype'), analysisSummary('personality'), analysisSummary('professional')];

/** The roadmap's steps, in order. */
const steps = () => within(screen.getByRole('region', { name: 'Your roadmap' })).getAllByRole('listitem');
/** One step by its title. */
const step = (title: string | RegExp) =>
  steps().find((item) => within(item).queryByRole('heading', { level: 3, name: title }))!;

describe('BrandRoadmap (#565)', () => {
  beforeEach(() => {
    start.mockReset();
    start.mockResolvedValue({});
  });

  it('greets a person who never started with the whole way, and the start as the one primary button', () => {
    render(<BrandRoadmap roadmap={roadmap(journey(null), NOTHING)} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Your brand roadmap' })).toBeInTheDocument();
    const now = screen.getByRole('region', { name: 'Start here' });
    expect(now).toHaveTextContent('Step 1 of 7: Your goal and consent');
    expect(now).toHaveTextContent(OVERVIEW_EMPTY);
    expect(within(now).getByRole('link', { name: 'Start your brand book' })).toHaveAttribute('href', '/brand/start');
    // One primary button on the page.
    expect(document.querySelectorAll('[data-appearance="primary"]')).toHaveLength(1);
    expect(steps()).toHaveLength(8);
    expect(steps()[0]).toHaveAttribute('aria-current', 'step');
    expect(within(steps()[0]!).getByText('Now')).toBeInTheDocument();
    for (const later of steps().slice(1, 7)) expect(within(later).getByText('Next')).toBeInTheDocument();
    expect(within(steps()[7]!).getByText('Not open yet')).toBeInTheDocument();
    expect(screen.getByText('0 of 7 steps done')).toBeInTheDocument();
  });

  it('says what each step gives and how long it takes', () => {
    render(<BrandRoadmap roadmap={roadmap(journey(null), NOTHING)} />);
    expect(step(/Your goal and consent/)).toHaveTextContent('About 2 minutes');
    expect(step(/Four tests/)).toHaveTextContent('About 25 minutes in all');
    expect(step(/The interview with the brand AI/)).toHaveTextContent('About 10 minutes');
    expect(step(/Your analyses/)).toHaveTextContent('Up to a minute each to make');
    expect(step(/Your 20-section brand book/)).toHaveTextContent('A few minutes to make');
    expect(step(/Your visual identity/)).toHaveTextContent('Part of your brand book');
    expect(step(/Your goals and 90-day plan/)).toHaveTextContent('Part of your brand book');
    expect(step(/Coming next: content help on LinkedIn and X/)).toHaveTextContent('It isn’t open yet.');
  });

  it('shows the four tests as sub-steps with their state, Continue, results and Retake', async () => {
    render(<BrandRoadmap roadmap={at('testing', { ...NOTHING, cards: testCards(ACTIVE, RECORDS) })} />);

    const now = screen.getByRole('region', { name: 'Your next step' });
    expect(within(now).getByRole('link', { name: 'Continue your tests' })).toHaveAttribute('href', '/brand/tests');
    const tests = within(step(/Four tests/)).getByRole('list', { name: 'Your four tests' });
    const items = within(tests).getAllByRole('listitem');
    expect(items.map((item) => within(item).getAllByRole('paragraph')[0]!.textContent)).toEqual([
      'Archetypes',
      'Personality (Big Five)',
      'Values',
      'Professional',
    ]);
    expect(items[0]).toHaveTextContent('In progress: 3 of 12 answered');
    expect(within(items[0]!).getByRole('link', { name: 'Continue Archetypes' })).toHaveAttribute(
      'href',
      `/brand/tests/${SESSIONS.open}`,
    );
    expect(within(items[0]!).getByRole('link', { name: 'See results of Archetypes' })).toHaveAttribute(
      'href',
      `/brand/tests/${SESSIONS.second}/results`,
    );
    expect(items[1]).toHaveTextContent('Not started');
    expect(within(items[1]!).queryByRole('link')).not.toBeInTheDocument();
    // A test with a take in progress has no Retake.
    expect(within(items[0]!).queryByRole('button', { name: /Retake/ })).not.toBeInTheDocument();
    // The primary button is the step's, never a sub-step's.
    expect(document.querySelectorAll('[data-appearance="primary"]')).toHaveLength(1);
    await Promise.resolve();
  });

  it('retakes a finished test from its sub-step only after the dialog, which Cancel closes doing nothing', async () => {
    render(<BrandRoadmap roadmap={at('tested', { ...NOTHING, cards: testCards(ACTIVE, ALL_TAKEN) })} />);

    const values = within(step(/Four tests/))
      .getAllByRole('listitem')
      .find((item) => item.textContent.startsWith('Values'))!;
    expect(values).toHaveTextContent('Done on 1 December 2026');
    await userEvent.click(within(values).getByRole('button', { name: 'Retake Values' }));
    const dialog = await screen.findByRole('dialog', { name: 'Retake Values?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(start).not.toHaveBeenCalled();
    await userEvent.click(within(values).getByRole('button', { name: 'Retake Values' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Retake the test' }));
    expect(start).toHaveBeenCalledWith('values');
  });

  it('shows the three analyses, each made or not, with its page', () => {
    render(<BrandRoadmap roadmap={at('interviewed', { ...NOTHING, analyses: [analysisSummary('archetype')] })} />);
    const list = within(step(/Your analyses/)).getByRole('list', { name: 'Your three analyses' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Archetype analysisMadeRead your archetype analysis',
      'Personality analysisNot made yet',
      'Professional analysisNot made yet',
    ]);
    expect(within(items[0]!).getByRole('link')).toHaveAttribute('href', `/brand/analyses/${ANALYSES.archetype}`);
  });

  it('shows the milestones as what the book will give, without a link, until the book is ready', () => {
    render(<BrandRoadmap roadmap={at('analysed')} />);
    for (const title of [/Your visual identity/, /Your goals and 90-day plan/]) {
      expect(within(step(title)).queryByRole('link')).not.toBeInTheDocument();
      expect(within(step(title)).getByText('Next')).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Make your brand book' })).toHaveAttribute('href', '/brand/book');
    expect(screen.queryByRole('region', { name: 'Your brand at a glance' })).not.toBeInTheDocument();
  });

  it('once the book is ready: the glance first with the primary archetype, then what comes next, all done', () => {
    render(
      <BrandRoadmap
        roadmap={at('book_ready', {
          cards: testCards(ACTIVE, ALL_TAKEN),
          analyses: ALL_THREE,
          primary: { name: 'The Fox', description: 'Quick and curious.' },
        })}
      />,
    );

    expect(screen.getByText('Your brand book is ready. Here is your brand at a glance, and what comes next.'));
    const glance = screen.getByRole('region', { name: 'Your brand at a glance' });
    expect(glance).toHaveAttribute('data-slot', 'brand-glance');
    expect(glance).toHaveTextContent('Your primary archetypeThe FoxQuick and curious.');
    expect(within(glance).getByRole('link', { name: 'Read your archetype analysis' })).toHaveAttribute(
      'href',
      `/brand/analyses/${ANALYSES.archetype}`,
    );
    expect(within(glance).getByRole('link', { name: 'See your visual identity' })).toHaveAttribute(
      'href',
      `${BRAND_ROUTES.book}#${sectionAnchor('visual')}`,
    );
    expect(within(glance).getByRole('link', { name: 'See your 90-day plan' })).toHaveAttribute(
      'href',
      `${BRAND_ROUTES.book}#${sectionAnchor('plan-90')}`,
    );
    expect(within(glance).getByRole('link', { name: 'Open your brand book' })).toHaveAttribute('href', '/brand/book');
    expect(document.querySelectorAll('[data-appearance="primary"]')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Your next step' })).not.toBeInTheDocument();

    const next = screen.getByRole('region', { name: 'What comes next' });
    expect(next).toHaveTextContent('Content help on LinkedIn and X isn’t open yet.');
    expect(within(next).getByRole('link', { name: 'Ask your brand coach' })).toHaveAttribute('href', '/brand/coach');
    expect(within(next).getByRole('link', { name: 'Open X in My Channels' })).toHaveAttribute('href', '/dashboard');

    expect(screen.getByText('7 of 7 steps done')).toBeInTheDocument();
    expect(within(step(/Your visual identity/)).getByRole('link', { name: 'See your visual identity' })).toBeVisible();
    expect(within(step(/Coming next/)).getByText('Not open yet')).toBeInTheDocument();
    expect(within(step(/Coming next/)).queryByRole('link')).not.toBeInTheDocument();
  });

  it('puts the glance card it is given first once the book is ready, in place of its own (#566)', () => {
    render(
      <BrandRoadmap
        roadmap={at('book_ready')}
        glance={
          <section aria-label="The card">
            <p>Palette and fonts</p>
          </section>
        }
      />,
    );
    const card = screen.getByRole('region', { name: 'The card' });
    expect(card).toHaveTextContent('Palette and fonts');
    expect(screen.queryByRole('region', { name: 'Your brand at a glance' })).not.toBeInTheDocument();
    const next = screen.getByRole('region', { name: 'What comes next' });
    expect(card.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no glance card before the book is ready, even when given one', () => {
    render(<BrandRoadmap roadmap={at('analysed')} glance={<section aria-label="The card" />} />);
    expect(screen.queryByRole('region', { name: 'The card' })).not.toBeInTheDocument();
  });

  it('keeps the glance when the archetype can’t be shown, saying where it is', () => {
    render(<BrandRoadmap roadmap={at('book_edited')} />);
    const glance = screen.getByRole('region', { name: 'Your brand at a glance' });
    expect(glance).toHaveTextContent('Your archetype is in your brand book and your archetype analysis.');
    expect(within(glance).queryByRole('link', { name: 'Read your archetype analysis' })).not.toBeInTheDocument();
  });

  it('never links a step whose page isn’t open yet: it says it opens soon', () => {
    const none = { interview: false, analyses: false, book: false, coach: false };
    render(<BrandRoadmap roadmap={at('tested', NOTHING, none)} />);
    const now = screen.getByRole('region', { name: 'Your next step' });
    expect(within(now).queryByRole('link')).not.toBeInTheDocument();
    expect(now).toHaveTextContent(`Start your interview. ${STEP_SOON}`);
    expect(within(step(/Your analyses/)).getByText('Not open yet')).toBeInTheDocument();
  });

  it('asks a person whose consent is out of date to agree again', () => {
    render(<BrandRoadmap roadmap={roadmap(journey({ ...PROFILE, consentVersion: 'brand-2020-01-01' }), NOTHING)} />);
    expect(screen.getByRole('link', { name: 'Review and agree again' })).toHaveAttribute('href', '/brand/start');
  });

  it('says when part of it couldn’t be loaded, and reloads on request', async () => {
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => undefined);
    render(<BrandRoadmap roadmap={at('testing')} incomplete />);
    expect(screen.getByText(ROADMAP_INCOMPLETE)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalled();
    reload.mockRestore();
  });

  it('says it is brand insight, not a diagnosis, and offers the extension as optional', () => {
    render(<BrandRoadmap roadmap={roadmap(journey(null), NOTHING)} />);
    expect(screen.getByText(NON_CLINICAL_NOTE)).toBeInTheDocument();
    const extension = screen.getByRole('region', { name: 'Install the extension' });
    expect(extension).toHaveTextContent(EXTENSION_OPTIONAL);
    expect(within(extension).getByRole('link', { name: 'Install the extension' })).toHaveAttribute('href', '/welcome');
  });

  it('shows text as text: nothing a stored name holds becomes markup', () => {
    const map = at('book_ready', {
      ...NOTHING,
      primary: { name: '<img src=x onerror=alert(1)>', description: '<b>bold</b>' },
    });
    const { container } = render(<BrandRoadmap roadmap={map} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  });
});
