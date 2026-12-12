// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { INTERVIEW_ID, QUESTIONS } from '@test/fakes/brand';
import type { InterviewView } from '../domain/interview';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { finishInterview, saveInterviewAnswer, startInterview } from '../server/actions';
import { INTERVIEW_DONE_TEXT, NOT_A_DIAGNOSIS, PREPARING_QUESTIONS } from './content';
import { InterviewFlow, ProblemBar } from './interview';

vi.mock('../server/actions', () => ({
  startInterview: vi.fn(),
  saveInterviewAnswer: vi.fn(),
  finishInterview: vi.fn(),
}));
const start = vi.mocked(startInterview);
const save = vi.mocked(saveInterviewAnswer);
const finish = vi.mocked(finishInterview);

/** Ada's interview with the first `answered` questions answered. */
function view(answered: number, over: Partial<InterviewView> = {}): InterviewView {
  return {
    id: INTERVIEW_ID,
    startedAt: '2026-12-01T12:00:00Z',
    questions: QUESTIONS,
    answers: Array.from({ length: answered }, (_, i) => `Answer ${String(i + 1)}.`),
    status: answered >= QUESTIONS.length ? 'answered' : 'in_progress',
    finishedAt: null,
    ...over,
  };
}

const FINISHED = view(6, { status: 'finished', finishedAt: '2026-12-01T12:30:00Z' });
const answerBox = () => screen.getByRole('textbox', { name: 'Your answer' });

beforeEach(() => {
  start.mockReset();
  save.mockReset();
  finish.mockReset();
  start.mockResolvedValue({ interview: view(0) });
  save.mockResolvedValue({ answered: 1, total: 6 });
  finish.mockResolvedValue({});
});

describe('the interview’s page (#542): the first visit', () => {
  it('asks for the questions once, saying what is happening, then shows the first', async () => {
    let resolve: ((value: { interview: InterviewView }) => void) | undefined;
    start.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<InterviewFlow interview={null} earlier={0} canRetake={false} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your interview' })).toBeInTheDocument();
    expect(screen.getByText(NOT_A_DIAGNOSIS)).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent(PREPARING_QUESTIONS);
    resolve?.({ interview: view(0) });
    expect(await screen.findByRole('heading', { level: 2, name: QUESTIONS[0] })).toBeInTheDocument();
    expect(screen.getByText('Question 1 of 6')).toBeInTheDocument();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('says calmly why the questions didn’t come, and tries again', async () => {
    start.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.ai_busy, problem: 'ai_busy' });
    render(<InterviewFlow interview={null} earlier={0} canRetake={false} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.ai_busy);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 2, name: QUESTIONS[0] })).toBeInTheDocument();
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('says come back tomorrow once the day’s allowance is used, with the generic message for no message', async () => {
    start.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.ai_tomorrow, problem: 'ai_tomorrow' });
    const { unmount } = render(<InterviewFlow interview={null} earlier={0} canRetake={false} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Come back tomorrow');
    unmount();
    start.mockResolvedValueOnce({});
    render(<InterviewFlow interview={null} earlier={0} canRetake={false} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
  });

  it('asks for nothing when the interview is already there', () => {
    render(<InterviewFlow interview={view(2)} earlier={0} canRetake={false} />);
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 2, name: QUESTIONS[2] })).toBeInTheDocument();
    expect(screen.getByText('Question 3 of 6')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });
});

