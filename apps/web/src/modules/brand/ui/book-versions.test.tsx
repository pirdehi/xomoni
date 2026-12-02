// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from '@test/fakes/navigation';
import { MADE_BOOK, VERSIONS, VERSION_LIST, version } from '@test/fakes/brand-book';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { restoreBookVersion } from '../server/actions';
import { BOOK_NOT_A_DIAGNOSIS, RESTORE_EXPLAINED } from './book-content';
import { BookVersionView, BookVersions } from './book-versions';

vi.mock('../server/actions', () => ({ restoreBookVersion: vi.fn() }));
const restore = vi.mocked(restoreBookVersion);

/** A dialog's opening has its motion, slower on a busy machine. */
const OPENS = { timeout: 5_000 };
beforeEach(() => {
  restore.mockReset();
  router.push.mockReset();
  router.refresh.mockReset();
  restore.mockResolvedValue({ versionId: VERSIONS.edited });
});

describe('the versions page (#543)', () => {
  it('lists every version newest first, with its date and source, the one shown marked', () => {
    render(<BookVersions book={{ ...MADE_BOOK, currentVersionId: VERSIONS.edited }} versions={VERSION_LIST} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Versions of your brand book' })).toBeInTheDocument();
    const items = within(screen.getByRole('region', { name: 'Versions' })).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('2 December 2026Edited by youShown now');
    expect(items[1]).toHaveTextContent('Made by the brand AI');
    expect(within(items[1] as HTMLElement).queryByText('Shown now')).not.toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByRole('link')).toHaveAttribute(
      'href',
      `/brand/book/versions/${VERSIONS.generated}`,
    );
    expect(screen.getByRole('link', { name: 'Back to your brand book' })).toHaveAttribute('href', '/brand/book');
  });

  it('says when there are none', () => {
    render(<BookVersions book={MADE_BOOK} versions={[]} />);
    expect(screen.getByText('There are no versions yet.')).toBeInTheDocument();
  });
});

describe('one version (#543)', () => {
  const older = version(VERSIONS.generated);

  it('shows it read-only with its date, source and the note, and no restore for the one shown now', () => {
    render(<BookVersionView book={MADE_BOOK} version={older} current />);
    expect(screen.getByText('Version of 2 December 2026 · Made by the brand AI')).toBeInTheDocument();
    expect(screen.getByText(BOOK_NOT_A_DIAGNOSIS)).toBeInTheDocument();
    expect(screen.getByText('This is the version shown now')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restore this version' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Contents' })).toBeInTheDocument();
  });

  it('asks before restoring, and Cancel changes nothing', async () => {
    render(<BookVersionView book={MADE_BOOK} version={older} current={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Restore this version' }));
    const dialog = await screen.findByRole('dialog', { name: 'Restore this version?' }, OPENS);
    expect(dialog).toHaveTextContent(RESTORE_EXPLAINED);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(restore).not.toHaveBeenCalled();
  });

  it('restores it as a new version and opens the book', async () => {
    render(<BookVersionView book={MADE_BOOK} version={older} current={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Restore this version' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', {}, OPENS)).getByRole('button', { name: 'Restore' }),
    );
    expect(restore).toHaveBeenCalledWith(VERSIONS.generated);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/brand/book'), OPENS);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('says why a restore didn’t happen, and when the request didn’t get through', async () => {
    restore.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.no_book, problem: 'no_book' });
    render(<BookVersionView book={MADE_BOOK} version={older} current={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Restore this version' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', {}, OPENS)).getByRole('button', { name: 'Restore' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.no_book);
    expect(router.push).not.toHaveBeenCalled();
    restore.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Restore this version' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }, OPENS));
    expect(await screen.findByText(BRAND_PROBLEM_MESSAGES.failed)).toBeInTheDocument();
  });
});
