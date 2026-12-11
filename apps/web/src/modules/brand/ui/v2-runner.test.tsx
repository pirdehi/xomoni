// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASIC_ANSWERS, V2_TAKE_ID, v2Take } from '@test/fakes/brand-v2';
import { ANSWERS_V2_API_PATH } from '../domain/answer-write-v2';
import { type PublicInstrumentV2, parseInstrumentV2, publicInstrumentV2 } from '../domain/instrument-v2';
import { SAMPLE_PUBLIC_TEST } from '../domain/sample-test-v2';
import type { AdvancedAccess, TakeV2 } from '../domain/session-v2';
import { V2_WORDS } from './v2-content';
import { TestV2Runner, advancedCount, advancedOnlyTitles, pagePosition, partTitle } from './v2-runner';

/** A made-up test of one Likert part: `statements` at basic and `more` at advanced, titled or not. */
function madeUp({ statements, more, title }: { statements: number; more: number; title: boolean }): PublicInstrumentV2 {
  const checked = parseInstrumentV2({
    schema: 2,
    key: 'personality',
    version: 1,
    title: 'A made-up test',
    intro: 'Synthetic.',
    dimensions: [{ key: 'a', name: 'A', description: 'Synthetic.' }],
    parts: [
      {
        key: 'many',
        kind: 'likert',
        level: 'basic',
        ...(title ? { title: 'Many statements' } : {}),
        scale: { min: 1, max: 5, labels: ['One', 'Two', 'Three', 'Four', 'Five'] },
        items: Array.from({ length: statements + more }, (_, i) => ({
          key: `m${String(i + 1)}`,
          level: i < statements ? 'basic' : 'advanced',
          text: `Synthetic statement ${String(i + 1)}.`,
          dimension: 'a',
        })),
      },
    ],
  });
  if (!checked.ok) throw new Error(checked.problems.join('; '));
  return publicInstrumentV2(checked.instrument);
}

const noActions = () => ({
  finish: vi.fn(() => Promise.resolve({})),
  continueAdvanced: vi.fn(() => Promise.resolve({})),
});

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

