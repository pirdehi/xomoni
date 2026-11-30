// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { REACH_GUESS_NOTICE, type ReachPostSummary, type ReachSummary, type ReadAnswer } from '@xomoni/bridge';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FeatureAccess } from '@/modules/billing/ui/plan-gate';
import type { XomoniControls, XomoniReadRequest } from '@/modules/extension/ui/xomoni-actions';
import { REACH_EMPTY_WORDS, REACH_FREE_WORDS, ReachPlace, pageWords } from './reach-place';

// Reach on xomoni.com (#431, ADR-0045 point 6, ADR-0028 as amended): Xomoni's Reach, read in this browser for the
// period and order the person picks, 100 posts at a time; never stored or sent, and nothing leads to a cleanup. It is
// part of Plus (#423, CB.4.4): the server's answer opens it, and while it is closed Xomoni is asked nothing.

const MINE = '0b5e0b9e-7c1a-4d55-9a53-8f3f6a1c2d3e';

/** The server's answers for `reach-website` (#423): before sales open, on Plus, on Free, unread, without the paywall. */
const PREVIEW: FeatureAccess = { open: true, mark: 'preview', needs: 'plus' };
const PLUS: FeatureAccess = { open: true, mark: 'plan', needs: 'plus' };
const FREE: FeatureAccess = { open: false, reason: 'plan', needs: 'plus', pricing: true };
const UNAVAILABLE: FeatureAccess = { open: false, reason: 'unavailable', needs: 'plus', pricing: true };
const NO_PAYWALL: FeatureAccess = { open: true, mark: null, needs: 'plus' };

/** The badge beside the period, on a period longer than the free 30 days. */
const periodMark = () => document.querySelector('[data-feature="reach-history"]');

/** Reach, before sales open unless `access` says otherwise. */
const place = (xomoni: XomoniControls, access: FeatureAccess = PREVIEW) => (
  <ReachPlace xomoni={xomoni} access={access} />
);

const post = (n: number): ReachPostSummary => ({
  id: `18000000000000${String(n).padStart(5, '0')}`,
  createdAt: Date.UTC(2026, 10, 1) + n * 60_000,
  text: `Post ${String(n)}`,
  impressions: 1_000 - n,
  source: 'live',
  vsUsual: 1,
});

const SUMMARY: ReachSummary = {
  rangeDays: 30,
  csv: 0,
  live: 250,
  comparisons: [
    {
      id: 'links',
      verdict: 'clear-lower',
      a: { n: 20, median: 500 },
      b: { n: 22, median: 1_000 },
      ratio: 0.5,
      low: 0.4,
      high: 0.6,
    },
  ],
  months: [
    {
      month: '2026-08',
      labels: [{ name: 'SPAM_HIGH_RECALL', count: 3, scope: 'posts' }],
      postsInMonth: 212,
      eligible: null,
    },
  ],
  posts: Array.from({ length: 100 }, (_, i) => post(i + 1)),
  total: 250,
  suspects: [
    {
      id: '1800000000000000001',
      month: '2026-08',
      label: 'SPAM_HIGH_RECALL',
      confidence: 'low',
      ratio: 0.1,
      reasons: ['Seen 100 times: 10% of your usual 1,000 for text posts.'],
      guess: true,
    },
  ],
};

/** A `useXomoni` stand-in: Xomoni here unless `presence` says otherwise, answering reads with `answer`. */
function controls(
  answer: ReadAnswer | null | ((request: XomoniReadRequest) => ReadAnswer | null),
  presence: XomoniControls['presence'] = { kind: 'here', deviceId: MINE },
) {
  const read = vi.fn((request: XomoniReadRequest) =>
    Promise.resolve(typeof answer === 'function' ? answer(request) : answer),
  );
  const request = vi.fn(() => Promise.resolve());
  const xomoni: XomoniControls = {
    presence,
    request,
    busy: null,
    ui: null,
    read,
    changeSettings: vi.fn(() => Promise.resolve(null)),
  };
  return { xomoni, read, request };
}

