// @vitest-environment happy-dom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPEN_SESSION, QUESTIONS_SESSION, SESSIONS } from '@test/fakes/brand';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import type { TestSession } from '../domain/session';
import { finishTest } from '../server/actions';
import { STATEMENTS_PER_PAGE, TestRunner } from './test-runner';

vi.mock('../server/actions', () => ({ finishTest: vi.fn() }));
const finish = vi.mocked(finishTest);

/** The site's route, played: each post is recorded, and answered from `answers` in turn (then saved). */
function serveAnswers(answers: { status: number; body: unknown; headers?: Record<string, string> }[] = []) {
  const posts: { body: { sessionId: string; answers: Record<string, unknown> }; keepalive: boolean }[] = [];
  const fetcher = vi.fn((_url: string, init: RequestInit) => {
    posts.push({ body: JSON.parse(init.body as string) as never, keepalive: init.keepalive === true });
    const next = answers.shift() ?? { status: 200, body: { ok: true, saved: 1 } };
    return Promise.resolve(
      new Response(JSON.stringify(next.body), {
        status: next.status,
        headers: { 'Content-Type': 'application/json', ...next.headers },
      }),
    );
  });
  vi.stubGlobal('fetch', fetcher);
  return { posts, fetcher };
}

const statement = (number: number) => screen.getByRole('radiogroup', { name: new RegExp(`^${String(number)}\\. `) });
const radio = (number: number, label: string) =>
  screen.getAllByRole('radio', { name: label }).find((element) => statement(number).contains(element))!;

/** A session with every statement answered but the last. */
const almostDone: TestSession = {
  ...OPEN_SESSION,
  answers: Object.fromEntries(OPEN_SESSION.instrument.items.slice(0, -1).map((item) => [item.key, 3])),
};

