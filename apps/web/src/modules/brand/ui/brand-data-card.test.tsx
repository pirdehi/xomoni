// @vitest-environment happy-dom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DownloadOutcome } from '../client/download';
import { DELETE_MESSAGES, EXPORT_MESSAGES } from '../domain/my-data';
import { type BrandDataActionState, deleteMyBrandData } from '../server/actions';
import { BrandDataCard } from './brand-data-card';

vi.mock('../server/actions', () => ({ deleteMyBrandData: vi.fn() }));

const deleteAction = vi.mocked(deleteMyBrandData);
const FILE = new Blob(['{"format":"xomoni-brand-export","version":1}'], { type: 'application/json' });
const NAME = 'xomoni-brand-data-2026-12-01.json';

// Found, not got: right after a modal dialog closes, Fluent keeps the rest of the page aria-hidden for a moment.
const card = () => screen.findByRole('region', { name: 'Your brand data' });
const downloadButton = () => screen.findByRole('button', { name: 'Download my brand data' });
const deleteButton = () => screen.findByRole('button', { name: 'Delete my brand data' });
const dialog = () => screen.findByRole('dialog', { name: 'Delete your brand data?' });
const confirmButton = async () => within(await dialog()).getByRole('button', { name: 'Delete brand data' });

/** The card with a scripted download, which answers `outcome`, and a `save` that records what it was given. */
function renderCard(outcome: DownloadOutcome = { ok: true, file: FILE, fileName: NAME }, hasData = true) {
  const download = vi.fn(async () => outcome);
  const save = vi.fn();
  render(<BrandDataCard hasData={hasData} download={download} save={save} />);
  return { download, save };
}

/** Opens the confirmation and types `word` into it. */
async function openAndType(word: string) {
  await userEvent.click(await deleteButton());
  if (word) await userEvent.type(within(await dialog()).getByLabelText('Type delete to confirm'), word);
}