const answering = (over: Partial<ReachSummary> = {}): ReadAnswer => ({
  ok: true,
  what: 'reach',
  reach: { ...SUMMARY, ...over },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ReachPlace', () => {
  it('reads the last 30 days, most seen first, and draws Xomoni’s answer', async () => {
    const { xomoni, read } = controls(answering());
    render(place(xomoni));
    expect(await screen.findByRole('region', { name: 'Comparisons' })).toBeInTheDocument();
    expect(read).toHaveBeenCalledWith({ what: 'reach', rangeDays: 30, order: 'best', offset: 0 });
    expect(screen.getByText(REACH_GUESS_NOTICE)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Posts 1–100 of 250');
    expect(screen.getByText(/nothing here reaches our servers/)).toBeInTheDocument();
    // Nothing here leads to a cleanup.
    expect(screen.queryByRole('button', { name: /clean|delete|remove/i })).not.toBeInTheDocument();
  });

  it('asks again for each period and order, from the first page, and marks the longer periods Plus · preview', async () => {
    const { xomoni, read } = controls(answering());
    render(place(xomoni));
    await screen.findByRole('region', { name: 'Comparisons' });
    expect(periodMark()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Next 100' }));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 100 })));
    await userEvent.click(
      within(screen.getByRole('tablist', { name: 'Period' })).getByRole('tab', { name: /^Last 90 days/ }),
    );
    await waitFor(() =>
      expect(read).toHaveBeenLastCalledWith({ what: 'reach', rangeDays: 90, order: 'best', offset: 0 }),
    );
    expect(periodMark()).toHaveTextContent('Plus · preview');
    await userEvent.click(
      within(screen.getByRole('tablist', { name: 'Period' })).getByRole('tab', { name: /^Everything/ }),
    );
    await waitFor(() => expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ rangeDays: null })));
    await userEvent.click(
      within(screen.getByRole('tablist', { name: 'Order' })).getByRole('tab', { name: /^Least seen/ }),
    );
    await waitFor(() =>
      expect(read).toHaveBeenLastCalledWith({ what: 'reach', rangeDays: null, order: 'worst', offset: 0 }),
    );
    await userEvent.click(
      within(screen.getByRole('tablist', { name: 'Period' })).getByRole('tab', { name: /^Last 30 days/ }),
    );
    await waitFor(() => expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ rangeDays: 30 })));
    expect(periodMark()).toBeNull();
  });

  it('pages the posts 100 at a time, both ways', async () => {
    const { xomoni, read } = controls((request) =>
      request.what === 'reach' && request.offset === 200
        ? answering({ posts: Array.from({ length: 50 }, (_, i) => post(201 + i)) })
        : answering(),
    );
    render(place(xomoni));
    await userEvent.click(await screen.findByRole('button', { name: 'Next 100' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Next 100' }));
    expect(await screen.findByText('Posts 201–250 of 250')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next 100' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Previous 100' }));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 100 })));
  });

  it('hands the posts shown over as CSV made in the browser', async () => {
    const created: Blob[] = [];
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: (blob: Blob) => {
        created.push(blob);
        return 'blob:reach';
      },
      revokeObjectURL: () => undefined,
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { xomoni } = controls(answering({ posts: [{ ...post(1), text: '=HYPERLINK("http://evil")' }], total: 1 }));
    render(place(xomoni));
    await userEvent.click(await screen.findByRole('button', { name: 'Download these posts (CSV)' }));
    expect(click).toHaveBeenCalledOnce();
    const text = await created[0]?.text();
    expect(text).toContain("'=HYPERLINK");
    expect(text).toContain('https://x.com/i/web/status/1800000000000000001');
  });

  it('says how to get views when Xomoni knows none', async () => {
    const { xomoni } = controls(
      answering({ live: 0, csv: 0, months: [], posts: [], total: 0, suspects: [], comparisons: [] }),
    );
    render(place(xomoni));
    expect(await screen.findByText(REACH_EMPTY_WORDS)).toBeInTheDocument();
    // Honest about today's one source, as the extension's Reach: no analytics export and no Premium on offer.
    expect(REACH_EMPTY_WORDS).toContain('the views X shows on your own posts and replies');
    expect(REACH_EMPTY_WORDS).not.toMatch(/analytics|premium/i);
    expect(screen.queryByRole('region', { name: 'Comparisons' })).not.toBeInTheDocument();
  });

  it('shows nothing of a refused answer, says why, and tries again', async () => {
    const { xomoni, read } = controls({ ok: false, reason: 'refused' });
    render(place(xomoni));
    expect(await screen.findByText(/Xomoni didn’t answer about Reach\./)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Comparisons' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  it('says to install the newest Xomoni when this one doesn’t know the read', async () => {
    const { xomoni } = controls({ ok: false, reason: 'invalid' });
    render(place(xomoni));
    expect(
      await screen.findByText(/Your Xomoni is older than this page and can’t show Reach here yet\./),
    ).toBeInTheDocument();
  });

  it('without Xomoni here, says where Reach lives, reads nothing, and offers the way to it', async () => {
    const { xomoni, read, request } = controls(null, { kind: 'not-installed' });
    render(place(xomoni));
    const notHere = screen.getByRole('region', { name: 'Reach: in Xomoni' });
    expect(notHere).toHaveTextContent('Reach is read from Xomoni on your computer');
    await userEvent.click(within(notHere).getByRole('button', { name: 'Open Reach in Xomoni' }));
    expect(request).toHaveBeenCalledWith({ kind: 'open', page: 'reach' });
    expect(read).not.toHaveBeenCalled();
  });

  it('opens Reach in Xomoni, and asks nothing else of it', async () => {
    const { xomoni, request } = controls(answering());
    render(place(xomoni));
    await userEvent.click(await screen.findByRole('button', { name: 'Open Reach in Xomoni' }));
    expect(request).toHaveBeenCalledWith({ kind: 'open', page: 'reach' });
    expect(request).toHaveBeenCalledOnce();
  });
});

