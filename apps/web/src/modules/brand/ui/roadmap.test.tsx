// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE, ALL_TAKEN, ANALYSES, PROFILE, RECORDS, SESSIONS, analysisSummary } from '@test/fakes/brand';
import { V2_LISTING, myV2Test, v2Take } from '@test/fakes/brand-v2';
import type { FiveTestRead } from '../domain/five-tests';
import { testCards } from '../domain/history';
import { TEST_KEYS } from '../domain/instrument-v2';
import type { TakeV2 } from '../domain/session-v2';
import { type LaterPage, journey } from '../domain/journey';
import { type RoadmapInputs, roadmap } from '../domain/roadmap';
import { BRAND_ROUTES } from '../domain/routes';
import type { BrandStage } from '../domain/stages';
import { startTest } from '../server/actions';
import { sectionAnchor } from './book-reader';
import {
  EARLIER_TESTS_NOTE,
  EXTENSION_OPTIONAL,
  JOURNEY_MAP_LEAD,
  NON_CLINICAL_NOTE,
  OVERVIEW_EMPTY,
  OVERVIEW_EMPTY_FIVE,
  ROADMAP_INCOMPLETE,
  SAMPLE_V2_NOTE,
  STEP_SOON,
} from './content';
import { BrandRoadmap, testV2State } from './roadmap';

vi.mock('../server/actions', () => ({ startTest: vi.fn() }));
const start = vi.mocked(startTest);

const NOTHING: RoadmapInputs = { cards: null, analyses: null, primary: null };
const at = (stage: BrandStage, inputs: RoadmapInputs = NOTHING, built?: Record<LaterPage, boolean>) =>
  roadmap(journey({ ...PROFILE, stage }, built), inputs);
const ALL_THREE = [analysisSummary('archetype'), analysisSummary('personality'), analysisSummary('professional')];

/** The roadmap's steps, in order. */
const steps = () => within(screen.getByRole('region', { name: 'Your journey, step by step' })).getAllByRole('listitem');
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

    expect(screen.getByRole('heading', { level: 1, name: 'Your journey' })).toBeInTheDocument();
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
    // Assistive technology reaches the page again just after the dialog closes, as in a browser.
    await userEvent.click(await within(values).findByRole('button', { name: 'Retake Values' }));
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

