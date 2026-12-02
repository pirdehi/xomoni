// @vitest-environment happy-dom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from '@test/fakes/navigation';
import { BOOK_ID, MADE_BOOK, NEW_BOOK, VERSIONS, job, jobs } from '@test/fakes/brand-book';
import { BOOK_SECTION_KEYS, type BookSectionKey } from '../domain/book';
import type { SectionJob } from '../domain/book-generation';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { createBrandBook, finishBrandBook, generateBookSection } from '../server/actions';
import { BOOK_NOT_A_DIAGNOSIS } from './book-content';
import { BUSY_WAIT_MS, BookMaker, BookProblemBar } from './book-maker';

vi.mock('../server/actions', () => ({
  createBrandBook: vi.fn(),
  generateBookSection: vi.fn(),
  finishBrandBook: vi.fn(),
}));
const create = vi.mocked(createBrandBook);
const generate = vi.mocked(generateBookSection);
const finish = vi.mocked(finishBrandBook);

/** The section the action was asked for. */
const keyOf = (input: unknown) => (input as { section: BookSectionKey }).section;
const made = (input: unknown): { job: SectionJob } => ({ job: job(keyOf(input), 'done') });
const asked = () => generate.mock.calls.map(([input]) => keyOf(input));
const sections = () => screen.getByRole('region', { name: 'Sections' });
const line = (title: string) =>
  within(sections())
    .getAllByRole('listitem')
    .find((item) => item.textContent.includes(title)) as HTMLElement;