describe('ReachPlace behind its plan (#423, CB.4.4)', () => {
  it('before sales open, reads Reach, and says it is part of Plus, open as a preview', async () => {
    const { xomoni, read } = controls(answering());
    render(place(xomoni, PREVIEW));
    expect(await screen.findByRole('region', { name: 'Comparisons' })).toBeInTheDocument();
    expect(read).toHaveBeenCalledWith({ what: 'reach', rangeDays: 30, order: 'best', offset: 0 });
    expect(screen.getByText('Plus · preview')).toBeInTheDocument();
    expect(
      screen.getByText(/^Reach on xomoni\.com is part of Plus\. Paid plans aren’t on sale yet\./),
    ).toBeInTheDocument();
  });

  it('on Plus, reads Reach, marks the place and its longer periods Plus, and says no preview', async () => {
    const { xomoni, read } = controls(answering());
    render(place(xomoni, PLUS));
    expect(await screen.findByRole('region', { name: 'Comparisons' })).toBeInTheDocument();
    expect(read).toHaveBeenCalled();
    expect(screen.getByText('Reach on xomoni.com is part of Plus, which your plan includes.')).toBeInTheDocument();
    await userEvent.click(
      within(screen.getByRole('tablist', { name: 'Period' })).getByRole('tab', { name: /^Last 90 days/ }),
    );
    await waitFor(() => expect(periodMark()).toHaveTextContent(/^Plus$/));
    expect(screen.queryByText(/preview/)).not.toBeInTheDocument();
  });

  it('without the paywall, reads Reach with no mark anywhere', async () => {
    const { xomoni, read } = controls(answering());
    render(place(xomoni, NO_PAYWALL));
    expect(await screen.findByRole('region', { name: 'Comparisons' })).toBeInTheDocument();
    expect(read).toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole('tablist', { name: 'Period' })).getByRole('tab', { name: /^Everything/ }),
    );
    await waitFor(() => expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ rangeDays: null })));
    expect(periodMark()).toBeNull();
    expect(screen.queryByText(/Plus/)).not.toBeInTheDocument();
  });

  it('on Free, asks Xomoni nothing about Reach: Part of Plus, See plans, and where Reach stays free', async () => {
    const { xomoni, read, request } = controls(answering());
    render(place(xomoni, FREE));
    const card = screen.getByRole('region', { name: 'Part of Plus' });
    expect(card).toHaveTextContent('Reach on xomoni.com is part of Plus. Your data stays in Xomoni either way.');
    expect(card).toHaveTextContent(REACH_FREE_WORDS);
    expect(within(card).getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/pricing');
    // Nothing of Reach is drawn or asked for, even after the page settles.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(read).not.toHaveBeenCalled();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Comparisons' })).not.toBeInTheDocument();
    expect(screen.queryByText(/preview/)).not.toBeInTheDocument();
    // Opening Reach in Xomoni, where the last 30 days are free, is all it hands over.
    await userEvent.click(within(card).getByRole('button', { name: 'Open Reach in Xomoni' }));
    expect(request).toHaveBeenCalledWith({ kind: 'open', page: 'reach' });
    expect(request).toHaveBeenCalledOnce();
    expect(read).not.toHaveBeenCalled();
  });

  it('on Free without Xomoni here, shows the plan’s card, not where Xomoni lives, and reads nothing', async () => {
    const { xomoni, read } = controls(answering(), { kind: 'not-installed' });
    render(place(xomoni, FREE));
    expect(screen.getByRole('region', { name: 'Part of Plus' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Reach: in Xomoni' })).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(read).not.toHaveBeenCalled();
  });

  it('with a plan that couldn’t be read, says so, never Free, and reads nothing', async () => {
    const { xomoni, read } = controls(answering());
    render(place(xomoni, UNAVAILABLE));
    const card = screen.getByRole('region', { name: 'We couldn’t check your plan' });
    expect(card).toHaveTextContent('Reach on xomoni.com is part of Plus, and opens once your plan is checked.');
    expect(card.textContent).not.toMatch(/\bFree\b/);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(read).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Part of Plus' })).not.toBeInTheDocument();
  });
});

describe('pageWords', () => {
  it('names the posts shown, and nothing without any', () => {
    expect(pageWords(0, 100, 342)).toBe('Posts 1–100 of 342');
    expect(pageWords(1_000, 5, 1_005)).toBe('Posts 1,001–1,005 of 1,005');
    expect(pageWords(0, 0, 0)).toBeNull();
  });
});
