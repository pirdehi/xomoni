// @vitest-environment happy-dom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Component, Profiler, type ReactNode, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COACH_ANSWER, DEFAULT_REFUSAL, SAFE_FALLBACK } from '@test/fakes/brand';
import { COACH_PROBLEM_MESSAGES, type CoachEntry, coachProblemMessage } from '../domain/coach';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import type { CoachChat as Chat } from '../domain/coach-chats';
import { type CoachActionState, askXomoni } from '../server/actions';
import { XomoniConversation } from './coach';
import {
  COACH_BOUNDARY,
  COACH_EMPTY,
  COACH_FIVE_TESTS_STEP,
  COACH_NEXT_STEPS,
  COACH_STARTERS,
  COACH_THINKING,
  REFUSAL_TAG,
  SAFETY_TAG,
  questionsLeftText,
} from './coach-content';

vi.mock('../server/actions', () => ({ askXomoni: vi.fn() }));
const ask = vi.mocked(askXomoni);

/** The chat a first question starts. */
const CHAT: Chat = {
  id: '00000000-0000-4000-c000-000000000001',
  title: 'How do I position my brand?',
  updatedAt: '2026-12-02T09:09:00Z',
};

/** One entry of the conversation. */
const entry = (n: number, kind: CoachEntry['kind'], text: string): CoachEntry => ({
  id: `e${String(n)}`,
  kind,
  text,
  at: `2026-12-02T09:0${String(n)}:00Z`,
});

/** A question and its answer, as the action gives them back. */
const exchange = (question: string, answer: string, kind: CoachEntry['kind'] = 'answer', left: number | null = 19) => ({
  exchange: {
    chat: CHAT,
    question: entry(8, 'question', question),
    answer: entry(9, kind, answer),
    questionsLeft: left,
  },
});

const box = () => screen.getByRole('textbox', { name: 'Your question' });
const askButton = () => screen.getByRole('button', { name: /^(Ask|Asking…)$/ });
const announcer = () => screen.getByTestId('coach-announcer');

/** What the window gives a chat, as `xomoni.tsx` keeps it: the chat, its messages and the questions left. */
interface Props {
  readonly chat?: Chat | null;
  readonly entries?: readonly CoachEntry[];
  readonly questionsLeft?: number | null;
  readonly nextStep?: Parameters<typeof XomoniConversation>[0]['nextStep'];
  readonly testSet?: 'four' | 'five';
}

/** The chat as the window holds it: each exchange answered joins it, and the questions left follow. */
function Window({ chat = null, entries = [], questionsLeft = 20, nextStep = null, testSet }: Props) {
  const [shown, setShown] = useState({ chat, entries, left: questionsLeft });
  return (
    <XomoniConversation
      chat={shown.chat}
      entries={shown.entries}
      questionsLeft={shown.left}
      nextStep={nextStep}
      testSet={testSet}
      onAsked={(x) =>
        setShown((now) => ({ chat: x.chat, entries: [...now.entries, x.question, x.answer], left: x.questionsLeft }))
      }
      onSpent={() => setShown((now) => ({ ...now, left: 0 }))}
    />
  );
}

function renderChat(props: Props = {}) {
  return render(<Window {...props} />);
}

beforeEach(() => {
  ask.mockReset();
  ask.mockResolvedValue(exchange('How do I position my brand?', COACH_ANSWER));
});

