// @vitest-environment happy-dom
// My Cloud's folders (#702): the folders' section at the top level (each folder's row, *New folder*, *Rename* and
// *Delete* in its menu, and what the section says while the folders are read, a newer Xomoni's, or couldn't be read),
// the dialogs, each checking the name as it is typed and giving the focus back, the way back from a folder, and *Move
// to* on a file. No Telegram here: the state is given, and each action is a spy.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FolderAsk, FolderWork, FoldersState } from '../client/my-cloud-machine';
import type { CloudFile } from '../domain/files';
import { EMPTY_FOLDER_INDEX, type Folder, type FolderIndex } from '../domain/folders';
import {
  FILES,
  FOLDERS,
  FOLDER_DIALOG,
  folderDoneText,
  folderFailureText,
  folderNotDoneText,
  folderProblemText,
  folderWorkingText,
  waitText,
} from './my-cloud-content';
import {
  type FolderBrowsing,
  FolderSection,
  FolderTrail,
  MoveNote,
  MoveTo,
  folderStatusText,
  folderWorkProblemText,
  moveTargets,
  sortedFolders,
} from './my-cloud-folders';

const INVOICES: Folder = { id: 'invoices0001', name: 'Invoices', files: [3, 5] };
const PHOTOS: Folder = { id: 'photos000001', name: 'Photos', files: [] };
const FOLDER_10: Folder = { id: 'folder000010', name: 'Folder 10', files: [8] };
const FOLDER_2: Folder = { id: 'folder000002', name: 'folder 2', files: [] };

const ready = (...folders: Folder[]): FoldersState => ({ kind: 'ready', index: { folders } });

/** A file in Saved Messages. */
function file(id: number, name = `file-${String(id)}.pdf`): CloudFile {
  return { id, name, size: 10, mime: 'application/pdf', kind: 'pdf', date: '2026-12-14T09:05:00Z' };
}

/** Folders as `more` says (Invoices and Photos by default), each action a spy that keeps its change. */
function browsingWith(more: Partial<FolderBrowsing> = {}) {
  return {
    folders: ready(INVOICES, PHOTOS),
    inFolder: null,
    work: null,
    busy: false,
    onRetry: vi.fn<() => void>(),
    onOpen: vi.fn<(id: string) => void>(),
    onBack: vi.fn<() => void>(),
    onMore: vi.fn<() => void>(),
    onCreate: vi.fn<(name: string) => Promise<boolean>>(() => Promise.resolve(true)),
    onRename: vi.fn<(folder: Folder, name: string) => Promise<boolean>>(() => Promise.resolve(true)),
    onDelete: vi.fn<(folder: Folder) => Promise<boolean>>(() => Promise.resolve(true)),
    onMove: vi.fn<(file: CloudFile, to: Folder | null) => Promise<boolean>>(() => Promise.resolve(true)),
    onRetryWork: vi.fn<() => Promise<boolean>>(() => Promise.resolve(true)),
    onClearWork: vi.fn<() => void>(),
    ...more,
  } satisfies FolderBrowsing;
}

/** The folders' section, as the list draws it at the top level. */
function Section({ browsing, keepRow = () => undefined }: { browsing: FolderBrowsing; keepRow?: () => void }) {
  const newFolder = useRef<HTMLButtonElement>(null);
  return <FolderSection browsing={browsing} keepRow={keepRow} newFolderRef={newFolder} />;
}

/** Draws the section with `browsing`; `rerender` draws it again with a change, as the state moves. */
function drawSection(more: Partial<FolderBrowsing> = {}) {
  const browsing = browsingWith(more);
  const view = render(<Section browsing={browsing} />);
  const redraw = (next: Partial<FolderBrowsing>) => {
    Object.assign(browsing, next);
    view.rerender(<Section browsing={{ ...browsing }} />);
  };
  return { ...view, browsing, redraw };
}

const newFolder = () => screen.getByRole('button', { name: FOLDERS.new });
const rowOf = (folder: Folder) => screen.getByRole('button', { name: FOLDERS.row(folder.name, folder.files.length) });
const menuOf = (folder: Folder) => screen.getByRole('button', { name: FOLDERS.actions(folder.name) });
const nameField = () => screen.getByRole('textbox', { name: FOLDER_DIALOG.name });

/** Waits a frame: the focus goes back to a button once its dialog has gone. */
const nextFrame = () => act(() => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve())));

afterEach(() => {
  vi.useRealTimers();
});

