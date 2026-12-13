// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Component, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from '@test/fakes/navigation';
import { ANALYSES, BASIS, analysisSummary } from '@test/fakes/brand';
import { type AnalysisSummary, analysisCards } from '../domain/analyses';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { generateAnalysis, regenerateAnalysis } from '../server/actions';
import type { TestResultLink } from '../domain/results-list';
import { AnalysesOverview, resultLine } from './analyses';
import { EARLIER_RESULTS_NOTE, NOT_A_DIAGNOSIS, RESULTS_LEAD } from './content';

vi.mock('../server/actions', () => ({ generateAnalysis: vi.fn(), regenerateAnalysis: vi.fn() }));
const generate = vi.mocked(generateAnalysis);
const regenerate = vi.mocked(regenerateAnalysis);

const card = (name: string) => screen.getByRole('region', { name });
// After a Fluent dialog closes, the page stays hidden from assistive technology a moment (#674): find it again.
const cardShown = (name: string) => screen.findByRole('region', { name });
const made = (kind: AnalysisSummary['kind'], id: string = ANALYSES[kind]) => ({
  analysis: analysisSummary(kind, { id, createdAt: '2026-12-02T10:00:00Z' }),
});
const RETAKEN = { ...BASIS, sessions: { ...BASIS.sessions, values: 'values-2' } };
const ALL = [analysisSummary('archetype'), analysisSummary('personality'), analysisSummary('professional')];

beforeEach(() => {
  generate.mockReset();
  regenerate.mockReset();
  router.refresh.mockReset();
  generate.mockImplementation((kind) => Promise.resolve(made(kind as AnalysisSummary['kind'])));
  regenerate.mockImplementation((kind) => Promise.resolve(made(kind as AnalysisSummary['kind'], ANALYSES.older)));
});