describe('a chat with Xomoni (#748; the coach’s page, #546): empty', () => {
  it('says what the coach does, its boundary, and offers starter questions', () => {
    renderChat();
    expect(screen.getByText(COACH_EMPTY)).toBeInTheDocument();
    expect(screen.getByText(COACH_BOUNDARY)).toBeInTheDocument();
    expect(screen.getByText(questionsLeftText(20))).toBeInTheDocument();
    const starters = screen.getByRole('list', { name: 'Starter questions' });
    expect(starters.querySelectorAll('button')).toHaveLength(COACH_STARTERS.length);
  });

  it('puts a starter in the box, focused, and asks nothing until the person asks', async () => {
    renderChat();
    await userEvent.click(screen.getByRole('button', { name: COACH_STARTERS[2] }));
    expect(box()).toHaveValue(COACH_STARTERS[2]);
    expect(box()).toHaveFocus();
    expect(ask).not.toHaveBeenCalled();
    await userEvent.click(askButton());
    expect(ask).toHaveBeenCalledWith(COACH_STARTERS[2], null);
  });

  it('says calmly what makes the answers better before the analyses, with a link to the next step', () => {
    renderChat({ nextStep: 'interview' });
    expect(screen.getByText(COACH_NEXT_STEPS.interview.text, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to your interview' })).toHaveAttribute('href', '/brand/interview');
    const { unmount } = renderChat({ nextStep: null });
    expect(screen.getAllByRole('link', { name: /^Go to your/ })).toHaveLength(1);
    unmount();
  });

  it('leads Go to your tests to the five tests while the journey is on them, and to the four’s page else (#680)', () => {
    const { unmount } = renderChat({ nextStep: 'tests', testSet: 'five' });
    expect(screen.getByText(COACH_FIVE_TESTS_STEP.text, { exact: false })).toHaveTextContent(/your five tests/);
    expect(screen.getByRole('link', { name: 'Go to your tests' })).toHaveAttribute('href', '/brand/tests/v2');
    unmount();
    renderChat({ nextStep: 'tests' });
    expect(screen.getByText(COACH_NEXT_STEPS.tests.text, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to your tests' })).toHaveAttribute('href', '/brand/tests');
  });

  it('keeps the later steps’ links whatever the tests (#680)', () => {
    renderChat({ nextStep: 'analyses', testSet: 'five' });
    expect(screen.getByRole('link', { name: 'Go to your analyses' })).toHaveAttribute('href', '/brand/analyses');
  });
});

describe('a chat with Xomoni (#748; the coach’s page, #546): a question', () => {
  it('sends the question as typed, shows the answer, reads it out, and gives the focus back to the box', async () => {
    renderChat();
    await userEvent.type(box(), 'How do I position my brand?');
    await userEvent.click(askButton());
    expect(ask).toHaveBeenCalledWith('How do I position my brand?', null);
    expect(await screen.findByText(COACH_ANSWER)).toBeInTheDocument();
    expect(screen.getByText('How do I position my brand?')).toBeInTheDocument();
    expect(announcer()).toHaveAttribute('aria-live', 'polite');
    expect(announcer()).toHaveTextContent(`Xomoni answered: ${COACH_ANSWER}`);
    expect(box()).toHaveValue('');
    expect(box()).toHaveFocus();
    expect(screen.getByText(questionsLeftText(19))).toBeInTheDocument();
    expect(screen.queryByText(COACH_EMPTY)).not.toBeInTheDocument();
  });

  it('brings the latest message into view as the chat opens, and as each exchange arrives (#748)', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    renderChat({ entries: [entry(1, 'question', 'Hi?'), entry(2, 'answer', 'Hello.')] });
    expect(scroll).toHaveBeenCalledTimes(1);
    await userEvent.type(box(), 'My brand?');
    await userEvent.click(askButton());
    await screen.findByText(COACH_ANSWER);
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });
    scroll.mockRestore();
  });

  it('asks with Enter, and Shift+Enter starts a new line', async () => {
    renderChat();
    await userEvent.type(box(), 'First line{Shift>}{Enter}{/Shift}second line');
    expect(box()).toHaveValue('First line\nsecond line');
    expect(ask).not.toHaveBeenCalled();
    await userEvent.type(box(), '{Enter}');
    expect(ask).toHaveBeenCalledWith('First line\nsecond line', null);
  });

  it('works by keyboard alone: Tab to Ask, then Enter', async () => {
    renderChat({ entries: [entry(1, 'question', 'Hi?'), entry(2, 'answer', 'Hello.')] });
    await userEvent.click(box());
    await userEvent.keyboard('My brand?');
    await userEvent.tab();
    expect(askButton()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(ask).toHaveBeenCalledWith('My brand?', null);
    await waitFor(() => expect(box()).toHaveFocus());
  });

  it('says the coach is thinking while it answers, and asks once however often Ask is pressed', async () => {
    let resolve: ((value: CoachActionState) => void) | undefined;
    ask.mockReturnValue(new Promise((r) => (resolve = r)));
    renderChat();
    await userEvent.type(box(), 'My brand?');
    await userEvent.click(askButton());
    expect(await screen.findByRole('status')).toHaveTextContent(COACH_THINKING);
    expect(askButton()).toHaveTextContent('Asking…');
    expect(askButton()).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(askButton());
    await userEvent.type(box(), '{Enter}');
    expect(ask).toHaveBeenCalledTimes(1);
    await act(async () => resolve?.(exchange('My brand?', COACH_ANSWER)));
    expect(await screen.findByText(COACH_ANSWER)).toBeInTheDocument();
  });

  it('takes the spinner away in the frame the answer is drawn', async () => {
    const framesWithBoth: number[] = [];
    let frame = 0;
    render(
      <Profiler
        id="coach"
        onRender={() => {
          frame++;
          if (screen.queryByText(COACH_THINKING) && screen.queryByText(COACH_ANSWER)) framesWithBoth.push(frame);
        }}
      >
        <Window questionsLeft={20} />
      </Profiler>,
    );
    await userEvent.type(box(), 'How do I position my brand?');
    await userEvent.click(askButton());
    expect(await screen.findByText(COACH_ANSWER)).toBeInTheDocument();
    expect(screen.queryByText(COACH_THINKING)).not.toBeInTheDocument();
    expect(framesWithBoth).toEqual([]);
  });
});

describe('a chat with Xomoni (#748; the coach’s page, #546): input that can’t be sent', () => {
  it('refuses a blank question without asking', async () => {
    renderChat();
    await userEvent.type(box(), '   ');
    await userEvent.click(askButton());
    expect(screen.getByText(COACH_PROBLEM_MESSAGES.blank_answer!)).toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
    expect(box()).toHaveFocus();
  });

  it('counts the characters, and refuses more than 2,000 at once', async () => {
    renderChat();
    expect(screen.getByText(/^0 of 2,000 characters\./)).toBeInTheDocument();
    await userEvent.type(box(), 'Hi 😀');
    expect(screen.getByText(/^4 of 2,000 characters\./)).toBeInTheDocument();
    await userEvent.clear(box());
    await userEvent.click(box());
    await userEvent.paste('x'.repeat(2001));
    expect(screen.getByText(/^2,001 of 2,000 characters\./)).toBeInTheDocument();
    expect(screen.getByText(coachProblemMessage('too_large'))).toBeInTheDocument();
    expect(askButton()).toHaveAttribute('aria-disabled', 'true');
    await userEvent.type(box(), '{Enter}');
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('a chat with Xomoni (#748; the coach’s page, #546): refusals and the safe fallback', () => {
  it('shows a refusal calmly, tagged, never as an error', async () => {
    ask.mockResolvedValue(exchange('Give me a pasta recipe.', DEFAULT_REFUSAL, 'refusal'));
    renderChat();
    await userEvent.type(box(), 'Give me a pasta recipe.');
    await userEvent.click(askButton());
    const refusal = (await screen.findByText(DEFAULT_REFUSAL)).closest('li');
    expect(refusal).toHaveAttribute('data-kind', 'refusal');
    expect(refusal).toHaveTextContent(`Xomoni · ${REFUSAL_TAG}`);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(announcer()).toHaveTextContent(DEFAULT_REFUSAL);
  });

  it('shows the safe fallback for a clinical question, tagged', async () => {
    ask.mockResolvedValue(exchange('Do I have a disorder?', SAFE_FALLBACK, 'safety'));
    renderChat();
    await userEvent.type(box(), 'Do I have a disorder?');
    await userEvent.click(askButton());
    const fallback = (await screen.findByText(SAFE_FALLBACK)).closest('li');
    expect(fallback).toHaveAttribute('data-kind', 'safety');
    expect(fallback).toHaveTextContent(`Xomoni · ${SAFETY_TAG}`);
  });

  it('shows a stored conversation in order, each message by who wrote it', () => {
    renderChat({
      entries: [
        entry(1, 'question', 'My brand?'),
        entry(2, 'answer', COACH_ANSWER),
        entry(3, 'question', 'A recipe?'),
        entry(4, 'refusal', DEFAULT_REFUSAL),
        entry(5, 'question', 'A disorder?'),
        entry(6, 'safety', SAFE_FALLBACK),
      ],
    });
    const items = screen.getAllByRole('listitem').filter((item) => item.hasAttribute('data-kind'));
    expect(items.map((item) => item.getAttribute('data-kind'))).toEqual([
      'question',
      'answer',
      'question',
      'refusal',
      'question',
      'safety',
    ]);
    expect(items[0]).toHaveTextContent('You');
    expect(items[1]).toHaveTextContent('Xomoni');
    expect(screen.queryByRole('list', { name: 'Starter questions' })).not.toBeInTheDocument();
  });

  it('shows HTML in a question or an answer as text, never as markup', () => {
    const html = '<b>bold</b><img src=x onerror="alert(1)"><script>alert(2)</script>';
    const { container } = renderChat({ entries: [entry(1, 'question', html), entry(2, 'answer', `Answer ${html}`)] });
    expect(screen.getByText(html)).toBeInTheDocument();
    expect(screen.getByText(`Answer ${html}`)).toBeInTheDocument();
    expect(container.querySelector('b, img, script')).toBeNull();
  });
});

describe('a chat with Xomoni (#748; the coach’s page, #546): failures', () => {
  it('says calmly why there is no answer, keeps the question, and tries again', async () => {
    ask.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.ai_busy, problem: 'ai_busy' });
    renderChat();
    await userEvent.type(box(), 'My brand?');
    await userEvent.click(askButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.ai_busy);
    expect(box()).toHaveValue('My brand?');
    expect(box()).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(COACH_ANSWER)).toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask).toHaveBeenLastCalledWith('My brand?', null);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says it failed when the request didn’t get through, and when the answer has no message', async () => {
    ask.mockRejectedValueOnce(new Error('offline'));
    renderChat();
    await userEvent.type(box(), 'My brand?');
    await userEvent.click(askButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
    ask.mockResolvedValueOnce({});
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(COACH_PROBLEM_MESSAGES.failed!));
  });

  it('says to sign in again when the session has ended, keeping the question', async () => {
    ask.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.signed_out, problem: 'signed_out' });
    renderChat();
    await userEvent.type(box(), 'My brand?');
    await userEvent.click(askButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in again');
    expect(box()).toHaveValue('My brand?');
  });

  it('lets the not-found page take over when the brand book was switched off', async () => {
    class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
      override state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      override render() {
        return this.state.failed ? <p>Not found</p> : this.props.children;
      }
    }
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    ask.mockRejectedValueOnce(Object.assign(new Error('off'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }));
    render(
      <Boundary>
        <Window questionsLeft={20} />
      </Boundary>,
    );
    await userEvent.type(box(), 'My brand?');
    await userEvent.click(askButton());
    expect(await screen.findByText('Not found')).toBeInTheDocument();
    quiet.mockRestore();
  });
});