describe('the folders’ section (#702)', () => {
  it('lists each folder by name, in the person’s order, with its icon and how many files it holds', () => {
    drawSection({ folders: ready(FOLDER_10, INVOICES, FOLDER_2, PHOTOS) });
    const list = screen.getByRole('list', { name: FOLDERS.heading });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((row) => within(row).getAllByRole('button')[0]?.getAttribute('aria-label'))).toEqual([
      FOLDERS.row('folder 2', 0),
      FOLDERS.row('Folder 10', 1),
      FOLDERS.row('Invoices', 2),
      FOLDERS.row('Photos', 0),
    ]);
    expect(within(rowOf(INVOICES)).getByText('2 files')).toBeInTheDocument();
    expect(within(rowOf(FOLDER_10)).getByText('1 file')).toBeInTheDocument();
    expect(rowOf(INVOICES).querySelector('svg')).not.toBeNull();
  });

  it('shows the words of each row’s name, so a person who says what they see can choose it (WCAG 2.5.3)', () => {
    drawSection({ folders: ready(INVOICES, PHOTOS) });
    for (const folder of [INVOICES, PHOTOS]) {
      const row = rowOf(folder);
      // The name and the count, a space between them: the accessible name less its comma.
      expect(row.textContent).toBe(`${folder.name} ${FOLDERS.count(folder.files.length)}`);
      expect(row.getAttribute('aria-label')?.replace(',', '')).toBe(row.textContent);
    }
  });

  it('opens a folder on a click, and on Enter', async () => {
    const { browsing } = drawSection();
    await userEvent.click(rowOf(INVOICES));
    expect(browsing.onOpen).toHaveBeenLastCalledWith(INVOICES.id);
    rowOf(PHOTOS).focus();
    await userEvent.keyboard('{Enter}');
    expect(browsing.onOpen).toHaveBeenLastCalledWith(PHOTOS.id);
  });

  it('shows a name made like markup as plain text, in its own direction', () => {
    const markup: Folder = { id: 'markup000001', name: '<img src=x onerror=alert(1)>', files: [] };
    const { container } = drawSection({ folders: ready(markup) });
    expect(within(rowOf(markup)).getByText(markup.name)).toHaveAttribute('dir', 'auto');
    expect(container.querySelector('img')).toBeNull();
  });

  it('with no folder, offers New folder and says what folders are for', () => {
    drawSection({ folders: ready() });
    expect(screen.getByText(FOLDERS.none)).toBeInTheDocument();
    expect(newFolder()).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('says it is reading them, and New folder waits', () => {
    drawSection({ folders: { kind: 'loading' } });
    expect(screen.getByText(FOLDERS.loading)).toBeInTheDocument();
    expect(newFolder()).toHaveAttribute('aria-disabled', 'true');
  });

  it('says a newer Xomoni changed them and to reload, and New folder does nothing', async () => {
    drawSection({ folders: { kind: 'newer' } });
    expect(screen.getByRole('status')).toHaveTextContent(FOLDERS.newer);
    expect(newFolder()).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(newFolder());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says why they couldn’t be read, and offers Try again at once, or after Telegram’s wait', async () => {
    const { browsing, redraw, unmount } = drawSection({ folders: { kind: 'failed', problem: { kind: 'network' } } });
    expect(screen.getByRole('alert')).toHaveTextContent(FOLDERS.loadNetwork);
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.retry }));
    expect(browsing.onRetry).toHaveBeenCalledTimes(1);
    redraw({ folders: { kind: 'failed', problem: { kind: 'refused' } } });
    expect(screen.getByRole('alert')).toHaveTextContent(FOLDERS.loadRefused);
    unmount();
    vi.useFakeTimers();
    drawSection({ folders: { kind: 'failed', problem: { kind: 'flood', waitSeconds: 90 } } });
    expect(screen.getByRole('alert')).toHaveTextContent(FOLDERS.loadFlood(90));
    expect(FOLDERS.loadFlood(90)).toContain(waitText(90));
    const retry = screen.getByRole('button', { name: FOLDERS.retry });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(retry).not.toHaveAttribute('aria-disabled');
    expect(screen.getByText(FILES.floodOver)).toBeInTheDocument();
  });

  it('keeps New folder and each folder’s menu from working while a change is kept, or the page disconnects', () => {
    const saving: FolderWork = { ask: { kind: 'delete', id: PHOTOS.id, name: 'Photos' }, status: { kind: 'saving' } };
    const { redraw } = drawSection({ work: saving });
    expect(newFolder()).toHaveAttribute('aria-disabled', 'true');
    expect(menuOf(INVOICES)).toHaveAttribute('aria-disabled', 'true');
    redraw({ work: null, busy: true });
    expect(newFolder()).toHaveAttribute('aria-disabled', 'true');
    expect(menuOf(INVOICES)).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('New folder (#702)', () => {
  it('makes a folder with the name typed, then closes and gives the focus back to New folder', async () => {
    const { browsing } = drawSection();
    await userEvent.click(newFolder());
    const dialog = screen.getByRole('dialog', { name: FOLDER_DIALOG.createTitle });
    await waitFor(() => expect(nameField()).toHaveFocus());
    await userEvent.type(nameField(), 'Bills{Enter}');
    expect(browsing.onCreate).toHaveBeenCalledExactlyOnceWith('Bills');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await nextFrame();
    expect(newFolder()).toHaveFocus();
    expect(browsing.onClearWork).not.toHaveBeenCalled();
  });

  it('checks the name as it is typed: a taken or too long name is said at once, and nothing is made', async () => {
    const { browsing } = drawSection();
    await userEvent.click(newFolder());
    await userEvent.type(nameField(), 'invoices');
    expect(screen.getByRole('alert')).toHaveTextContent(folderProblemText('taken'));
    await userEvent.click(screen.getByRole('button', { name: FOLDER_DIALOG.create }));
    await userEvent.clear(nameField());
    await userEvent.click(nameField());
    await userEvent.paste('x'.repeat(101));
    expect(screen.getByRole('alert')).toHaveTextContent(folderProblemText('too-long'));
    expect(folderProblemText('too-long')).toContain('up to 100 characters');
    await userEvent.keyboard('{Enter}');
    expect(browsing.onCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('says a folder needs a name only once the person tries, for no name or only spaces and hidden characters', async () => {
    const { browsing } = drawSection();
    await userEvent.click(newFolder());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: FOLDER_DIALOG.create }));
    expect(screen.getByRole('alert')).toHaveTextContent(folderProblemText('empty'));
    await userEvent.type(nameField(), '   \u200B\u2060 ');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(folderProblemText('empty'));
    expect(browsing.onCreate).not.toHaveBeenCalled();
  });

  it('Cancel and Escape close it, make nothing, and give the focus back to New folder', async () => {
    const { browsing } = drawSection();
    await userEvent.click(newFolder());
    await userEvent.type(nameField(), 'Bills');
    await userEvent.click(screen.getByRole('button', { name: FOLDER_DIALOG.cancel }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await nextFrame();
    expect(newFolder()).toHaveFocus();
    await userEvent.click(newFolder());
    await userEvent.type(nameField(), 'Bills');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await nextFrame();
    expect(newFolder()).toHaveFocus();
    expect(browsing.onCreate).not.toHaveBeenCalled();
    expect(browsing.onClearWork).toHaveBeenCalledTimes(2);
  });

  it('while the folder is made, says so and can’t be closed; a refusal is said in the field', async () => {
    let finish: (kept: boolean) => void = () => undefined;
    const onCreate = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const { redraw } = drawSection({ onCreate });
    await userEvent.click(newFolder());
    await userEvent.type(nameField(), 'Bills{Enter}');
    const ask: FolderAsk = { kind: 'create', id: 'bills0000001', name: 'Bills' };
    redraw({ work: { ask, status: { kind: 'saving' } } });
    expect(screen.getByRole('button', { name: FOLDER_DIALOG.creating })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: FOLDER_DIALOG.cancel })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // Another device made a folder of that name meanwhile.
    redraw({ work: { ask, status: { kind: 'refused', problem: 'taken' } } });
    await act(async () => finish(false));
    expect(screen.getByRole('alert')).toHaveTextContent(folderProblemText('taken'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // A new name clears what was refused.
    await userEvent.type(nameField(), ' 2');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says why it failed, and Try again makes the same folder, at once or after Telegram’s wait', async () => {
    const onCreate = vi.fn(() => Promise.resolve(false));
    const { browsing, redraw } = drawSection({ onCreate });
    await userEvent.click(newFolder());
    await userEvent.type(nameField(), 'Bills{Enter}');
    const ask: FolderAsk = { kind: 'create', id: 'bills0000001', name: 'Bills' };
    redraw({ work: { ask, status: { kind: 'failed', problem: { kind: 'network' } } } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      `${folderNotDoneText(ask)} ${folderFailureText({ kind: 'network' })}`,
    );
    await userEvent.click(screen.getByRole('button', { name: FOLDER_DIALOG.retry }));
    expect(browsing.onRetryWork).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('offers Try again only once Telegram’s wait is over', async () => {
    const onCreate = vi.fn(() => Promise.resolve(false));
    const { redraw } = drawSection({ onCreate });
    await userEvent.click(newFolder());
    await userEvent.type(nameField(), 'Bills{Enter}');
    vi.useFakeTimers();
    const ask: FolderAsk = { kind: 'create', id: 'bills0000001', name: 'Bills' };
    redraw({ work: { ask, status: { kind: 'failed', problem: { kind: 'flood', waitSeconds: 30 } } } });
    expect(screen.getByRole('alert')).toHaveTextContent(waitText(30));
    const retry = screen.getByRole('button', { name: FOLDER_DIALOG.retry });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(retry).not.toHaveAttribute('aria-disabled');
  });

  it('takes no change it didn’t ask for: what an earlier change came to isn’t said in it', async () => {
    const done: FolderWork = { ask: { kind: 'create', id: 'old000000001', name: 'Old' }, status: { kind: 'done' } };
    drawSection({ work: { ...done, status: { kind: 'refused', problem: 'taken' } } });
    await userEvent.click(newFolder());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: FOLDER_DIALOG.create })).not.toHaveAttribute('aria-disabled');
  });
});

describe('Rename and Delete (#702)', () => {
  it('renames from the folder’s menu, the name typed over the old, and gives the focus back to the menu', async () => {
    const { browsing } = drawSection();
    await userEvent.click(menuOf(INVOICES));
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.rename }));
    const dialog = await screen.findByRole('dialog', { name: FOLDER_DIALOG.renameTitle('Invoices') });
    expect(nameField()).toHaveValue('Invoices');
    // Its own name, in another case, isn't taken; another folder's is.
    await userEvent.clear(nameField());
    await userEvent.type(nameField(), 'photos');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(folderProblemText('taken'));
    await userEvent.clear(nameField());
    await userEvent.type(nameField(), 'Bills');
    await userEvent.click(within(dialog).getByRole('button', { name: FOLDER_DIALOG.rename }));
    expect(browsing.onRename).toHaveBeenCalledExactlyOnceWith(INVOICES, 'Bills');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await nextFrame();
    expect(menuOf(INVOICES)).toHaveFocus();
  });

  it('a name of 101 characters is refused, and the folder keeps its name', async () => {
    const { browsing } = drawSection();
    await userEvent.click(menuOf(INVOICES));
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.rename }));
    await userEvent.clear(nameField());
    await userEvent.paste('y'.repeat(101));
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(folderProblemText('too-long'));
    expect(browsing.onRename).not.toHaveBeenCalled();
  });

  it('asks before deleting, saying the files stay in Saved Messages; Cancel keeps the folder', async () => {
    const { browsing } = drawSection();
    await userEvent.click(menuOf(INVOICES));
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.delete }));
    const dialog = await screen.findByRole('dialog', { name: FOLDER_DIALOG.deleteTitle('Invoices') });
    expect(dialog).toHaveTextContent(FOLDER_DIALOG.deleteText(2));
    expect(FOLDER_DIALOG.deleteText(2)).toContain('stay in your Saved Messages');
    expect(FOLDER_DIALOG.deleteText(1)).toContain('1 file stays');
    expect(FOLDER_DIALOG.deleteText(0)).toContain('empty');
    await userEvent.click(within(dialog).getByRole('button', { name: FOLDER_DIALOG.cancel }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await nextFrame();
    expect(menuOf(INVOICES)).toHaveFocus();
    expect(browsing.onDelete).not.toHaveBeenCalled();
    expect(browsing.onClearWork).toHaveBeenCalledTimes(1);
  });

  it('deletes the folder, then gives the focus to New folder, its row gone', async () => {
    const { browsing, redraw } = drawSection();
    await userEvent.click(menuOf(INVOICES));
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.delete }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: FOLDER_DIALOG.delete }));
    expect(browsing.onDelete).toHaveBeenCalledExactlyOnceWith(INVOICES);
    redraw({ folders: ready(PHOTOS) });
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await nextFrame();
    expect(newFolder()).toHaveFocus();
  });

  it('says why a delete failed, with Try again, and says Deleting while it is kept', async () => {
    const onDelete = vi.fn(() => Promise.resolve(false));
    const { browsing, redraw } = drawSection({ onDelete });
    await userEvent.click(menuOf(INVOICES));
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.delete }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: FOLDER_DIALOG.delete }));
    const ask: FolderAsk = { kind: 'delete', id: INVOICES.id, name: 'Invoices' };
    redraw({ work: { ask, status: { kind: 'saving' } } });
    expect(within(dialog).getByRole('button', { name: FOLDER_DIALOG.deleting })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    redraw({ work: { ask, status: { kind: 'failed', problem: { kind: 'refused' } } } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      folderWorkProblemText({ ask, status: { kind: 'failed', problem: { kind: 'refused' } } }) ?? '',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: FOLDER_DIALOG.retry }));
    expect(browsing.onRetryWork).toHaveBeenCalledTimes(1);
  });

  it('closes a dialog when the folders turn out to be a newer Xomoni’s', async () => {
    const { redraw } = drawSection();
    await userEvent.click(newFolder());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    redraw({ folders: { kind: 'newer' } });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('the way back from a folder (#702)', () => {
  it('names the folder as its heading, and All files goes back', async () => {
    const onBack = vi.fn();
    render(<FolderTrail folder={INVOICES} headingId="here" headingRef={{ current: null }} onBack={onBack} />);
    const trail = screen.getByRole('navigation', { name: FOLDERS.where });
    expect(within(trail).getByRole('heading', { level: 4, name: 'Invoices' })).toHaveAttribute('id', 'here');
    await userEvent.click(within(trail).getByRole('button', { name: FOLDERS.allFiles }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('Move to (#702)', () => {
  it('offers every other folder, sorted, and the top level for a file in a folder, by keyboard too', async () => {
    const browsing = browsingWith({ folders: ready(PHOTOS, INVOICES, FOLDER_2) });
    render(<MoveTo file={file(3)} browsing={browsing} />);
    const button = screen.getByRole('button', { name: FOLDERS.moveLabel('file-3.pdf') });
    expect(button).toHaveTextContent(FOLDERS.move);
    button.focus();
    await userEvent.keyboard('{Enter}');
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['folder 2', 'Photos', FOLDERS.topLevel]);
    await waitFor(() => expect(items[0]).toHaveFocus());
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(browsing.onMove).toHaveBeenCalledExactlyOnceWith(file(3), PHOTOS);
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.topLevel }));
    expect(browsing.onMove).toHaveBeenLastCalledWith(file(3), null);
  });

  it('offers no top level for a file at the top level, and nothing where there is nowhere to go', async () => {
    const { unmount } = render(<MoveTo file={file(1)} browsing={browsingWith()} />);
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.moveLabel('file-1.pdf') }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Invoices', 'Photos']);
    unmount();
    for (const folders of [ready(), { kind: 'loading' }, { kind: 'failed', problem: { kind: 'network' } }] as const) {
      const view = render(<MoveTo file={file(1)} browsing={browsingWith({ folders })} />);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      view.unmount();
    }
    // A file alone in the only folder can go back to the top level.
    render(<MoveTo file={file(8)} browsing={browsingWith({ folders: ready(FOLDER_10) })} />);
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.moveLabel('file-8.pdf') }));
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([FOLDERS.topLevel]);
  });

  it('is there but does nothing for a newer Xomoni’s folders, while a change is kept, or while disconnecting', async () => {
    const browsing = browsingWith({ folders: { kind: 'newer' } });
    const { rerender } = render(<MoveTo file={file(1)} browsing={browsing} />);
    const button = screen.getByRole('button', { name: FOLDERS.moveLabel('file-1.pdf') });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    const saving: FolderWork = {
      ask: { kind: 'create', id: 'bills0000001', name: 'Bills' },
      status: { kind: 'saving' },
    };
    rerender(<MoveTo file={file(1)} browsing={{ ...browsing, folders: ready(INVOICES), work: saving }} />);
    expect(screen.getByRole('button', { name: FOLDERS.moveLabel('file-1.pdf') })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    rerender(<MoveTo file={file(1)} browsing={{ ...browsing, folders: ready(INVOICES), busy: true }} />);
    expect(screen.getByRole('button', { name: FOLDERS.moveLabel('file-1.pdf') })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('says on the file’s row a move under way, why one didn’t happen, and Try again after a failure', async () => {
    const ask: FolderAsk = { kind: 'move', file: file(1), to: { id: INVOICES.id, name: 'Invoices' } };
    const browsing = browsingWith({ work: { ask, status: { kind: 'saving' } } });
    const { rerender } = render(<MoveNote file={file(1)} browsing={browsing} />);
    expect(screen.getByText(folderWorkingText(ask))).toBeInTheDocument();
    rerender(<MoveNote file={file(2)} browsing={browsing} />);
    expect(screen.queryByText(folderWorkingText(ask))).not.toBeInTheDocument();
    rerender(
      <MoveNote
        file={file(1)}
        browsing={{ ...browsing, work: { ask, status: { kind: 'refused', problem: 'gone' } } }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(`${folderNotDoneText(ask)} ${folderProblemText('gone')}`);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    const failed: FolderWork = { ask, status: { kind: 'failed', problem: { kind: 'network' } } };
    rerender(<MoveNote file={file(1)} browsing={{ ...browsing, work: failed }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('file-1.pdf wasn’t moved.');
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.retryLabel('file-1.pdf') }));
    expect(browsing.onRetryWork).toHaveBeenCalledTimes(1);
    rerender(<MoveNote file={file(1)} browsing={{ ...browsing, work: { ask, status: { kind: 'done' } } }} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('the folders’ words (#702)', () => {
  const index: FolderIndex = { folders: [PHOTOS, INVOICES, FOLDER_10, FOLDER_2] };

  it('sorts the folders by name, numbers as numbers, and offers a file every folder but its own', () => {
    expect(sortedFolders(index).map((folder) => folder.name)).toEqual(['folder 2', 'Folder 10', 'Invoices', 'Photos']);
    expect(sortedFolders(EMPTY_FOLDER_INDEX)).toEqual([]);
    expect(moveTargets(index, 5)).toEqual({ targets: [FOLDER_2, FOLDER_10, PHOTOS], current: INVOICES });
    expect(moveTargets(index, 99)).toEqual({ targets: sortedFolders(index), current: null });
  });

  it('says a change under way and a change kept in the live region, and nothing else there', () => {
    const asks: FolderAsk[] = [
      { kind: 'create', id: 'bills0000001', name: 'Bills' },
      { kind: 'rename', id: INVOICES.id, was: 'Invoices', name: 'Bills' },
      { kind: 'delete', id: INVOICES.id, name: 'Invoices' },
      { kind: 'move', file: file(1), to: { id: INVOICES.id, name: 'Invoices' } },
      { kind: 'move', file: file(1), to: null },
    ];
    const done = asks.map((ask) => folderStatusText({ ask, status: { kind: 'done' } }));
    expect(done).toEqual([
      'Folder Bills made.',
      'Folder Invoices renamed Bills.',
      'Folder Invoices deleted. Its files are back at the top level.',
      'file-1.pdf moved to Invoices.',
      'file-1.pdf moved to the top level.',
    ]);
    expect(asks.map((ask) => folderStatusText({ ask, status: { kind: 'saving' } }))).toEqual(
      asks.map(folderWorkingText),
    );
    expect(asks.map(folderDoneText)).toEqual(done);
    expect(folderStatusText(null)).toBe('');
    const ask = asks[0];
    if (!ask) throw new Error('no ask');
    expect(folderStatusText({ ask, status: { kind: 'refused', problem: 'taken' } })).toBe('');
    expect(folderWorkProblemText({ ask, status: { kind: 'done' } })).toBeNull();
    expect(asks.map(folderNotDoneText)).toEqual([
      'The folder Bills wasn’t made.',
      'Invoices wasn’t renamed.',
      'Invoices wasn’t deleted.',
      'file-1.pdf wasn’t moved.',
      'file-1.pdf wasn’t moved.',
    ]);
  });

  it('says each refusal and failure in plain words', () => {
    for (const problem of ['empty', 'too-long', 'taken', 'gone', 'too-many', 'full'] as const)
      expect(folderProblemText(problem)).toMatch(/\.$/);
    expect(folderProblemText('too-many')).toContain('500');
    expect(folderFailureText({ kind: 'flood', waitSeconds: 120 })).toContain(waitText(120));
    expect(folderFailureText({ kind: 'refused' })).toContain('refused');
    expect(FOLDERS.row('Invoices', 1)).toBe('Invoices, 1 file');
    expect(FOLDERS.listed(2, 'Invoices', true)).toBe('2 files in Invoices. That’s all.');
  });
});
