// @vitest-environment happy-dom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASIC_ANSWERS, V2_TAKE_ID, v2Take } from '@test/fakes/brand-v2';
import { ANSWERS_V2_API_PATH } from '../domain/answer-write-v2';
import { SAMPLE_PUBLIC_TEST } from '../domain/sample-test-v2';
import type { AdvancedAccess, TakeV2 } from '../domain/session-v2';
import { V2_WORDS } from './v2-content';
import { TestV2Runner, advancedCount, advancedOnlyTitles } from './v2-runner';

/** The site's route, played: each post recorded and answered from `answers` in turn (then saved). */
function serveAnswers(answers: { status: number; body: unknown }[] = []) {
  const posts: { url: string; body: Record<string, unknown>; keepalive: boolean }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      posts.push({
        url,
        body: JSON.parse(init.body as string) as Record<string, unknown>,
        keepalive: init.keepalive === true,
      });
      const next = answers.shift() ?? { status: 200, body: { ok: true, saved: 1 } };
      return Promise.resolve(Response.json(next.body, { status: next.status }));
    }),
  );
  return posts;
}

function run(take: TakeV2, access: AdvancedAccess = 'active') {
  const actions = { finish: vi.fn(() => Promise.resolve({})), continueAdvanced: vi.fn(() => Promise.resolve({})) };
  render(<TestV2Runner test={SAMPLE_PUBLIC_TEST} take={take} access={access} actions={actions} />);
  return actions;
}

describe('TestV2Runner (#617)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('opens a new take on its first part, at basic, with its progress and sources', () => {
    serveAnswers();
    run(v2Take());
    expect(screen.getByRole('heading', { level: 1, name: SAMPLE_PUBLIC_TEST.title })).toBeInTheDocument();
    expect(screen.getAllByText('Basic level').length).toBeGreaterThan(0);
    expect(screen.queryByText('Advanced level')).toBeNull();
    expect(screen.getByText('Part 1 of 6')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'How much is each like you?' })).toBeInTheDocument();
    expect(screen.getByText('2 of 14 answered')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: V2_WORDS.sourcesTitle })).toBeInTheDocument();
  });

  it('picks up where the take stopped, on another day or device', () => {
    serveAnswers();
    run(v2Take({ answers: { v01: 4, v02: 4, v03: 4 } }));
    expect(screen.getByRole('heading', { level: 2, name: 'Your life now, and in a year' })).toBeInTheDocument();
  });

  it('saves each answer as given to the five tests’ route, with the test and the take', async () => {
    const posts = serveAnswers();
    run(v2Take());
    await userEvent.click(screen.getAllByRole('radio', { name: 'Like me' })[0]!);
    await waitFor(() => expect(screen.getByText('All answers saved.')).toBeInTheDocument());
    expect(posts[0]).toEqual({
      url: ANSWERS_V2_API_PATH,
      keepalive: false,
      body: { test: 'values-why', sessionId: V2_TAKE_ID, answers: { v01: 5 } },
    });
  });

  it('keeps an answer the server couldn’t save, with Try again', async () => {
    serveAnswers([{ status: 503, body: { ok: false, error: 'We couldn’t save that.' } }]);
    run(v2Take());
    await userEvent.click(screen.getAllByRole('radio', { name: 'Like me' })[0]!);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t save that.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('All answers saved.')).toBeInTheDocument());
    expect(screen.getAllByRole('radio', { name: 'Like me' })[0]).toBeChecked();
  });

  it('moves part by part, the focus on each part’s heading', async () => {
    serveAnswers();
    run(v2Take());
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const heading = screen.getByRole('heading', { level: 2, name: 'Your life now, and in a year' });
    expect(heading).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('Part 1 of 6')).toBeInTheDocument();
  });

  it('won’t finish with questions left, and goes to the first one', async () => {
    serveAnswers();
    const actions = run(v2Take({ answers: { ...BASIC_ANSWERS, v02: undefined } as never }));
    for (let i = 0; i < 5; i++) await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Finish the basic level' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Answer every question to finish: 1 is left.');
    expect(screen.getByText('Part 1 of 6')).toBeInTheDocument();
    expect(actions.finish).not.toHaveBeenCalled();
  });

  it('finishes a complete level', async () => {
    serveAnswers();
    const actions = run(v2Take({ answers: BASIC_ANSWERS }));
    await userEvent.click(screen.getByRole('button', { name: 'Finish the basic level' }));
    await waitFor(() => expect(actions.finish).toHaveBeenCalled());
  });

  it('shows basic done, what advanced adds and Continue to advanced, with no lock and no price', async () => {
    serveAnswers();
    const actions = run(v2Take({ status: 'completed', answers: BASIC_ANSWERS }));
    const done = screen.getByRole('region', { name: V2_WORDS.basicDone });
    expect(done).toHaveTextContent(`${String(advancedCount(SAMPLE_PUBLIC_TEST))} more questions`);
    expect(
      within(done)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toContain('Between two poles');
    expect(done.textContent).not.toMatch(/[$€£]|\bprice\b|Available with|locked/i);
    for (const radio of screen.queryAllByRole('radio')) expect(radio).toBeDisabled();
    await userEvent.click(within(done).getByRole('button', { name: V2_WORDS.continueAdvanced }));
    await waitFor(() => expect(actions.continueAdvanced).toHaveBeenCalled());
  });

  it('offers no way on, and no call to action, when the access port says otherwise (after payment)', () => {
    serveAnswers();
    run(v2Take({ status: 'completed', answers: BASIC_ANSWERS }), 'none');
    expect(screen.getByRole('heading', { name: V2_WORDS.basicDone })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: V2_WORDS.continueAdvanced })).toBeNull();
    expect(screen.queryByText(/more questions/)).toBeNull();
  });

  it('at advanced, shows both levels’ progress and asks the advanced parts', () => {
    serveAnswers();
    run(v2Take({ level: 'advanced', answers: BASIC_ANSWERS }));
    expect(screen.getAllByText('Advanced level').length).toBeGreaterThan(0);
    expect(screen.getByText('Part 1 of 8')).toBeInTheDocument();
    expect(screen.getAllByRole('radiogroup')).toHaveLength(4);
  });

  it('sends what isn’t saved yet as the page hides', async () => {
    const posts = serveAnswers();
    const { 'why-1': _left, ...rest } = BASIC_ANSWERS;
    run(v2Take({ answers: rest }));
    await userEvent.type(screen.getByRole('textbox', { name: /free year/ }), 'Sail');
    expect(posts).toHaveLength(0);
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(posts.at(-1)).toMatchObject({ keepalive: true, body: { answers: { 'why-1': { text: 'Sail' } } } });
  });

  it('names what the advanced level adds', () => {
    expect(advancedOnlyTitles(SAMPLE_PUBLIC_TEST)).toEqual([
      'More of How much is each like you?',
      'More of Sort your value cards',
      'More of In your own words',
      'Between two poles',
      'The life you haven’t lived (optional)',
    ]);
    expect(advancedCount(SAMPLE_PUBLIC_TEST)).toBe(10);
  });
});