describe('a chat with Xomoni (#748; the coach’s page, #546): the day’s questions', () => {
  it('says come back tomorrow, calmly, once they are used, keeping the conversation', () => {
    renderChat({ questionsLeft: 0, entries: [entry(1, 'question', 'My brand?'), entry(2, 'answer', COACH_ANSWER)] });
    expect(screen.getByRole('status')).toHaveTextContent(COACH_PROBLEM_MESSAGES.ai_tomorrow!);
    expect(screen.getByText(COACH_ANSWER)).toBeInTheDocument();
    expect(box()).toBeDisabled();
    expect(askButton()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(questionsLeftText(0))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('turns to come back tomorrow when the budget runs out on a question, keeping the question', async () => {
    ask.mockResolvedValueOnce({ error: COACH_PROBLEM_MESSAGES.ai_tomorrow, problem: 'ai_tomorrow' });
    renderChat({ questionsLeft: 1 });
    expect(screen.getByText(questionsLeftText(1))).toBeInTheDocument();
    await userEvent.type(box(), 'My brand?');
    await userEvent.click(askButton());
    expect(await screen.findByRole('status')).toHaveTextContent('Come back tomorrow');
    expect(box()).toHaveValue('My brand?');
    expect(box()).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('never says the coach is thinking beside come back tomorrow, in any frame', async () => {
    // State set after the action's await is drawn at once unless it joins the transition, which would leave the spinner's
    // status up beside the day's end for a frame: two statuses saying opposite things (S546-11 caught it in CI).
    ask.mockResolvedValueOnce({ error: COACH_PROBLEM_MESSAGES.ai_tomorrow, problem: 'ai_tomorrow' });
    const statusesPerFrame: string[][] = [];
    render(
      <Profiler
        id="coach"
        onRender={() => statusesPerFrame.push(screen.queryAllByRole('status').map((s) => s.textContent))}
      >
        <Window questionsLeft={1} />
      </Profiler>,
    );
    await userEvent.type(box(), 'My brand?');
    await userEvent.click(askButton());
    expect(await screen.findByRole('status')).toHaveTextContent('Come back tomorrow');
    expect(statusesPerFrame.some((frame) => frame.some((text) => text.includes(COACH_THINKING)))).toBe(true);
    expect(statusesPerFrame.filter((frame) => frame.length > 1)).toEqual([]);
  });

  it('says nothing of the count when it can’t be told', () => {
    renderChat({ questionsLeft: null });
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
  });

  it('words the count for one and for many', () => {
    expect(questionsLeftText(1)).toBe('1 question left today.');
    expect(questionsLeftText(1234)).toBe('1,234 questions left today.');
    expect(questionsLeftText(0)).toBe('No questions left today.');
  });
});
