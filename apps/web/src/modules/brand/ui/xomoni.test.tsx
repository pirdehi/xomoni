// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COACH_ANSWER } from '@test/fakes/brand';
import type { CoachOverview } from '../application/coach';
import type { CoachEntry } from '../domain/coach';
import type { CoachChat } from '../domain/coach-chats';
import { askXomoni, deleteXomoniChat, xomoniChat, xomoniOverview } from '../server/actions';
import { XOMONI_NO_CHATS, XOMONI_START_FIRST } from './coach-content';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { resetNavigation, setLocation } from '@test/fakes/navigation';
import { AskXomoniButton, XOMONI_HALO_COLOURS, XOMONI_MARK_SRC, XomoniAgent } from './xomoni';

vi.mock('../server/actions', () => ({
  xomoniOverview: vi.fn(),
  xomoniChat: vi.fn(),
  askXomoni: vi.fn(),
  deleteXomoniChat: vi.fn(),
}));
const overview = vi.mocked(xomoniOverview);
const openChat = vi.mocked(xomoniChat);
const ask = vi.mocked(askXomoni);
const remove = vi.mocked(deleteXomoniChat);

const chat = (n: number, title: string): CoachChat => ({
  id: `00000000-0000-4000-c000-00000000000${String(n)}`,
  title,
  updatedAt: `2026-12-1${String(n)}T09:00:00Z`,
});
const BIO = chat(2, 'My bio');
const VOICE = chat(1, 'My voice');
const entry = (n: number, kind: CoachEntry['kind'], text: string): CoachEntry => ({
  id: `e${String(n)}`,
  kind,
  text,
  at: `2026-12-12T09:0${String(n)}:00Z`,
});
const OVERVIEW: CoachOverview = {
  consented: true,
  chats: [BIO, VOICE],
  questionsLeft: 20,
  nextStep: null,
  testSet: 'four',
};

const launcher = () => screen.getByRole('button', { name: 'Ask Xomoni' });
const dialog = () => screen.getByRole('dialog', { name: 'Xomoni' });
const history = () => screen.getByRole('navigation', { name: 'Your chats' });
const box = () => screen.getByRole('textbox', { name: 'Your question' });

beforeEach(() => {
  overview.mockReset();
  overview.mockResolvedValue({ overview: OVERVIEW });
  openChat.mockReset();
  openChat.mockResolvedValue({
    view: { chat: BIO, entries: [entry(1, 'question', 'Bio?'), entry(2, 'answer', 'Lead.')] },
  });
  ask.mockReset();
  remove.mockReset();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  resetNavigation();
});