beforeEach(() => {
  create.mockReset();
  generate.mockReset();
  finish.mockReset();
  router.refresh.mockReset();
  generate.mockImplementation((input) => Promise.resolve(made(input)));
  finish.mockResolvedValue({ versionId: VERSIONS.generated });
  create.mockResolvedValue({ status: { book: NEW_BOOK, jobs: jobs() } });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the brand book before it is made (#543)', () => {
  it('says what the book is, what it costs of the day’s requests, and that it is insight', () => {
    render(<BookMaker book={null} jobs={[]} callsLeft={56} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your brand book' })).toBeInTheDocument();
    expect(screen.getByText(/twenty sections/)).toBeInTheDocument();
    expect(
      screen.getByText('Your book needs 20 requests to Xomoni’s brand AI. You have 56 left today.'),
    ).toBeInTheDocument();
    expect(screen.getByText(BOOK_NOT_A_DIAGNOSIS)).toBeInTheDocument();
    expect(generate).not.toHaveBeenCalled();
  });

  it('says the rest comes tomorrow when today’s requests won’t make the whole book, and nothing when unknown', () => {
    const { rerender } = render(<BookMaker book={null} jobs={[]} callsLeft={8} />);
    expect(screen.getByText(/you have 8 left today\. The rest is made tomorrow/)).toBeInTheDocument();
    rerender(<BookMaker book={null} jobs={[]} callsLeft={null} />);
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
  });

  it('can’t start when today’s requests are used up, and says to come back tomorrow', () => {
    render(<BookMaker book={null} jobs={[]} callsLeft={0} />);
    expect(screen.getByRole('button', { name: 'Create my brand book' })).toBeDisabled();
    expect(screen.getByText(/Come back tomorrow to make your book/)).toBeInTheDocument();
  });

  it('creates the book and makes its twenty sections in order, then puts it together', async () => {
    render(<BookMaker book={null} jobs={[]} callsLeft={56} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create my brand book' }));
    await waitFor(() => expect(finish).toHaveBeenCalledWith(BOOK_ID));
    expect(asked()).toEqual(BOOK_SECTION_KEYS);
    expect(generate).toHaveBeenCalledWith({ book: BOOK_ID, section: 'cover' });
    expect(screen.getByRole('status')).toHaveTextContent('Putting your brand book together…');
    expect(within(line('Guardrails and how to measure')).getByText('Made')).toBeInTheDocument();
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('says why it couldn’t start, with Try again', async () => {
    create.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.busy, problem: 'busy' });
    render(<BookMaker book={null} jobs={[]} callsLeft={56} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create my brand book' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.busy);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  });

  it('shows the book the person already made, from another tab', async () => {
    create.mockResolvedValueOnce({ status: { book: MADE_BOOK, jobs: [] } });
    render(<BookMaker book={null} jobs={[]} callsLeft={56} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create my brand book' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(generate).not.toHaveBeenCalled();
  });
});

describe('the brand book being made (#543)', () => {
  it('goes on where it stopped as the page opens, making only the sections not made', async () => {
    render(<BookMaker book={NEW_BOOK} jobs={jobs(12)} callsLeft={40} />);
    expect(screen.getByText(/you can close this page and come back/)).toBeInTheDocument();
    await waitFor(() => expect(finish).toHaveBeenCalled());
    expect(asked()).toEqual(BOOK_SECTION_KEYS.slice(12));
    expect(screen.getByRole('progressbar', { name: 'Sections made' })).toBeInTheDocument();
  });

  it('shows each section’s state and the book’s progress as it goes', async () => {
    let release: (() => void) | undefined;
    generate.mockImplementationOnce((input) => new Promise((resolve) => (release = () => resolve(made(input)))));
    render(<BookMaker book={NEW_BOOK} jobs={jobs(3)} callsLeft={40} />);
    expect(await within(line('Primary archetype')).findByText('Making…')).toBeInTheDocument();
    expect(within(line('Your story')).getByText('Made')).toBeInTheDocument();
    expect(within(line('Personality profile')).getByText('Waiting')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('3 of 20 sections made.');
    act(() => release?.());
    await waitFor(() => expect(finish).toHaveBeenCalled());
  });

  it('puts together a book whose sections are all made, with no section asked for', async () => {
    render(<BookMaker book={NEW_BOOK} jobs={jobs(20)} callsLeft={40} />);
    await waitFor(() => expect(finish).toHaveBeenCalledWith(BOOK_ID));
    expect(generate).not.toHaveBeenCalled();
  });

  it('stops at a failure, keeps what is made, and Try again goes on from that section', async () => {
    generate.mockImplementation((input) =>
      Promise.resolve(
        keyOf(input) === 'values' ? { error: BRAND_PROBLEM_MESSAGES.ai_busy, problem: 'ai_busy' } : made(input),
      ),
    );
    render(<BookMaker book={NEW_BOOK} jobs={jobs(5)} callsLeft={40} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.ai_busy);
    expect(within(line('Values and motivations')).getByText('Didn’t come out')).toBeInTheDocument();
    expect(within(line('Personality profile')).getByText('Made')).toBeInTheDocument();
    expect(asked()).toEqual(['personality', 'values']);
    expect(finish).not.toHaveBeenCalled();
    generate.mockImplementation((input) => Promise.resolve(made(input)));
    await userEvent.click(within(line('Values and motivations')).getByRole('button', { name: /Try again/ }));
    await waitFor(() => expect(finish).toHaveBeenCalled());
    expect(asked().slice(2, 4)).toEqual(['values', 'strengths']);
  });

  it('tries a section that failed earlier first when the page opens again', async () => {
    const list = jobs(4).map((found) => (found.key === 'story' ? job('story', 'failed', { error: 'timeout' }) : found));
    render(<BookMaker book={NEW_BOOK} jobs={list} callsLeft={40} />);
    await waitFor(() => expect(finish).toHaveBeenCalled());
    expect(asked()[0]).toBe('story');
  });

  it('says to come back tomorrow without asking when today’s requests are used up, and keeps the progress', async () => {
    render(<BookMaker book={NEW_BOOK} jobs={jobs(9)} callsLeft={0} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.ai_tomorrow);
    expect(screen.getByRole('status')).toHaveTextContent('9 of 20 sections made.');
    expect(generate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(generate).toHaveBeenCalled());
  });

  it('says come back tomorrow when the requests run out on the way', async () => {
    generate.mockImplementation((input) =>
      Promise.resolve(
        keyOf(input) === 'strengths'
          ? { error: BRAND_PROBLEM_MESSAGES.ai_tomorrow, problem: 'ai_tomorrow' }
          : made(input),
      ),
    );
    render(<BookMaker book={NEW_BOOK} jobs={jobs(5)} callsLeft={3} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Come back tomorrow');
    expect(screen.getByRole('status')).toHaveTextContent('7 of 20 sections made.');
  });

  it('waits for a section being made in another tab, then goes on, never making it twice', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    generate.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.busy, problem: 'busy' });
    render(<BookMaker book={NEW_BOOK} jobs={jobs(19)} callsLeft={40} />);
    expect(await screen.findByText(/being made in another tab/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(BUSY_WAIT_MS));
    await waitFor(() => expect(finish).toHaveBeenCalled());
    expect(asked()).toEqual(['guardrails', 'guardrails']);
  });

  it('says the request failed when it didn’t get through, and when putting the book together failed', async () => {
    generate.mockRejectedValueOnce(new Error('offline'));
    render(<BookMaker book={NEW_BOOK} jobs={jobs(19)} callsLeft={40} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
    finish.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.sections_pending, problem: 'sections_pending' });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(BRAND_PROBLEM_MESSAGES.sections_pending)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  class Boundary extends Component<{ children: ReactNode }, { caught: boolean }> {
    override state = { caught: false };
    static getDerivedStateFromError() {
      return { caught: true };
    }
    override render() {
      return this.state.caught ? <p>Caught by the boundary</p> : this.props.children;
    }
  }

  it('passes a redirect the action asked for (signed out, an earlier step) on to Next.js’s boundary', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    generate.mockRejectedValueOnce(
      Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;push;/login;307;' }),
    );
    render(
      <Boundary>
        <BookMaker book={NEW_BOOK} jobs={jobs(2)} callsLeft={40} />
      </Boundary>,
    );
    expect(await screen.findByText('Caught by the boundary')).toBeInTheDocument();
    expect(generate).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });

  it('passes a redirect from creating the book on too', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    create.mockRejectedValueOnce(
      Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;push;/brand/analyses;307;' }),
    );
    render(
      <Boundary>
        <BookMaker book={null} jobs={[]} callsLeft={40} />
      </Boundary>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Create my brand book' }));
    expect(await screen.findByText('Caught by the boundary')).toBeInTheDocument();
    quiet.mockRestore();
  });
});

describe('BookProblemBar (#543)', () => {
  it('offers Reload for a book changed in another tab, Try again for the brand AI, and nothing otherwise', async () => {
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => undefined);
    const { rerender } = render(
      <BookProblemBar problem={{ message: 'Stale', problem: 'book_stale' }} onRetry={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalled();
    const retry = vi.fn();
    rerender(<BookProblemBar problem={{ message: 'Busy', problem: 'ai_busy' }} onRetry={retry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
    rerender(<BookProblemBar problem={{ message: 'Bad', problem: 'invalid_book' }} onRetry={retry} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    reload.mockRestore();
  });
});