describe('BrandRoadmap on the five tests (#635)', () => {
  const FIVE = { five: true, fiveDone: false } as const;
  const reads = (take: TakeV2 | null): FiveTestRead[] =>
    TEST_KEYS.map((key) => ({ listing: { ...V2_LISTING, key }, test: myV2Test(take) }));
  const onRoadmap = (stage: BrandStage, inputs: Partial<RoadmapInputs>, tests = FIVE) =>
    roadmap(journey({ ...PROFILE, stage }, undefined, tests), { ...NOTHING, testsSwitch: 'on', ...inputs });

  it('lists the five tests with each one’s level and progress, its page and its results', () => {
    const mixed = reads(null).map((one, index) => ({
      ...one,
      test: myV2Test(
        index === 0
          ? v2Take({ status: 'completed', completedAt: '2026-12-09T10:00:00Z' })
          : index === 1
            ? v2Take({ level: 'advanced' })
            : index === 2
              ? v2Take({ answers: { v01: 5 } })
              : null,
      ),
    }));
    render(<BrandRoadmap roadmap={onRoadmap('testing', { testsV2: mixed })} />);
    const tests = within(step(/Five tests/)).getByRole('list', { name: 'Your five tests' });
    const items = within(tests).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[0]).toHaveTextContent(/^PersonalityBasic done on /);
    expect(within(items[0]!).getByRole('link', { name: 'Open Personality' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/personality',
    );
    expect(within(items[0]!).getByRole('link', { name: 'See results of Personality' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/personality/results',
    );
    expect(items[1]).toHaveTextContent(/Basic done\. Advanced in progress: \d+ of \d+ answered/);
    expect(within(items[1]!).getByRole('link', { name: 'Continue Values and why' })).toBeInTheDocument();
    expect(within(items[1]!).getByRole('link', { name: 'See results of Values and why' })).toBeInTheDocument();
    expect(items[2]).toHaveTextContent(/Basic in progress: \d+ of \d+ answered/);
    expect(within(items[2]!).queryByRole('link', { name: /See results/ })).not.toBeInTheDocument();
    expect(items[3]).toHaveTextContent('Not started');
    expect(within(items[3]!).getByRole('link', { name: 'Start Archetype and shadow' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/archetype-shadow',
    );
    // No old tests' list, no Retake, and still one primary button: the step to do now.
    expect(screen.queryByRole('list', { name: 'Your four tests' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Retake/ })).not.toBeInTheDocument();
    expect(document.querySelectorAll('[data-appearance="primary"]')).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Your next step' })).toHaveTextContent('Step 2 of 7: Five tests');
    expect(screen.getByRole('link', { name: 'Continue your tests' })).toHaveAttribute('href', '/brand/tests/v2');
  });

  it('keeps the four first tests a person began as their earlier tests, with their results and no retake', () => {
    render(
      <BrandRoadmap roadmap={onRoadmap('tested', { testsV2: reads(null), cards: testCards(ACTIVE, ALL_TAKEN) })} />,
    );
    const earlier = within(step(/Five tests/)).getByRole('list', { name: 'Your earlier tests' });
    expect(within(earlier).getAllByRole('listitem')).toHaveLength(4);
    expect(within(earlier).getByRole('link', { name: 'See results of Archetypes' })).toHaveAttribute(
      'href',
      `/brand/tests/${SESSIONS.second}/results`,
    );
    expect(within(earlier).queryByRole('button', { name: /^Retake/ })).not.toBeInTheDocument();
    expect(screen.getByText(EARLIER_TESTS_NOTE)).toBeInTheDocument();
    // The four done before the switch keep step 2 done: the interview is the step to do now.
    expect(screen.getByRole('link', { name: 'Start your interview' })).toHaveAttribute('href', '/brand/interview');
  });

  it('says what the journey begins with to a person who never started', () => {
    render(<BrandRoadmap roadmap={roadmap(journey(null, undefined, FIVE), { ...NOTHING, testsV2: null })} />);
    expect(screen.getByRole('region', { name: 'Start here' })).toHaveTextContent(OVERVIEW_EMPTY_FIVE);
  });

  it('points to the five tests’ sample while the switch is sample, beside the four tests', () => {
    const map = roadmap(journey({ ...PROFILE, stage: 'testing' }), {
      ...NOTHING,
      cards: testCards(ACTIVE, RECORDS),
      testsSwitch: 'sample',
    });
    render(<BrandRoadmap roadmap={map} />);
    const tests = step(/Four tests/);
    expect(within(tests).getByRole('list', { name: 'Your four tests' })).toBeInTheDocument();
    expect(within(tests).getByText(SAMPLE_V2_NOTE)).toBeInTheDocument();
    expect(within(tests).getByRole('link', { name: 'See the sample of the five tests' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/sample',
    );
    const samples = within(tests).getByRole('list', { name: 'The five tests’ sample results' });
    expect(within(samples).getByRole('link', { name: 'Sample results of Brand perception' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/sample/results?test=brand-perception&level=basic',
    );
  });

  it('shows the four tests alone while the switch is off', () => {
    const map = roadmap(journey({ ...PROFILE, stage: 'testing' }), {
      ...NOTHING,
      cards: testCards(ACTIVE, RECORDS),
      testsSwitch: 'off',
    });
    render(<BrandRoadmap roadmap={map} />);
    expect(screen.getByRole('list', { name: 'Your four tests' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Your five tests' })).not.toBeInTheDocument();
    expect(screen.queryByText(SAMPLE_V2_NOTE)).not.toBeInTheDocument();
  });

  it('words a test of the five in each state', () => {
    const base = { key: 'personality', name: 'Personality', href: '/x', results: null, progress: null } as const;
    expect(testV2State({ ...base, state: 'not_started', level: 'basic', finished: null, doneAt: null })).toBe(
      'Not started',
    );
    expect(testV2State({ ...base, state: 'in_progress', level: 'basic', finished: null, doneAt: null })).toBe(
      'Basic in progress',
    );
    expect(testV2State({ ...base, state: 'done', level: 'advanced', finished: 'advanced', doneAt: null })).toBe(
      'Advanced done',
    );
  });
});

describe('BrandRoadmap with the map (#736)', () => {
  it('shows the map first, and no card for the step to do now, whose button the map’s note holds', () => {
    render(
      <BrandRoadmap
        roadmap={at('started')}
        journey={<section aria-label="Your journey’s map">The map, with its one button</section>}
      />,
    );
    const map = screen.getByRole('region', { name: 'Your journey’s map' });
    expect(map).toHaveTextContent('The map, with its one button');
    expect(screen.queryByRole('region', { name: 'Your next step' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Start here' })).not.toBeInTheDocument();
    // The list stays below the map.
    expect(steps()).toHaveLength(8);
    expect(map.compareDocumentPosition(steps()[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the brand at a glance after the map once the book is ready', () => {
    render(
      <BrandRoadmap
        roadmap={at('book_ready', { ...NOTHING, analyses: ALL_THREE })}
        journey={<section aria-label="Your journey’s map">The road so far</section>}
      />,
    );
    const map = screen.getByRole('region', { name: 'Your journey’s map' });
    const glance = screen.getByRole('region', { name: 'Your brand at a glance' });
    expect(map.compareDocumentPosition(glance) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('region', { name: 'What comes next' })).toBeInTheDocument();
  });

  it('shows the card of the step to do now when there is no map (the five tests)', () => {
    render(<BrandRoadmap roadmap={at('started')} />);
    expect(screen.getByRole('region', { name: 'Your next step' })).toBeInTheDocument();
  });
});

describe('the journey’s title and lead with its map (#736)', () => {
  it('sets the title in display type and the short lead of the pocket atlas, so the map comes first on a phone', () => {
    render(<BrandRoadmap roadmap={at('started')} journey={<section aria-label="Your journey’s map" />} />);
    const title = screen.getByRole('heading', { level: 1, name: 'Your journey' });
    expect(title.nextElementSibling).toHaveTextContent(JOURNEY_MAP_LEAD);
  });

  it('keeps the longer lead without a map (the five tests), and the ready lead once the book is ready', () => {
    const { unmount } = render(<BrandRoadmap roadmap={at('started')} />);
    expect(screen.queryByText(JOURNEY_MAP_LEAD)).not.toBeInTheDocument();
    unmount();
    render(<BrandRoadmap roadmap={at('book_ready')} journey={<section aria-label="Your journey’s map" />} />);
    expect(screen.queryByText(JOURNEY_MAP_LEAD)).not.toBeInTheDocument();
  });
});