describe('the analyses’ page (#542): the first visit', () => {
  it('makes the three one after another, each with its progress, then reads the list again', async () => {
    render(<AnalysesOverview cards={analysisCards([], BASIS)} interviewOutdated={false} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your analyses' })).toBeInTheDocument();
    expect(screen.getByText(NOT_A_DIAGNOSIS)).toBeInTheDocument();
    for (const name of ['Archetype analysis', 'Personality analysis', 'Professional analysis'])
      expect(
        await within(card(name)).findByRole('link', { name: `Read your ${name.toLowerCase()}` }),
      ).toBeInTheDocument();
    expect(generate.mock.calls).toEqual([['archetype'], ['personality'], ['professional']]);
    expect(screen.getByRole('status')).toHaveTextContent('3 of 3 ready.');
    expect(
      within(card('Archetype analysis')).getByRole('link', { name: 'Read your archetype analysis' }),
    ).toHaveAttribute('href', `/brand/analyses/${ANALYSES.archetype}`);
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('shows each one waiting its turn, then being made', async () => {
    let finish: (() => void) | undefined;
    generate.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve(made('archetype')))));
    render(<AnalysesOverview cards={analysisCards([], BASIS)} interviewOutdated={false} />);
    expect(await within(card('Archetype analysis')).findByText('Making your archetype analysis…')).toBeInTheDocument();
    expect(within(card('Personality analysis')).getByText('Waiting its turn…')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Making your analyses: 0 of 3 ready.');
    finish?.();
    expect(await within(card('Professional analysis')).findByRole('link')).toBeInTheDocument();
  });

  it('keeps the others when one fails, and Try again makes just that one', async () => {
    generate.mockImplementation((kind) =>
      Promise.resolve(
        kind === 'personality' ? { error: BRAND_PROBLEM_MESSAGES.ai_busy, problem: 'ai_busy' } : made(kind as never),
      ),
    );
    render(<AnalysesOverview cards={analysisCards([], BASIS)} interviewOutdated={false} />);
    expect(await within(card('Personality analysis')).findByRole('alert')).toHaveTextContent(
      BRAND_PROBLEM_MESSAGES.ai_busy,
    );
    expect(await within(card('Professional analysis')).findByRole('link')).toBeInTheDocument();
    expect(within(card('Archetype analysis')).getByRole('link')).toBeInTheDocument();
    generate.mockImplementation((kind) => Promise.resolve(made(kind as never)));
    await userEvent.click(within(card('Personality analysis')).getByRole('button', { name: 'Try again' }));
    expect(await within(card('Personality analysis')).findByRole('link')).toBeInTheDocument();
    expect(generate).toHaveBeenCalledTimes(4);
    expect(generate).toHaveBeenLastCalledWith('personality');
  });

  it('says come back tomorrow once the allowance is used, and failed when the request itself failed', async () => {
    generate.mockImplementation((kind) =>
      kind === 'archetype'
        ? Promise.resolve({ error: BRAND_PROBLEM_MESSAGES.ai_tomorrow, problem: 'ai_tomorrow' })
        : kind === 'personality'
          ? Promise.reject(new Error('offline'))
          : Promise.resolve({}),
    );
    render(<AnalysesOverview cards={analysisCards([], BASIS)} interviewOutdated={false} />);
    expect(await within(card('Archetype analysis')).findByRole('alert')).toHaveTextContent('Come back tomorrow');
    expect(await within(card('Personality analysis')).findByRole('alert')).toHaveTextContent(
      BRAND_PROBLEM_MESSAGES.failed,
    );
    expect(await within(card('Professional analysis')).findByRole('alert')).toHaveTextContent(
      BRAND_PROBLEM_MESSAGES.failed,
    );
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('makes only the missing ones after a reload: the tab closed before the rest were made', async () => {
    render(<AnalysesOverview cards={analysisCards([analysisSummary('archetype')], BASIS)} interviewOutdated={false} />);
    await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
    expect(generate.mock.calls).toEqual([['personality'], ['professional']]);
    expect(within(card('Archetype analysis')).getByText('Made on 1 December 2026.')).toBeInTheDocument();
  });
});

describe('the analyses’ page (#542): every analysis, kept', () => {
  it('asks for nothing when all three are there, and lists each with its date and every earlier one', () => {
    const older = analysisSummary('archetype', { id: ANALYSES.older, createdAt: '2026-11-20T10:00:00Z' });
    render(<AnalysesOverview cards={analysisCards([...ALL, older], BASIS)} interviewOutdated={false} />);
    expect(generate).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('3 of 3 ready.');
    const archetype = card('Archetype analysis');
    expect(within(archetype).getByText('Ready')).toBeInTheDocument();
    expect(within(archetype).getByRole('heading', { level: 3, name: 'Earlier versions, kept' })).toBeInTheDocument();
    expect(within(archetype).getByRole('link', { name: '20 November 2026 archetype analysis' })).toHaveAttribute(
      'href',
      `/brand/analyses/${ANALYSES.older}`,
    );
    expect(screen.queryByRole('button', { name: 'Update my analyses' })).not.toBeInTheDocument();
  });
});

describe('the analyses’ page (#542): after a retake', () => {
  it('marks them out of date and updates them after asking, keeping the old ones', async () => {
    render(<AnalysesOverview cards={analysisCards(ALL, RETAKEN)} interviewOutdated={false} />);
    expect(within(card('Archetype analysis')).getByText('Out of date')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Update my analyses' }));
    const dialog = await screen.findByRole('dialog', { name: 'Update your analyses?' });
    expect(dialog).toHaveTextContent('Your current analyses are kept');
    expect(regenerate).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Update my analyses' }));
    await waitFor(() => expect(regenerate).toHaveBeenCalledTimes(3));
    const archetype = await cardShown('Archetype analysis');
    expect(await within(archetype).findByRole('link', { name: 'Read your archetype analysis' })).toHaveAttribute(
      'href',
      `/brand/analyses/${ANALYSES.older}`,
    );
    expect(within(archetype).getByRole('link', { name: '1 December 2026 archetype analysis' })).toHaveAttribute(
      'href',
      `/brand/analyses/${ANALYSES.archetype}`,
    );
    expect(screen.queryByText('Out of date')).not.toBeInTheDocument();
    expect(generate).not.toHaveBeenCalled();
  });

  it('Cancel closes the dialog and updates nothing', async () => {
    render(<AnalysesOverview cards={analysisCards(ALL, RETAKEN)} interviewOutdated={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Update my analyses' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(regenerate).not.toHaveBeenCalled();
  });

  it('suggests retaking the interview when a test was retaken since it', () => {
    render(<AnalysesOverview cards={analysisCards(ALL, RETAKEN)} interviewOutdated />);
    expect(screen.getByRole('link', { name: 'Retake the interview' })).toHaveAttribute('href', '/brand/interview');
  });

  it('retries a failed update as an update', async () => {
    regenerate.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.ai_retry, problem: 'ai_retry' });
    render(
      <AnalysesOverview cards={analysisCards([analysisSummary('archetype')], RETAKEN)} interviewOutdated={false} />,
    );
    await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
    // The button is disabled until the two first ones are made, which can be a render after the second call.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Update my analyses' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Update my analyses' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Update my analyses' }),
    );
    const archetype = await cardShown('Archetype analysis');
    expect(await within(archetype).findByRole('alert')).toHaveTextContent('Try again');
    await userEvent.click(within(archetype).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(regenerate).toHaveBeenCalledTimes(2));
  });
});

describe('the analyses’ page (#542): security', () => {
  it('shows a title that looks like HTML as text, never as markup', () => {
    const html = '<img src=x onerror="alert(1)">';
    const { container } = render(
      <AnalysesOverview
        cards={analysisCards([analysisSummary('archetype', { title: html }), ...ALL.slice(1)], BASIS)}
        interviewOutdated={false}
      />,
    );
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('the analyses’ page (#542): where the server sends the person', () => {
  /** Stands in for Next.js's boundary: catches what the page throws while rendering. */
  class Boundary extends Component<{ children: ReactNode; onCatch: (error: unknown) => void }, { caught: boolean }> {
    override state = { caught: false };
    static getDerivedStateFromError() {
      return { caught: true };
    }
    override componentDidCatch(error: unknown) {
      this.props.onCatch(error);
    }
    override render() {
      return this.state.caught ? <p>Caught by the boundary</p> : this.props.children;
    }
  }

  it('passes a redirect the action asked for on to Next.js’s boundary, and stops making the rest', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;push;/brand/interview;303;' });
    generate.mockRejectedValueOnce(redirect);
    const caught = vi.fn();
    render(
      <Boundary onCatch={caught}>
        <AnalysesOverview cards={analysisCards([], BASIS)} interviewOutdated={false} />
      </Boundary>,
    );
    expect(await screen.findByText('Caught by the boundary')).toBeInTheDocument();
    expect(caught).toHaveBeenCalledWith(redirect);
    expect(generate).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });
});

describe('the analyses’ page: the way on (#543)', () => {
  it('leads on to the brand book once all three are ready, and not before', async () => {
    const { unmount } = render(<AnalysesOverview cards={analysisCards(ALL, BASIS)} interviewOutdated={false} />);
    expect(screen.getByRole('link', { name: 'Go on to your brand book' })).toHaveAttribute('href', '/brand/book');
    unmount();
    let finish: (() => void) | undefined;
    generate.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve(made('archetype')))));
    render(<AnalysesOverview cards={analysisCards([], BASIS)} interviewOutdated={false} />);
    expect(screen.queryByRole('link', { name: 'Go on to your brand book' })).not.toBeInTheDocument();
    finish?.();
    expect(await screen.findByRole('link', { name: 'Go on to your brand book' })).toBeInTheDocument();
  });
});

describe('My Analyses: every result (#635)', () => {
  const RESULTS: TestResultLink[] = [
    {
      key: 'personality',
      name: 'Personality',
      set: 'five',
      level: 'advanced',
      levelName: 'Advanced',
      finishedAt: '2026-12-09T10:00:00Z',
      href: '/brand/tests/v2/personality/results',
    },
    {
      key: 'values-why',
      name: 'Values and why',
      set: 'five',
      level: 'basic',
      levelName: 'Basic',
      finishedAt: null,
      href: '/brand/tests/v2/values-why/results',
    },
    {
      key: 'archetypes',
      name: 'Archetypes',
      set: 'four',
      level: null,
      levelName: null,
      finishedAt: '2026-11-30T10:00:00Z',
      href: '/brand/tests/s-1/results',
    },
  ];

  it('lists each test’s result after the analyses: the five’s with their level, then the earlier tests’', () => {
    render(<AnalysesOverview cards={analysisCards(ALL, BASIS)} interviewOutdated={false} results={RESULTS} />);
    const section = screen.getByRole('region', { name: 'Your test results' });
    expect(section).toHaveTextContent(RESULTS_LEAD);
    const five = within(section).getByRole('list', { name: 'Your five tests’ results' });
    expect(
      within(five)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringMatching(/^Personality: Advanced level, finished on .+See results of Personality$/),
      'Values and why: Basic levelSee results of Values and why',
    ]);
    expect(within(five).getByRole('link', { name: 'See results of Personality' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/personality/results',
    );
    const four = within(section).getByRole('list', { name: 'Your earlier tests’ results' });
    expect(within(four).getByRole('link', { name: 'See results of Archetypes' })).toHaveAttribute(
      'href',
      '/brand/tests/s-1/results',
    );
    expect(within(section).getByText(EARLIER_RESULTS_NOTE)).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'See all your tests' })).toHaveAttribute(
      'href',
      '/brand/tests/v2',
    );
    // The analyses come first, then the results.
    const order = [card('Archetype analysis'), section];
    expect(order[0]!.compareDocumentPosition(order[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves out a group with no result, and the whole list while the five tests are off', () => {
    const { unmount } = render(
      <AnalysesOverview
        cards={analysisCards(ALL, BASIS)}
        interviewOutdated={false}
        results={RESULTS.filter((r) => r.set === 'four')}
      />,
    );
    expect(screen.queryByRole('list', { name: 'Your five tests’ results' })).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Your earlier tests’ results' })).toBeInTheDocument();
    unmount();
    render(<AnalysesOverview cards={analysisCards(ALL, BASIS)} interviewOutdated={false} />);
    expect(screen.queryByRole('region', { name: 'Your test results' })).not.toBeInTheDocument();
  });

  it('words a result’s line with what is known', () => {
    expect(resultLine(RESULTS[1]!)).toBe('Basic level');
    expect(resultLine(RESULTS[2]!)).toMatch(/^Finished on /);
    expect(resultLine({ ...RESULTS[2]!, finishedAt: null })).toBe('Finished');
  });
});