describe('Xomoni’s round button (#748)', () => {
  it('carries the site’s logo, and says what it does', () => {
    render(<XomoniAgent />);
    expect(launcher()).toHaveAttribute('aria-expanded', 'false');
    // The mark is a picture behind an empty element, hidden from assistive technology: the button's name says it.
    expect(launcher().querySelector('[data-xomoni-mark]')).toHaveAttribute('aria-hidden', 'true');
    expect(XOMONI_MARK_SRC).toBe('/brand-kit/xomoni-mark-colour.svg');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(overview).not.toHaveBeenCalled();
  });

  it('opens the window, reading the person’s chats once, and closes it again', async () => {
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    expect(dialog()).toBeInTheDocument();
    expect(launcher()).toHaveAttribute('aria-expanded', 'true');
    expect(await within(history()).findByRole('button', { name: 'My bio' })).toBeInTheDocument();
    expect(within(history()).getAllByRole('listitem')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Close Xomoni' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(launcher()).toHaveFocus();
    await userEvent.click(launcher());
    expect(overview).toHaveBeenCalledTimes(1);
  });

  it('is closed as a page opens, and closes when the person moves to another page (2026-12-17)', async () => {
    setLocation('/brand');
    const { rerender } = render(<XomoniAgent />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(launcher());
    expect(dialog()).toBeInTheDocument();
    setLocation('/brand/tests');
    rerender(<XomoniAgent />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(launcher()).toHaveAttribute('aria-expanded', 'false');
    // Back on the first page, it stays closed until asked.
    setLocation('/brand');
    rerender(<XomoniAgent />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('wears a halo in the logo’s own four colours', () => {
    const mark = readFileSync(
      path.join(import.meta.dirname, '..', '..', '..', '..', 'public', 'brand-kit', 'xomoni-mark-colour.svg'),
      'utf8',
    ).toLowerCase();
    for (const colour of XOMONI_HALO_COLOURS) expect(mark, colour).toContain(colour);
    expect(new Set(XOMONI_HALO_COLOURS).size).toBe(4);
  });

  it('closes with Escape, the focus back on the button', async () => {
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    await screen.findByRole('textbox', { name: 'Your question' });
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(launcher()).toHaveFocus();
  });

  it('opens by itself from ?xomoni=open, the address left as it was without it', async () => {
    window.history.replaceState(null, '', '/brand?xomoni=open&tab=1');
    render(<XomoniAgent />);
    expect(await screen.findByRole('dialog', { name: 'Xomoni' })).toBeInTheDocument();
    expect(window.location.search).toBe('?tab=1');
  });

  it('says where to start before the consent, never offering a question box', async () => {
    overview.mockResolvedValue({ overview: { ...OVERVIEW, consented: false, chats: [] } });
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    expect(await screen.findByText(XOMONI_START_FIRST)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start your brand book' })).toHaveAttribute('href', '/brand/start');
    expect(screen.queryByRole('textbox', { name: 'Your question' })).not.toBeInTheDocument();
  });

  it('says calmly when it can’t open, and tries again', async () => {
    overview.mockResolvedValueOnce({ error: 'Something went wrong on our side.', problem: 'failed' });
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    expect(await screen.findByText('Something went wrong on our side.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await within(history()).findByRole('button', { name: 'My bio' })).toBeInTheDocument();
  });
});

describe('Xomoni’s chats (#748)', () => {
  it('starts on a new chat: its first question starts a chat, which joins the history at the top, current', async () => {
    const started = chat(3, 'How should my voice sound?');
    ask.mockResolvedValue({
      exchange: {
        chat: started,
        question: entry(8, 'question', 'How should my voice sound?'),
        answer: entry(9, 'answer', COACH_ANSWER),
        questionsLeft: 19,
      },
    });
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    await userEvent.type(await screen.findByRole('textbox', { name: 'Your question' }), 'How should my voice sound?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(ask).toHaveBeenCalledWith('How should my voice sound?', null);
    expect(await screen.findByText(COACH_ANSWER)).toBeInTheDocument();
    const titles = within(history())
      .getAllByRole('listitem')
      .map((item) => within(item).getAllByRole('button')[0]?.textContent);
    expect(titles).toEqual(['How should my voice sound?', 'My bio', 'My voice']);
    expect(within(history()).getByRole('button', { name: 'How should my voice sound?' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    // The next question goes into the same chat, with its memory.
    await userEvent.type(box(), 'And my headline?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(ask).toHaveBeenLastCalledWith('And my headline?', started.id);
  });

  it('opens an earlier chat with its messages, and asks in it', async () => {
    ask.mockResolvedValue({
      exchange: {
        chat: { ...BIO, updatedAt: '2026-12-17T09:00:00Z' },
        question: entry(8, 'question', 'Shorter?'),
        answer: entry(9, 'answer', 'Here.'),
        questionsLeft: 19,
      },
    });
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    await userEvent.click(await within(history()).findByRole('button', { name: 'My bio' }));
    expect(openChat).toHaveBeenCalledWith(BIO.id);
    expect(await screen.findByText('Lead.')).toBeInTheDocument();
    await userEvent.type(box(), 'Shorter?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(ask).toHaveBeenCalledWith('Shorter?', BIO.id);
    expect(await screen.findByText('Here.')).toBeInTheDocument();
    expect(screen.getByText('Lead.')).toBeInTheDocument();
  });

  it('goes back to a new chat from New chat, its box empty', async () => {
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    await userEvent.click(await within(history()).findByRole('button', { name: 'My bio' }));
    await screen.findByText('Lead.');
    await userEvent.click(within(history()).getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('Lead.')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Starter questions' })).toBeInTheDocument();
  });

  it('says so when a chat can’t be opened, and stays on a new chat', async () => {
    openChat.mockResolvedValueOnce({ error: 'That isn’t here any more.', problem: 'not_found' });
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    await userEvent.click(await within(history()).findByRole('button', { name: 'My voice' }));
    expect(await screen.findByText('That isn’t here any more.')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Starter questions' })).toBeInTheDocument();
  });

  it('deletes a chat only once the person says so, and Keep leaves it', async () => {
    remove.mockResolvedValue({ deleted: VOICE.id });
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    await userEvent.click(await within(history()).findByRole('button', { name: 'Delete chat: My voice' }));
    await userEvent.click(within(history()).getByRole('button', { name: 'Keep' }));
    expect(remove).not.toHaveBeenCalled();
    expect(within(history()).getByRole('button', { name: 'My voice' })).toBeInTheDocument();
    await userEvent.click(within(history()).getByRole('button', { name: 'Delete chat: My voice' }));
    await userEvent.click(within(history()).getByRole('button', { name: 'Delete' }));
    expect(remove).toHaveBeenCalledWith(VOICE.id);
    await waitFor(() => expect(within(history()).queryByRole('button', { name: 'My voice' })).not.toBeInTheDocument());
  });

  it('leaves the chat it was showing when that one is deleted, and says when a deletion fails', async () => {
    remove.mockResolvedValueOnce({ error: 'Something went wrong on our side.', problem: 'failed' });
    remove.mockResolvedValueOnce({ deleted: BIO.id });
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    await userEvent.click(await within(history()).findByRole('button', { name: 'My bio' }));
    await screen.findByText('Lead.');
    await userEvent.click(within(history()).getByRole('button', { name: 'Delete chat: My bio' }));
    await userEvent.click(within(history()).getByRole('button', { name: 'Delete' }));
    expect(await within(history()).findByText('Something went wrong on our side.')).toBeInTheDocument();
    expect(screen.getByText('Lead.')).toBeInTheDocument();
    await userEvent.click(within(history()).getByRole('button', { name: 'Delete chat: My bio' }));
    await userEvent.click(within(history()).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Lead.')).not.toBeInTheDocument());
    expect(screen.getByRole('list', { name: 'Starter questions' })).toBeInTheDocument();
  });

  it('says there are no chats yet before the first', async () => {
    overview.mockResolvedValue({ overview: { ...OVERVIEW, chats: [] } });
    render(<XomoniAgent />);
    await userEvent.click(launcher());
    expect(await within(history()).findByText(XOMONI_NO_CHATS)).toBeInTheDocument();
  });
});

describe('the ways to the agent from the pages (#748)', () => {
  it('opens the window from a button on a page under the agent', async () => {
    render(
      <XomoniAgent>
        <AskXomoniButton>Ask Xomoni about my plan</AskXomoniButton>
      </XomoniAgent>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Ask Xomoni about my plan' }));
    expect(screen.getByRole('dialog', { name: 'Xomoni' })).toBeInTheDocument();
  });

  it('is a link to the journey with the window open where the agent isn’t on the page', () => {
    render(<AskXomoniButton>Ask Xomoni</AskXomoniButton>);
    expect(screen.getByRole('link', { name: 'Ask Xomoni' })).toHaveAttribute('href', '/brand?xomoni=open');
  });
});
