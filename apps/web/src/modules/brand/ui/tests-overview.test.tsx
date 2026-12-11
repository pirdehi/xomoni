// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE, RECORDS, SESSIONS } from '@test/fakes/brand';
import { type TestRecord, testCards } from '../domain/history';
import { startTest } from '../server/actions';
import { ALL_DONE, NO_TESTS, NO_TEST_BEGUN } from './content';
import { TestsOverview } from './tests-overview';

vi.mock('../server/actions', () => ({ startTest: vi.fn() }));
const start = vi.mocked(startTest);

const card = (name: string) => screen.getByRole('region', { name: new RegExp(`^\\d\\. ${name}$`) });

describe('TestsOverview (#541)', () => {
  beforeEach(() => {
    start.mockReset();
    start.mockResolvedValue({});
  });

  it('shows each test’s state, progress, date and what can be done next', () => {
    render(<TestsOverview cards={testCards(ACTIVE, RECORDS)} allDone={false} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your brand tests' })).toBeInTheDocument();

    const archetypes = card('Made-up archetypes');
    expect(within(archetypes).getByText('In progress')).toBeInTheDocument();
    expect(archetypes).toHaveTextContent('3 of 12 answered (a retake), started on 2 December 2026.');
    expect(archetypes).toHaveTextContent('Last done on 1 December 2026');
    expect(within(archetypes).getByRole('link', { name: 'Continue Made-up archetypes' })).toHaveAttribute(
      'href',
      `/brand/tests/${SESSIONS.open}`,
    );
    expect(within(archetypes).getByRole('link', { name: 'See results of Made-up archetypes' })).toHaveAttribute(
      'href',
      `/brand/tests/${SESSIONS.second}/results`,
    );
    expect(within(archetypes).queryByRole('button', { name: /Retake/ })).not.toBeInTheDocument();
    expect(within(archetypes).getByRole('heading', { name: 'Earlier results' })).toBeInTheDocument();
    expect(within(archetypes).getByRole('link', { name: '1 November 2026' })).toHaveAttribute(
      'href',
      `/brand/tests/${SESSIONS.first}/results`,
    );
    expect(
      within(archetypes).getByRole('progressbar', { name: 'Made-up archetypes: 25% answered' }),
    ).toBeInTheDocument();

    const traits = card('Made-up traits');
    expect(within(traits).getByText('Not started')).toBeInTheDocument();
    expect(within(traits).getByRole('button', { name: 'Start Made-up traits' })).toBeInTheDocument();
    expect(traits).toHaveTextContent('4 statements');
    expect(card('Made-up questionnaire')).toHaveTextContent('5 questions');
  });

  it('offers results and a retake for a finished test', async () => {
    const done: TestRecord[] = RECORDS.filter((record) => record.status === 'completed');
    render(<TestsOverview cards={testCards(ACTIVE, done)} allDone={false} />);
    const archetypes = card('Made-up archetypes');
    expect(within(archetypes).getByText('Done')).toBeInTheDocument();
    await userEvent.click(within(archetypes).getByRole('button', { name: 'Retake Made-up archetypes' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Retake the test' }, { timeout: 5_000 }));
    expect(start).toHaveBeenCalledWith('archetypes');
  });

  it('starts a test', async () => {
    render(<TestsOverview cards={testCards(ACTIVE, [])} allDone={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start Made-up values' }));
    expect(start).toHaveBeenCalledWith('values');
  });

  it('leads on to other people’s view of the person, whatever the tests’ state (#619)', () => {
    render(<TestsOverview cards={[]} allDone={false} />);
    const raters = screen.getByRole('region', { name: 'Other people’s view' });
    expect(within(raters).getByRole('link', { name: 'Invite people to share their view' })).toHaveAttribute(
      'href',
      '/brand/raters',
    );
  });

  it('before any test: every test not started, and a note to begin', () => {
    render(<TestsOverview cards={testCards(ACTIVE, [])} allDone={false} />);
    expect(screen.getByText(NO_TEST_BEGUN)).toBeInTheDocument();
    expect(screen.getAllByText('Not started')).toHaveLength(4);
    expect(screen.queryByRole('link', { name: /See results/ })).not.toBeInTheDocument();
  });

  it('with no test available, says so', () => {
    render(<TestsOverview cards={[]} allDone={false} />);
    expect(screen.getByText(NO_TESTS)).toBeInTheDocument();
    // No test's card; only the way on to other people's view (#619).
    expect(screen.queryByRole('region', { name: /^\d\. / })).not.toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(1);
  });

  it('once all four are done, says so and leads on to the interview (#542)', () => {
    const all = ACTIVE.map((test, index) => ({ ...RECORDS[1]!, id: `id-${String(index)}`, key: test.key }));
    render(<TestsOverview cards={testCards(ACTIVE, all)} allDone />);
    expect(screen.getByText(ALL_DONE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go on to your interview' })).toHaveAttribute('href', '/brand/interview');
  });

  it('doesn’t lead on to the interview before all four are done (#542)', () => {
    render(<TestsOverview cards={testCards(ACTIVE, RECORDS)} allDone={false} />);
    expect(screen.queryByRole('link', { name: 'Go on to your interview' })).not.toBeInTheDocument();
  });

  it('shows why a test didn’t open, such as a session that ended', async () => {
    start.mockResolvedValue({ error: 'Your session has ended. Sign in again to go on; your saved answers are kept.' });
    render(<TestsOverview cards={testCards(ACTIVE, [])} allDone={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start Made-up traits' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in again');
  });
});
