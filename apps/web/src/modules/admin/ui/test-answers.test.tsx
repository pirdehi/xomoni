// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWERS_JSON, ARCHETYPES_SESSION, GRACE_ID } from '@test/fakes/admin-console';
import { parseTestAnswers, type TestAnswers } from '../domain/brand-journey';
import { ADMIN_PROBLEM_MESSAGES } from '../domain/problems';
import { showTestAnswers } from '../server/actions';
import { TestAnswersToggle } from './test-answers';

vi.mock('../server/actions', () => ({ showTestAnswers: vi.fn() }));

const answers = parseTestAnswers(ANSWERS_JSON) as TestAnswers;

function toggle(answerCount = 2) {
  return render(
    <TestAnswersToggle
      userId={GRACE_ID}
      sessionId={ARCHETYPES_SESSION}
      testName="Archetypes"
      answerCount={answerCount}
    />,
  );
}

const show = () => screen.getByRole('button', { name: 'Show answers to Archetypes' });

beforeEach(() => {
  vi.mocked(showTestAnswers).mockReset();
  vi.mocked(showTestAnswers).mockResolvedValue({ answers });
});

describe('TestAnswersToggle (#545)', () => {
  it('shows nothing of the answers until asked, and says each look is logged', () => {
    toggle();
    expect(show()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Shown only when asked; each look is in the audit log.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(showTestAnswers).not.toHaveBeenCalled();
  });

  it('asks for the answers once, shows each with its question, dimension and keying, and takes the focus there', async () => {
    toggle();
    await userEvent.click(show());
    expect(showTestAnswers).toHaveBeenCalledWith(GRACE_ID, ARCHETYPES_SESSION);
    const region = await screen.findByRole('region', { name: 'Archetypes: answers' });
    expect(
      within(region)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual(['#QuestionAnswerScores', '1I look things up.5Sage', '2I avoid reading.2Sage (reversed)']);
    // The button says Loading answers… until the request has settled, a moment after the answers show.
    expect(await screen.findByRole('button', { name: 'Hide answers to Archetypes' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await vi.waitFor(() => expect(region).toHaveFocus());
  });

  it('hides them and shows them again without asking the database again', async () => {
    toggle();
    await userEvent.click(show());
    await screen.findByRole('region', { name: 'Archetypes: answers' });
    await userEvent.click(await screen.findByRole('button', { name: 'Hide answers to Archetypes' }));
    expect(screen.queryByRole('region', { name: 'Archetypes: answers' })).not.toBeInTheDocument();
    await userEvent.click(show());
    expect(screen.getByRole('region', { name: 'Archetypes: answers' })).toBeInTheDocument();
    expect(showTestAnswers).toHaveBeenCalledTimes(1);
  });

  it('shows a questionnaire’s answers as words, several choices joined, without a scores column', async () => {
    vi.mocked(showTestAnswers).mockResolvedValue({
      answers: parseTestAnswers({
        session: { id: ARCHETYPES_SESSION },
        instrument: { key: 'professional', kind: 'questionnaire' },
        answers: [
          { item_key: 'role', text: 'What do you do?', value: 'Pastry chef in Lyon' },
          { item_key: 'skills', text: 'Your skills?', value: ['Baking', 'Teaching'] },
          { item_key: 'gone', value: 7 },
        ],
      })!,
    });
    toggle();
    await userEvent.click(show());
    const region = await screen.findByRole('region', { name: 'Archetypes: answers' });
    expect(
      within(region)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual([
      '#QuestionAnswer',
      '1What do you do?Pastry chef in Lyon',
      '2Your skills?Baking, Teaching',
      '3Question gone (no longer in the test)7',
    ]);
  });

  it('says the database’s words when it refused or the test is gone, and tries again', async () => {
    vi.mocked(showTestAnswers).mockResolvedValueOnce({ error: ADMIN_PROBLEM_MESSAGES.forbidden });
    toggle();
    await userEvent.click(show());
    expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_PROBLEM_MESSAGES.forbidden);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Archetypes: answers' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says the answers couldn’t load when the action itself fails (the network, the server), and keeps the answers out', async () => {
    vi.mocked(showTestAnswers).mockRejectedValueOnce(new Error('Failed to fetch'));
    toggle();
    await userEvent.click(show());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t load the answers. Check the connection and try again.',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('says what an empty answer list means', async () => {
    vi.mocked(showTestAnswers).mockResolvedValue({ answers: { ...answers, answers: [] } });
    toggle();
    await userEvent.click(show());
    expect(await screen.findByRole('region', { name: 'Archetypes: answers' })).toHaveTextContent('No answer yet.');
  });

  it('offers nothing for a test with no answer', () => {
    toggle(0);
    expect(screen.getByText('No answer yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows long answers whole', async () => {
    const long = 'Lyon '.repeat(400).trim();
    vi.mocked(showTestAnswers).mockResolvedValue({
      answers: { ...answers, answers: [{ ...answers.answers[0]!, value: long }] },
    });
    toggle();
    await userEvent.click(show());
    expect(await screen.findByText(long)).toBeInTheDocument();
  });
});

describe('TestAnswersToggle on one of the five tests (#622)', () => {
  it('shows a withheld answer as withheld, never its value, and says what the five tests keep back', async () => {
    vi.mocked(showTestAnswers).mockResolvedValue({
      answers: parseTestAnswers({
        session: { id: ARCHETYPES_SESSION, user_id: GRACE_ID, status: 'in_progress', level: 'basic' },
        instrument: { key: 'archetype-shadow', kind: 'parts', title: 'Shadow' },
        answers: [
          { item_key: 'p1', text: 'I plan ahead.', value: 4 },
          { item_key: 'mb', text: 'How are you?', withheld: 'mood' },
          { item_key: 'w1', text: 'Private prompt.', withheld: 'private' },
        ],
      }) as TestAnswers,
    });
    toggle(3);
    await userEvent.click(show());
    const region = await screen.findByRole('region', { name: 'Archetypes: answers' });
    expect(within(region).getByText(/no mood, no private writing/)).toBeInTheDocument();
    const rows = within(region)
      .getAllByRole('row')
      .map((r) => r.textContent);
    expect(rows).toEqual([
      '#QuestionAnswer',
      '1I plan ahead.4',
      '2How are you?Withheld: a mood check',
      '3Private prompt.Withheld: private writing',
    ]);
  });
});