describe('the interview’s page (#542): a question at a time', () => {
  it('saves the answer as typed and goes on to the next question, focused', async () => {
    render(<InterviewFlow interview={view(0)} earlier={0} canRetake={false} />);
    await userEvent.type(answerBox(), '  Clear docs, with numbers.');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(save).toHaveBeenCalledWith({ interview: INTERVIEW_ID, question: 0, answer: '  Clear docs, with numbers.' });
    const next = await screen.findByRole('heading', { level: 2, name: QUESTIONS[1] });
    await waitFor(() => expect(next).toHaveFocus());
    expect(answerBox()).toHaveValue('');
    expect(screen.getByText('Question 2 of 6')).toBeInTheDocument();
  });

  it('counts the characters and refuses an empty or too long answer before sending it', async () => {
    render(<InterviewFlow interview={view(0)} earlier={0} canRetake={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByText(BRAND_PROBLEM_MESSAGES.blank_answer)).toBeInTheDocument();
    await userEvent.type(answerBox(), 'abc');
    expect(screen.queryByText(BRAND_PROBLEM_MESSAGES.blank_answer)).not.toBeInTheDocument();
    expect(screen.getByText(/3 of 2,000 characters/)).toBeInTheDocument();
    await userEvent.clear(answerBox());
    await userEvent.click(answerBox());
    await userEvent.paste('x'.repeat(2001));
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByText('Keep your answer to 2,000 characters.')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('keeps the answer when it couldn’t be saved, and Try again sends the same answer', async () => {
    save.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.failed, problem: 'failed' });
    render(<InterviewFlow interview={view(1)} earlier={0} canRetake={false} />);
    await userEvent.type(answerBox(), 'Founders.');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
    expect(answerBox()).toHaveValue('Founders.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(save).toHaveBeenLastCalledWith({ interview: INTERVIEW_ID, question: 1, answer: 'Founders.' });
    expect(await screen.findByRole('heading', { level: 2, name: QUESTIONS[2] })).toBeInTheDocument();
  });

  it('says calmly when the request didn’t get through, keeping the answer', async () => {
    save.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<InterviewFlow interview={view(1)} earlier={0} canRetake={false} />);
    await userEvent.type(answerBox(), 'Founders.');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
    expect(answerBox()).toHaveValue('Founders.');
  });

  it('offers Reload when another tab changed the interview', async () => {
    save.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.stale, problem: 'stale' });
    render(<InterviewFlow interview={view(1)} earlier={0} canRetake={false} />);
    await userEvent.type(answerBox(), 'Founders.');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('another tab');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('saves the last answer and finishes the interview', async () => {
    render(<InterviewFlow interview={view(5)} earlier={0} canRetake={false} />);
    await userEvent.type(answerBox(), 'A clear plan.');
    await userEvent.click(screen.getByRole('button', { name: 'Save and finish' }));
    expect(save).toHaveBeenCalledWith({ interview: INTERVIEW_ID, question: 5, answer: 'A clear plan.' });
    await waitFor(() => expect(finish).toHaveBeenCalledWith(INTERVIEW_ID));
  });

  it('keeps every answer when finishing failed, with a way to finish again', async () => {
    finish.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.failed, problem: 'failed' });
    render(<InterviewFlow interview={view(5)} earlier={0} canRetake={false} />);
    await userEvent.type(answerBox(), 'A clear plan.');
    await userEvent.click(screen.getByRole('button', { name: 'Save and finish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
    expect(screen.getByText(/You’ve answered every question/)).toBeInTheDocument();
    // The message can show a moment before the button stops saying “Finishing…”: the try ends after the message is set.
    await userEvent.click(await screen.findByRole('button', { name: 'Finish the interview' }));
    await waitFor(() => expect(finish).toHaveBeenCalledTimes(2));
  });

  it('offers to finish an interview answered in full but not finished', async () => {
    render(<InterviewFlow interview={view(6)} earlier={0} canRetake={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Finish the interview' }));
    expect(finish).toHaveBeenCalledWith(INTERVIEW_ID);
  });

  it('can be left for later', () => {
    render(<InterviewFlow interview={view(1)} earlier={0} canRetake={false} />);
    expect(screen.getByRole('link', { name: 'Finish later' })).toHaveAttribute('href', '/brand/tests');
  });

  it('is left for the five tests while they are on (#680)', () => {
    render(<InterviewFlow interview={view(1)} earlier={0} canRetake={false} testsHref="/brand/tests/v2" />);
    expect(screen.getByRole('link', { name: 'Finish later' })).toHaveAttribute('href', '/brand/tests/v2');
  });
});

describe('the interview’s page (#542): finished', () => {
  it('says it is done and when, lists the answers, and leads on to the analyses', () => {
    render(<InterviewFlow interview={FINISHED} earlier={1} canRetake={false} />);
    expect(screen.getByText(new RegExp(INTERVIEW_DONE_TEXT))).toHaveTextContent('Finished on 1 December 2026.');
    expect(screen.getByRole('link', { name: 'See your analyses' })).toHaveAttribute('href', '/brand/analyses');
    const answers = screen.getByRole('region', { name: 'Your answers' });
    expect(answers).toHaveTextContent(QUESTIONS[0] ?? '');
    expect(answers).toHaveTextContent('Answer 6.');
    expect(screen.getByText('Your earlier interview is kept.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retake the interview' })).not.toBeInTheDocument();
  });

  it('counts several earlier interviews, and says a question wasn’t answered', () => {
    render(<InterviewFlow interview={{ ...FINISHED, answers: ['Only one.'] }} earlier={3} canRetake={false} />);
    expect(screen.getByText('Your 3 earlier interviews are kept.')).toBeInTheDocument();
    expect(screen.getAllByText('Not answered.')).toHaveLength(5);
  });

  it('retakes the interview after a test retake, asking first; the new questions come', async () => {
    start.mockResolvedValueOnce({ interview: view(0, { id: '00000000-0000-4000-c000-000000000099' }) });
    render(<InterviewFlow interview={FINISHED} earlier={0} canRetake />);
    await userEvent.click(screen.getByRole('button', { name: 'Retake the interview' }));
    const dialog = await screen.findByRole('dialog', { name: 'Retake the interview?' });
    expect(dialog).toHaveTextContent('This interview and its answers are kept.');
    expect(start).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole('button', { name: 'Retake the interview' }).at(-1)!);
    expect(await screen.findByRole('heading', { level: 2, name: QUESTIONS[0] })).toBeInTheDocument();
    expect(start).toHaveBeenCalledTimes(1);
    await userEvent.type(screen.getByRole('textbox', { name: 'Your answer' }), 'New answer.');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    const next = await screen.findByRole('heading', { level: 2, name: QUESTIONS[1] });
    await waitFor(() => expect(next).toHaveFocus());
  });

  it('Cancel closes the dialog and retakes nothing', async () => {
    render(<InterviewFlow interview={FINISHED} earlier={0} canRetake />);
    await userEvent.click(screen.getByRole('button', { name: 'Retake the interview' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
  });

  it('says why a retake didn’t start', async () => {
    start.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.ai_unavailable, problem: 'ai_unavailable' });
    render(<InterviewFlow interview={FINISHED} earlier={0} canRetake />);
    await userEvent.click(screen.getByRole('button', { name: 'Retake the interview' }));
    await userEvent.click(
      (await screen.findAllByRole('button', { name: 'Retake the interview' }, { timeout: 5_000 })).at(-1)!,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
  });
});

describe('the interview’s page (#542): security', () => {
  it('shows a question or an answer that looks like HTML as text, never as markup', () => {
    const html = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const { container } = render(
      <InterviewFlow
        interview={{ ...FINISHED, questions: [html, ...QUESTIONS.slice(1)], answers: [html] }}
        earlier={0}
        canRetake={false}
      />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getAllByText(html)).toHaveLength(2);
  });

  it('never offers Try again for a problem trying again can’t fix', () => {
    render(
      <ProblemBar
        problem={{ message: BRAND_PROBLEM_MESSAGES.no_interview, problem: 'no_interview' }}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.no_interview);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
