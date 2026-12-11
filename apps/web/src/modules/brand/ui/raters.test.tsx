// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetNavigation, router } from '@test/fakes/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RaterLink, RaterOverview } from '../domain/raters';
import { closeRaterRound, makeRaterLinks, revokeRaterLink } from '../server/actions';
import { RatersPage } from './raters';
import {
  CLOSED_RELEASED,
  CLOSED_TOO_FEW,
  COPY_NOW,
  EARLIER_SHOWN,
  NEW_ROUND,
  NOT_READY,
  NO_LINKS_LEFT,
  NO_LINKS_TITLE,
  NO_LINKS_YET,
  READY_TO_CLOSE,
  UNDER_MINIMUM,
} from './raters-content';

vi.mock('../server/actions', () => ({ makeRaterLinks: vi.fn(), revokeRaterLink: vi.fn(), closeRaterRound: vi.fn() }));
const make = vi.mocked(makeRaterLinks);
const revoke = vi.mocked(revokeRaterLink);
const close = vi.mocked(closeRaterRound);

/** An open round, and a closed one. */
const OPEN = { status: 'open', openedAt: '2026-12-09T09:00:00Z', closedAt: null } as const;
const CLOSED = { status: 'closed', openedAt: '2026-12-01T09:00:00Z', closedAt: '2026-12-11T09:00:00Z' } as const;

const NOW = Date.parse('2026-12-10T09:00:00Z');
const TOKEN = 'T'.repeat(43);

const link = (n: number, over: Partial<RaterLink> = {}): RaterLink => ({
  id: `00000000-0000-4000-a000-00000000000${String(n)}`,
  label: `Synthetic friend ${String(n)}`,
  shownName: 'Ada',
  state: 'waiting',
  createdAt: '2026-12-09T09:00:00Z',
  expiresAt: '2026-12-23T09:00:00Z',
  ...over,
});

function overview(over: Partial<RaterOverview> = {}): RaterOverview {
  return {
    formReady: true,
    round: OPEN,
    counts: { waiting: 1, answered: 1, expired: 0, closed: 0 },
    released: false,
    links: [link(1), link(2, { state: 'answered' })],
    ...over,
  };
}