describe('TestRunner: a Likert test (#541)', () => {
  beforeEach(() => {
    finish.mockReset();
    finish.mockResolvedValue({});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens where the person stopped, with their answers and how far they are', () => {
    serveAnswers();
    render(<TestRunner session={OPEN_SESSION} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Made-up archetypes' })).toBeInTheDocument();
    expect(screen.getByText('Brand insight, not a psychological assessment.')).toBeInTheDocument();
    expect(screen.getByText('3 of 12 answered')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Statements 1 to 10 of 12' })).toBeInTheDocument();
    expect(screen.getAllByRole('radiogroup')).toHaveLength(STATEMENTS_PER_PAGE);
    expect(radio(1, 'Agree')).toBeChecked();
    expect(radio(3, 'Strongly agree')).toBeChecked();
    expect(screen.getByRole('link', { name: 'Save and finish later' })).toHaveAttribute('href', '/brand/tests');
  });

  it('opens on the page of the first statement left', () => {
    serveAnswers();
    render(<TestRunner session={almostDone} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Statements 11 to 12 of 12' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish and see results' })).toBeInTheDocument();
  });

  it('saves each answer as it is given, and counts it', async () => {
    const { posts } = serveAnswers();
    render(<TestRunner session={OPEN_SESSION} />);
    await userEvent.click(radio(4, 'Disagree'));
    expect(screen.getByText('4 of 12 answered')).toBeInTheDocument();
    expect(await screen.findByText('All answers saved.')).toBeInTheDocument();
    expect(posts).toEqual([{ body: { sessionId: SESSIONS.open, answers: { a04: 2 } }, keepalive: false }]);
  });

  it('moves page by page, the focus on each page’s heading', async () => {
    serveAnswers();
    render(<TestRunner session={OPEN_SESSION} />);
    expect(screen.queryByRole('button', { name: 'Previous' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const second = screen.getByRole('heading', { level: 2, name: 'Statements 11 to 12 of 12' });
    expect(second).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Statements 1 to 10 of 12' })).toHaveFocus();
  });

  it('says how many are left on Finish, and goes to the page of the first', async () => {
    serveAnswers();
    render(<TestRunner session={OPEN_SESSION} />);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Finish and see results' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Answer every question to finish: 9 are left.');
    expect(screen.getByRole('heading', { level: 2, name: 'Statements 1 to 10 of 12' })).toBeInTheDocument();
    expect(finish).not.toHaveBeenCalled();
  });

  it('says one is left in the singular, staying on the page', async () => {
    serveAnswers();
    render(<TestRunner session={almostDone} />);
    await userEvent.click(screen.getByRole('button', { name: 'Finish and see results' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Answer every question to finish: 1 is left.');
  });

  it('saves the last answer, then asks the server to finish; the scores are the server’s', async () => {
    const { posts } = serveAnswers();
    render(<TestRunner session={almostDone} />);
    await userEvent.click(radio(12, 'Neutral'));
    await userEvent.click(screen.getByRole('button', { name: 'Finish and see results' }));
    await waitFor(() => expect(finish).toHaveBeenCalledWith(SESSIONS.open));
    expect(posts.map((post) => post.body.answers)).toEqual([{ a12: 3 }]);
  });

  it('keeps a failed answer chosen, says so with Try again, and saves it then', async () => {
    const { posts } = serveAnswers([{ status: 503, body: { ok: false, error: BRAND_PROBLEM_MESSAGES.failed } }]);
    render(<TestRunner session={OPEN_SESSION} />);
    await userEvent.click(radio(5, 'Agree'));
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
    expect(radio(5, 'Agree')).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('All answers saved.')).toBeInTheDocument();
    expect(posts.map((post) => post.body.answers)).toEqual([{ a05: 4 }, { a05: 4 }]);
  });

  it('won’t finish while an answer isn’t saved', async () => {
    serveAnswers([
      { status: 503, body: { ok: false, error: BRAND_PROBLEM_MESSAGES.failed } },
      { status: 503, body: { ok: false, error: BRAND_PROBLEM_MESSAGES.failed } },
    ]);
    render(<TestRunner session={almostDone} />);
    await userEvent.click(radio(12, 'Neutral'));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Finish and see results' }));
    expect(await screen.findByText('Your last answers aren’t saved yet. Try again in a moment.')).toBeInTheDocument();
    expect(finish).not.toHaveBeenCalled();
  });

  it('shows why the server didn’t finish', async () => {
    serveAnswers();
    finish.mockResolvedValue({ error: BRAND_PROBLEM_MESSAGES.signed_out });
    render(<TestRunner session={almostDone} />);
    await userEvent.click(radio(12, 'Neutral'));
    await userEvent.click(screen.getByRole('button', { name: 'Finish and see results' }));
    expect(await screen.findByText(BRAND_PROBLEM_MESSAGES.signed_out)).toBeInTheDocument();
  });

  it('a session that ended shows the server’s message, keeping the answer', async () => {
    serveAnswers([{ status: 401, body: { ok: false, error: BRAND_PROBLEM_MESSAGES.signed_out } }]);
    render(<TestRunner session={OPEN_SESSION} />);
    await userEvent.click(radio(6, 'Neutral'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in again');
    expect(radio(6, 'Neutral')).toBeChecked();
  });
});

describe('TestRunner: a questionnaire', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    finish.mockReset();
    finish.mockResolvedValue({});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows every question on one page, with the answers given', () => {
    serveAnswers();
    render(<TestRunner session={QUESTIONS_SESSION} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Your answers' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Your role\?/ })).toHaveValue('Writer');
    expect(screen.getByText('1 of 3 answered')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });

  it('saves typing after a pause, and at once when the field is left', async () => {
    const { posts } = serveAnswers();
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(<TestRunner session={QUESTIONS_SESSION} />);
    await user.type(screen.getByRole('textbox', { name: /Your story\?/ }), 'Hi');
    expect(posts).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(800));
    await waitFor(() => expect(posts.map((post) => post.body.answers)).toEqual([{ story: 'Hi' }]));
    await user.type(screen.getByRole('textbox', { name: /How many years\?/ }), '9');
    await user.tab();
    await waitFor(() => expect(posts.at(-1)?.body.answers).toEqual({ years: 9 }));
  });

  it('sends what isn’t saved as the page hides or closes, with keepalive', async () => {
    const { posts } = serveAnswers();
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    const { unmount } = render(<TestRunner session={QUESTIONS_SESSION} />);
    await user.type(screen.getByRole('textbox', { name: /Your story\?/ }), 'A');
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(posts).toEqual([{ body: { sessionId: SESSIONS.questions, answers: { story: 'A' } }, keepalive: true }]);
    await user.type(screen.getByRole('textbox', { name: /Your story\?/ }), 'B');
    window.dispatchEvent(new Event('pagehide'));
    expect(posts.at(-1)).toEqual({
      body: { sessionId: SESSIONS.questions, answers: { story: 'AB' } },
      keepalive: true,
    });
    await user.type(screen.getByRole('textbox', { name: /Your story\?/ }), 'C');
    unmount();
    expect(posts.at(-1)?.body.answers).toEqual({ story: 'ABC' });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('a page shown again sends nothing it already sent', () => {
    const { posts } = serveAnswers();
    render(<TestRunner session={QUESTIONS_SESSION} />);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(posts).toEqual([]);
  });

  it('clears an answer emptied, and shows the server’s refusal of an answer next to it', async () => {
    const { posts } = serveAnswers([
      {
        status: 422,
        body: {
          ok: false,
          error: BRAND_PROBLEM_MESSAGES.invalid_answer,
          problems: { stage: 'Choose one of the options.' },
        },
      },
    ]);
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(<TestRunner session={QUESTIONS_SESSION} />);
    await user.click(screen.getByRole('radio', { name: 'Late' }));
    expect(await screen.findByText('Choose one of the options.')).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: /Your role\?/ }));
    await user.tab();
    await waitFor(() => expect(posts.at(-1)?.body.answers).toEqual({ role: null }));
    expect(screen.getByText('1 of 3 answered')).toBeInTheDocument();
  });
});