function run(take: TakeV2, access: AdvancedAccess = 'active', resultsHref?: string) {
  const actions = { finish: vi.fn(() => Promise.resolve({})), continueAdvanced: vi.fn(() => Promise.resolve({})) };
  render(
    <TestV2Runner
      test={SAMPLE_PUBLIC_TEST}
      take={take}
      access={access}
      actions={actions}
      {...(resultsHref ? { resultsHref } : {})}
    />,
  );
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

  it('links a finished level to its results, the test’s own page or the one given (#621)', () => {
    serveAnswers();
    run(v2Take({ status: 'completed', answers: BASIC_ANSWERS }));
    const done = screen.getByRole('region', { name: V2_WORDS.basicDone });
    expect(done).toHaveTextContent(V2_WORDS.doneLead);
    expect(within(done).getByRole('link', { name: V2_WORDS.seeResults })).toHaveAttribute(
      'href',
      '/brand/tests/v2/values-why/results',
    );
    cleanup();
    run(
      v2Take({ status: 'completed', level: 'advanced', answers: BASIC_ANSWERS }),
      'none',
      '/brand/tests/v2/sample/results',
    );
    expect(
      within(screen.getByRole('region', { name: V2_WORDS.advancedDone })).getByRole('link', {
        name: V2_WORDS.seeResults,
      }),
    ).toHaveAttribute('href', '/brand/tests/v2/sample/results');
  });

  it('shows no results link while the level is open', () => {
    serveAnswers();
    run(v2Take());
    expect(screen.queryByRole('link', { name: V2_WORDS.seeResults })).toBeNull();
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

  it('names what the advanced level adds, part by part, and nothing more for a test of one part', () => {
    expect(advancedOnlyTitles(SAMPLE_PUBLIC_TEST)).toEqual([
      'How much is each like you? (1 more)',
      'Sort your value cards (2 more)',
      'In your own words (1 more)',
      'Between two poles',
      'The life you haven’t lived (optional)',
    ]);
    expect(advancedCount(SAMPLE_PUBLIC_TEST)).toBe(10);
    expect(advancedOnlyTitles(madeUp({ statements: 30, more: 90, title: false }))).toEqual([]);
  });

  it('names a part without a title by its kind, never by the test’s title', () => {
    serveAnswers();
    const test = madeUp({ statements: 3, more: 0, title: false });
    render(<TestV2Runner test={test} take={v2Take()} access="active" actions={noActions()} />);
    expect(screen.getByRole('heading', { level: 2, name: V2_WORDS.partTitle.likert })).toBeInTheDocument();
    expect(partTitle(SAMPLE_PUBLIC_TEST.parts[0]!)).toBe('How much is each like you?');
    // One part on one page: no "Part 1 of 1".
    expect(screen.queryByText(/Part 1 of 1|Page 1 of 1/)).toBeNull();
  });

  it('shows the test’s intro on its first page only', async () => {
    serveAnswers();
    run(v2Take());
    expect(screen.getByText(SAMPLE_PUBLIC_TEST.intro)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.queryByText(SAMPLE_PUBLIC_TEST.intro)).toBeNull();
  });

  it('splits a big part over pages, numbered on, and opens on the page of the first question left', async () => {
    serveAnswers();
    const test = madeUp({ statements: 60, more: 0, title: true });
    const answers = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`m${String(i + 1)}`, 3]));
    render(<TestV2Runner test={test} take={v2Take({ answers })} access="active" actions={noActions()} />);
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    const groups = screen.getAllByRole('radiogroup');
    expect(groups).toHaveLength(20);
    expect(groups[0]).toHaveAccessibleName(/^21\. /);
    expect(screen.getByText('25 of 60 answered')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(screen.getAllByRole('radiogroup')[0]).toHaveAccessibleName(/^1\. /);
  });

  it('counts an optional prompt left empty as skipped at Finish, and finishes', async () => {
    const posts = serveAnswers();
    const { 'why-1': _left, ...rest } = BASIC_ANSWERS;
    const actions = run(v2Take({ answers: rest }));
    await userEvent.click(screen.getByRole('button', { name: 'Finish the basic level' }));
    await waitFor(() => expect(actions.finish).toHaveBeenCalled());
    expect(posts.map((post) => post.body.answers)).toEqual([{ 'why-1': { skipped: true } }]);
  });

  it('names each question left, as a link that shows it on its page', async () => {
    serveAnswers();
    const { v02: _a, fc1: _b, ...rest } = BASIC_ANSWERS;
    const actions = run(v2Take({ answers: rest }));
    for (let i = 0; i < 5; i++) await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Part 6 of 6')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Finish the basic level' }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Answer every question to finish: 2 are left.');
    expect(screen.getByText('Part 1 of 6')).toBeInTheDocument();
    const links = within(alert).getAllByRole('button');
    expect(links.map((link) => link.textContent)).toEqual([
      '2. Sample: I like to set myself hard goals.',
      'Group 1 of “Most and least like you”',
    ]);
    await userEvent.click(links[1]!);
    expect(screen.getByText('Part 4 of 6')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Most like me Sample: I make sure everyone is heard.' })).toHaveFocus(),
    );
    expect(actions.finish).not.toHaveBeenCalled();
  });

  it('keeps an answer the server refused marked and listed, never counted as saved, until it is changed', async () => {
    const posts = serveAnswers([
      {
        status: 422,
        body: { ok: false, error: 'That answer doesn’t fit.', problems: { v01: 'Choose one point of the scale.' } },
      },
    ]);
    run(v2Take());
    await userEvent.click(screen.getAllByRole('radio', { name: 'Like me' })[0]!);
    const warning = await screen.findByText(V2_WORDS.refused(1));
    expect(
      within(warning.closest('[role="alert"]')!).getByRole('button', { name: /^1\. Sample: helping/ }),
    ).toBeVisible();
    expect(screen.getByText('Choose one point of the scale.')).toBeInTheDocument();
    expect(screen.getByText('2 of 14 answered')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await userEvent.click(screen.getAllByRole('radio', { name: 'Somewhat like me' })[0]!);
    await waitFor(() => expect(screen.getByText('3 of 14 answered')).toBeInTheDocument());
    expect(screen.queryByText(V2_WORDS.refused(1))).toBeNull();
    expect(posts.map((post) => post.body.answers)).toEqual([{ v01: 5 }, { v01: 4 }]);
  });

  it('won’t finish while an answer stands refused, and names it', async () => {
    serveAnswers([
      {
        status: 422,
        body: { ok: false, error: 'That answer doesn’t fit.', problems: { 'why-1': 'That answer is too long.' } },
      },
    ]);
    const { 'why-1': _left, ...rest } = BASIC_ANSWERS;
    const actions = run(v2Take({ answers: rest }));
    await userEvent.click(screen.getByRole('button', { name: 'Finish the basic level' }));
    await waitFor(() => expect(screen.getAllByText(V2_WORDS.refused(1)).length).toBeGreaterThan(0));
    expect(actions.finish).not.toHaveBeenCalled();
  });

  it('offers the next test once this one is done', () => {
    serveAnswers();
    render(
      <TestV2Runner
        test={SAMPLE_PUBLIC_TEST}
        take={v2Take({ status: 'completed', level: 'advanced', answers: BASIC_ANSWERS })}
        access="active"
        actions={noActions()}
        next={{ title: 'Strengths and career interests', href: '/brand/tests/v2/strengths-career' }}
      />,
    );
    const done = screen.getByRole('region', { name: V2_WORDS.advancedDone });
    expect(done).toHaveTextContent(V2_WORDS.doneLead);
    expect(within(done).getByRole('link', { name: 'Strengths and career interests' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/strengths-career',
    );
  });

  it('says where a page is: the part, the page of a big part, or nothing for one short part', () => {
    const page = { part: SAMPLE_PUBLIC_TEST.parts[0]!, from: 0, to: 3 } as const;
    expect(pagePosition({ ...page, partIndex: 1, parts: 5, page: 0, pages: 3 } as never)).toBe(
      'Part 2 of 5 · Page 1 of 3',
    );
    expect(pagePosition({ ...page, partIndex: 0, parts: 1, page: 1, pages: 5 } as never)).toBe('Page 2 of 5');
    expect(pagePosition({ ...page, partIndex: 0, parts: 1, page: 0, pages: 1 } as never)).toBe('');
  });
});