describe('RatersPage (#619)', () => {
  beforeEach(() => {
    resetNavigation();
    make.mockReset();
    revoke.mockReset();
    close.mockReset();
  });

  it('says how many answered, out of the three needed, and each state’s count', () => {
    render(<RatersPage overview={overview()} now={NOW} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Other people’s view' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '1 of 3 answers so far' })).toBeInTheDocument();
    expect(screen.getByText(UNDER_MINIMUM)).toBeInTheDocument();
    const counts = screen.getByRole('list', { name: 'Your links by state' });
    expect(counts).toHaveTextContent('Waiting: 1');
    expect(counts).toHaveTextContent('Answered: 1');
    expect(counts).toHaveTextContent('Expired: 0');
    expect(counts).toHaveTextContent('Closed: 0');
  });

  it('with three answers in an open round, asks the person to close it, never showing what anyone said', () => {
    const links = [1, 2, 3].map((n) => link(n, { state: 'answered' }));
    render(
      <RatersPage
        overview={overview({ counts: { waiting: 0, answered: 3, expired: 0, closed: 0 }, links })}
        now={NOW}
      />,
    );
    expect(screen.getByRole('heading', { name: '3 people answered' })).toBeInTheDocument();
    expect(screen.getByText(READY_TO_CLOSE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close the round' })).toBeInTheDocument();
    expect(screen.getAllByText('Answered. What they said is pooled with the others.')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /Revoke/ })).not.toBeInTheDocument();
    expect(screen.queryByText(EARLIER_SHOWN)).not.toBeInTheDocument();
  });

  it('says an earlier round’s view stays in the report while a new one is open (#637)', () => {
    render(<RatersPage overview={overview({ released: true })} now={NOW} />);
    expect(screen.getByText(UNDER_MINIMUM)).toBeInTheDocument();
    expect(screen.getByText(EARLIER_SHOWN)).toBeInTheDocument();
  });

  it('shows a round closed with three answers or more as in the report, with no Close or Revoke (#637)', () => {
    const links = [link(1, { state: 'answered' }), link(2, { state: 'answered' }), link(3, { state: 'answered' })];
    render(
      <RatersPage
        overview={overview({
          round: CLOSED,
          released: true,
          counts: { waiting: 0, answered: 3, expired: 0, closed: 0 },
          links: [...links, link(4, { state: 'closed' })],
        })}
        now={NOW}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Round closed: 3 people answered' })).toBeInTheDocument();
    expect(screen.getByText('Closed on 11 December 2026.')).toBeInTheDocument();
    expect(screen.getByText(CLOSED_RELEASED)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close the round' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Revoke/ })).not.toBeInTheDocument();
    expect(screen.getByText('The links of the round you closed, in the order you made them.')).toBeInTheDocument();
    // The next links start a new round, with ten of their own.
    expect(screen.getByText(NEW_ROUND)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /How many links/ })).toHaveTextContent('10');
  });

  it('says a round closed with fewer than three shows nothing (#637)', () => {
    render(
      <RatersPage
        overview={overview({
          round: CLOSED,
          counts: { waiting: 0, answered: 1, expired: 0, closed: 1 },
          links: [link(1, { state: 'answered' }), link(2, { state: 'closed' })],
        })}
        now={NOW}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Round closed: 1 person answered' })).toBeInTheDocument();
    expect(screen.getByText(CLOSED_TOO_FEW)).toBeInTheDocument();
  });

  it('asks before closing the round, says what it will show, and keeps it open when cancelled (#637)', async () => {
    render(<RatersPage overview={overview()} now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Close the round' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close this round?' });
    expect(dialog).toHaveTextContent('Every link still waiting stops working at once');
    expect(dialog).toHaveTextContent('Only 1 person answered: with fewer than three, nothing of what they said');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep it open' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(close).not.toHaveBeenCalled();
  });

  it('closes the round once confirmed, or says why not (#637)', async () => {
    const links = [1, 2, 3, 4].map((n) => link(n, { state: n < 4 ? 'answered' : 'waiting' }));
    render(
      <RatersPage
        overview={overview({ counts: { waiting: 1, answered: 3, expired: 0, closed: 0 }, links })}
        now={NOW}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close the round' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close this round?' });
    expect(dialog).toHaveTextContent('Their view, pooled from 3 people, then goes into your perception report, once.');
    close.mockResolvedValueOnce({ error: 'There is no open round to close. Reload the page.' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close the round' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('There is no open round to close.');
    close.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Close the round' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The round wasn’t closed'));
    close.mockResolvedValueOnce({ closed: { closedAt: '2026-12-10T09:00:00Z', answered: 3, released: true } });
    await userEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Close the round' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(close).toHaveBeenCalledTimes(3);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('before any link, says what to do first instead of counting nothing, and offers three to start', () => {
    render(
      <RatersPage
        overview={overview({ counts: { waiting: 0, answered: 0, expired: 0, closed: 0 }, links: [] })}
        now={NOW}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: NO_LINKS_TITLE })).toBeInTheDocument();
    expect(screen.getByText(NO_LINKS_YET)).toBeInTheDocument();
    // No four empty states, no bar at zero, and no empty list of links.
    expect(screen.queryByRole('list', { name: 'Your links by state' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Waiting: 0/)).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /answers so far/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your links' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /How many links/ })).toHaveValue('3');
    expect(screen.getByRole('button', { name: 'Make 3 links' })).toBeInTheDocument();
    expect(screen.getAllByRole('textbox', { name: /Who is link \d for/ })).toHaveLength(3);
  });

  it('says when inviting isn’t open yet, or no more links can be made', () => {
    const { unmount } = render(<RatersPage overview={overview({ formReady: false })} now={NOW} />);
    expect(screen.getByText(NOT_READY)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Make/ })).not.toBeInTheDocument();
    unmount();
    render(
      <RatersPage overview={overview({ counts: { waiting: 6, answered: 4, expired: 0, closed: 0 } })} now={NOW} />,
    );
    expect(screen.getByText(NO_LINKS_LEFT)).toBeInTheDocument();
  });

  it('checks the name before asking the server', async () => {
    render(<RatersPage overview={overview({ links: [] })} now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Make 3 links' }));
    expect(await screen.findByText('Say the name your raters know you by.')).toBeInTheDocument();
    expect(make).not.toHaveBeenCalled();
  });

  it('makes links and shows each once, with its address to copy and the warning to copy it now', async () => {
    make.mockResolvedValue({
      made: [{ id: 'new-1', token: TOKEN, label: 'Ben', expiresAt: '2026-12-24T09:00:00Z' }],
    });
    render(<RatersPage overview={overview()} now={NOW} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /How many links/ }), '1');
    expect(screen.getByRole('textbox', { name: /Your name, as they know you/ })).toHaveValue('Ada');
    await userEvent.type(screen.getByRole('textbox', { name: /Who is link 1 for/ }), 'Ben');
    await userEvent.click(screen.getByRole('button', { name: 'Make 1 link' }));

    const made = await screen.findByRole('region', { name: 'Your new links' });
    expect(within(made).getByText(COPY_NOW)).toBeInTheDocument();
    expect(within(made).getByRole('textbox', { name: 'Ben: its address' })).toHaveValue(
      `${window.location.origin}/rate/${TOKEN}`,
    );
    expect(within(made).getByRole('button', { name: 'Copy link for Ben' })).toBeInTheDocument();
    expect(within(made).getByRole('button', { name: 'Copy an invitation for Ben' })).toBeInTheDocument();
    expect(within(made).getByText('Works until 24 December 2026.')).toBeInTheDocument();
    const sent = make.mock.calls[0]?.[0];
    expect(sent?.get('count')).toBe('1');
    expect(sent?.get('shownName')).toBe('Ada');
    expect(sent?.get('label-0')).toBe('Ben');
    expect(router.refresh).toHaveBeenCalled();
  });

  it('empties the labels once links are made, keeping the name and the count, so a second click makes new ones', async () => {
    const made = (label: string) => ({ id: `new-${label}`, token: TOKEN, label, expiresAt: '2026-12-24T09:00:00Z' });
    make.mockResolvedValueOnce({ made: [made('Ana'), made('Ben')] });
    const user = userEvent.setup();
    render(<RatersPage overview={overview()} now={NOW} />);
    await user.selectOptions(screen.getByRole('combobox', { name: /How many links/ }), '2');
    await user.type(screen.getByRole('textbox', { name: /Who is link 1 for/ }), 'Ana');
    await user.type(screen.getByRole('textbox', { name: /Who is link 2 for/ }), 'Ben');
    await user.click(screen.getByRole('button', { name: 'Make 2 links' }));
    await screen.findByRole('region', { name: 'Your new links' });
    expect(screen.getByRole('textbox', { name: /Who is link 1 for/ })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /Who is link 2 for/ })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /Your name, as they know you/ })).toHaveValue('Ada');
    expect(screen.getByRole('combobox', { name: /How many links/ })).toHaveValue('2');

    make.mockResolvedValueOnce({ made: [made('Cy'), made('Dee')] });
    await user.type(screen.getByRole('textbox', { name: /Who is link 1 for/ }), 'Cy');
    await user.click(screen.getByRole('button', { name: 'Make 2 links' }));
    await screen.findByRole('textbox', { name: 'Cy: its address' });
    const second = make.mock.calls[1]?.[0];
    expect(second?.get('label-0')).toBe('Cy');
    expect(second?.get('label-1')).toBe('');
  });

  it('never offers more links than are left, when fewer are left than were chosen', async () => {
    const { rerender } = render(<RatersPage overview={overview()} now={NOW} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /How many links/ }), '5');
    expect(screen.getByRole('button', { name: 'Make 5 links' })).toBeInTheDocument();
    // Links were made elsewhere meanwhile: two are left.
    rerender(
      <RatersPage overview={overview({ counts: { waiting: 7, answered: 1, expired: 0, closed: 0 } })} now={NOW} />,
    );
    expect(screen.getByRole('combobox', { name: /How many links/ })).toHaveValue('2');
    expect(screen.getByRole('button', { name: 'Make 2 links' })).toBeInTheDocument();
    expect(screen.getAllByRole('textbox', { name: /Who is link \d for/ })).toHaveLength(2);
  });

  it('lists the links in the order the database gives, oldest first, and says so', () => {
    const links = [link(3, { label: 'Ana' }), link(1, { label: 'Ben' }), link(2, { label: 'Cy' })];
    render(<RatersPage overview={overview({ links })} now={NOW} />);
    const list = screen.getByRole('list', { name: 'Your links' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent.match(/^(Ana|Ben|Cy)/)?.[0]),
    ).toEqual(['Ana', 'Ben', 'Cy']);
    expect(screen.getByText('In the order you made them, oldest first.')).toBeInTheDocument();
  });

  it('copies a link, and says so', async () => {
    make.mockResolvedValue({ made: [{ id: 'new-1', token: TOKEN, label: null, expiresAt: '2026-12-24T09:00:00Z' }] });
    const user = userEvent.setup();
    render(<RatersPage overview={overview()} now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Make 3 links' }));
    await user.click(await screen.findByRole('button', { name: 'Copy link for Link 1' }));
    expect(await screen.findByText('Link copied.')).toBeInTheDocument();
    await expect(navigator.clipboard.readText()).resolves.toBe(`${window.location.origin}/rate/${TOKEN}`);
    await user.click(screen.getByRole('button', { name: 'Copy an invitation for Link 1' }));
    expect(await screen.findByText('Invitation copied, with the link.')).toBeInTheDocument();
  });

  it('says the server’s refusal, its wrong fields, or a connection that failed', async () => {
    render(<RatersPage overview={overview()} now={NOW} />);
    make.mockResolvedValueOnce({ error: 'You made many links today. Try again tomorrow.' });
    await userEvent.click(await screen.findByRole('button', { name: /Make \d links?/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You made many links today.');
    make.mockResolvedValueOnce({ fields: { shownName: 'At most 60 characters.' } });
    await userEvent.click(await screen.findByRole('button', { name: /Make \d links?/ }));
    expect(await screen.findByText('At most 60 characters.')).toBeInTheDocument();
    make.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(await screen.findByRole('button', { name: /Make \d links?/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('the connection failed');
  });

  it('asks before revoking, and keeps the link when cancelled', async () => {
    render(<RatersPage overview={overview()} now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Revoke Synthetic friend 1' }));
    const dialog = await screen.findByRole('dialog', { name: 'Revoke this link?' });
    expect(dialog).toHaveTextContent('The link for Synthetic friend 1 will stop working at once');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(revoke).not.toHaveBeenCalled();
  });

  it('revokes once confirmed, or says why not', async () => {
    render(<RatersPage overview={overview()} now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Revoke Synthetic friend 1' }));
    revoke.mockResolvedValueOnce({ error: 'This link was answered. Only the person who answered can withdraw it.' });
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Revoke the link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only the person who answered');
    revoke.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Revoke the link' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('the connection failed'));
    revoke.mockResolvedValueOnce({ revoked: true });
    await userEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Revoke the link' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(revoke).toHaveBeenLastCalledWith(link(1).id);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('offers a reminder only for a link waiting a week or close to expiring', async () => {
    const old = link(3, { label: null, createdAt: '2026-12-02T09:00:00Z', expiresAt: '2026-12-16T09:00:00Z' });
    const expired = link(4, { state: 'expired', expiresAt: '2026-12-08T09:00:00Z' });
    render(<RatersPage overview={overview({ links: [link(1), old, expired] })} now={NOW} />);
    const reminders = screen.getAllByRole('button', { name: /Copy a reminder/ });
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toHaveAccessibleName('Copy a reminder for Link made on 2 December 2026');
    expect(screen.getByText('Expired on 8 December 2026.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revoke Synthetic friend 4' })).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(reminders[0]!);
    expect(await screen.findByText('Reminder copied. Send it the way you sent the link.')).toBeInTheDocument();
  });
});