describe('BrandDataCard (#547)', () => {
  beforeEach(() => {
    deleteAction.mockReset();
  });

  it('isn’t there for someone with no brand data', () => {
    renderCard(undefined, false);
    expect(screen.queryByRole('region', { name: 'Your brand data' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download my brand data' })).not.toBeInTheDocument();
  });

  it('shows someone with brand data what it is, where it is kept, and both controls', async () => {
    renderCard();
    const region = await card();
    expect(region).toHaveTextContent(
      'What you gave the brand book, and what Xomoni made from it, kept on Xomoni’s server.',
    );
    expect(within(region).getByRole('link', { name: 'How your brand data is kept' })).toHaveAttribute(
      'href',
      '/privacy#brand-book',
    );
    expect(await downloadButton()).toBeEnabled();
    expect(await deleteButton()).toHaveAttribute('data-variant', 'danger');
  });

  describe('Download my brand data', () => {
    it('saves the file under the route’s name and says the download started', async () => {
      const { download, save } = renderCard();
      await userEvent.click(await downloadButton());
      expect(download).toHaveBeenCalledOnce();
      expect(save).toHaveBeenCalledWith(FILE, NAME);
      expect(await screen.findByRole('status')).toHaveTextContent(`Your download has started: ${NAME}`);
      expect(deleteAction).not.toHaveBeenCalled();
    });

    it('can’t be pressed twice while the file is being prepared', async () => {
      let finish: (outcome: DownloadOutcome) => void = () => undefined;
      const download = vi.fn(() => new Promise<DownloadOutcome>((resolve) => (finish = resolve)));
      const save = vi.fn();
      render(<BrandDataCard hasData download={download} save={save} />);
      await userEvent.click(await downloadButton());
      expect(await screen.findByRole('button', { name: 'Preparing your download…' })).toBeDisabled();
      expect(await deleteButton()).toBeEnabled();
      await act(async () => finish({ ok: true, file: FILE, fileName: NAME }));
      expect(await downloadButton()).toBeEnabled();
      expect(download).toHaveBeenCalledOnce();
    });

    it.each([['signed_out'], ['too_many'], ['unavailable'], ['network']] as const)(
      'says why there is no file when %s, saving nothing',
      async (problem) => {
        const { save } = renderCard({ ok: false, problem });
        await userEvent.click(await downloadButton());
        expect(await screen.findByRole('alert')).toHaveTextContent(EXPORT_MESSAGES[problem]);
        expect(save).not.toHaveBeenCalled();
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        expect(await downloadButton()).toBeEnabled();
      },
    );

    it('clears an earlier failure once a download works', async () => {
      const download = vi
        .fn<() => Promise<DownloadOutcome>>()
        .mockResolvedValueOnce({ ok: false, problem: 'unavailable' })
        .mockResolvedValueOnce({ ok: true, file: FILE, fileName: NAME });
      render(<BrandDataCard hasData download={download} save={vi.fn()} />);
      await userEvent.click(await downloadButton());
      await screen.findByRole('alert');
      await userEvent.click(await downloadButton());
      expect(await screen.findByRole('status')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('Delete my brand data', () => {
    it('asks the person to type delete, says what goes and what stays, and focuses the field', async () => {
      renderCard();
      await userEvent.click(await deleteButton());
      const box = await dialog();
      expect(box).toHaveTextContent('your brand book with every version');
      expect(box).toHaveTextContent('Your Xomoni account stays.');
      expect(box).toHaveTextContent('Download a copy first if you want to keep one.');
      const field = within(box).getByLabelText('Type delete to confirm');
      await waitFor(() => expect(field).toHaveFocus());
      expect(field).toHaveAttribute('autocomplete', 'off');
      expect(await confirmButton()).toBeDisabled();
    });

    it.each([
      ['types it in capitals', 'DELETE'],
      ['types it capitalized', 'Delete'],
      ['adds spaces', ' delete '],
      ['types only part of it', 'delet'],
      ['types another word', 'yes'],
      ['leaves it empty', ''],
    ])('stays locked when the person %s', async (_case, word) => {
      renderCard();
      await openAndType(word);
      await userEvent.keyboard('{Enter}');
      expect(await confirmButton()).toBeDisabled();
      expect(deleteAction).not.toHaveBeenCalled();
    });

    it('closes without deleting when the person cancels, and starts empty next time', async () => {
      renderCard();
      await openAndType('delete');
      await userEvent.click(within(await dialog()).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(deleteAction).not.toHaveBeenCalled();
      await userEvent.click(await deleteButton());
      expect(within(await dialog()).getByLabelText('Type delete to confirm')).toHaveValue('');
      expect(await confirmButton()).toBeDisabled();
    });

    it('closes without deleting on Escape', async () => {
      renderCard();
      await openAndType('delete');
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(deleteAction).not.toHaveBeenCalled();
    });

    it('deletes once delete is typed, sending the word, then says so and offers nothing more', async () => {
      deleteAction.mockResolvedValue({ deleted: true });
      renderCard();
      await openAndType('delete');
      await userEvent.click(await confirmButton());

      expect(deleteAction).toHaveBeenCalledOnce();
      const sent = deleteAction.mock.calls[0]?.[0];
      expect(sent?.get('confirm')).toBe('delete');
      expect(await screen.findByRole('status')).toHaveTextContent('Your brand data is deleted from Xomoni’s server');
      expect(screen.getByRole('status')).toHaveTextContent('Your Xomoni account stays.');
      expect(screen.queryByRole('button', { name: 'Download my brand data' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Delete my brand data' })).not.toBeInTheDocument();
    });

    it('confirms with Enter once delete is typed', async () => {
      deleteAction.mockResolvedValue({ deleted: true });
      renderCard();
      await openAndType('delete');
      await userEvent.keyboard('{Enter}');
      expect(deleteAction).toHaveBeenCalledOnce();
    });

    it('blocks both buttons while deleting', async () => {
      let finish: (state: BrandDataActionState) => void = () => undefined;
      deleteAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      renderCard();
      await openAndType('delete');
      await userEvent.click(await confirmButton());
      expect(await screen.findByRole('button', { name: 'Deleting…' })).toBeDisabled();
      expect(await downloadButton()).toBeDisabled();
      await act(async () => finish({ error: DELETE_MESSAGES.unavailable }));
      expect(await deleteButton()).toBeEnabled();
    });

    it('says why nothing was deleted, and keeps the controls', async () => {
      deleteAction.mockResolvedValue({ error: DELETE_MESSAGES.unavailable });
      renderCard();
      await openAndType('delete');
      await userEvent.click(await confirmButton());
      expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was deleted.');
      expect(await deleteButton()).toBeEnabled();
      expect(await downloadButton()).toBeEnabled();
    });

    it('says the network failed when the action couldn’t be reached', async () => {
      deleteAction.mockRejectedValue(new TypeError('Failed to fetch'));
      renderCard();
      await openAndType('delete');
      await userEvent.click(await confirmButton());
      expect(await screen.findByRole('alert')).toHaveTextContent(DELETE_MESSAGES.network);
    });

    it('falls back to a plain message when the action answers neither', async () => {
      deleteAction.mockResolvedValue({});
      renderCard();
      await openAndType('delete');
      await userEvent.click(await confirmButton());
      expect(await screen.findByRole('alert')).toHaveTextContent(DELETE_MESSAGES.unavailable);
    });
  });
});
