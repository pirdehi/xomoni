// @vitest-environment happy-dom
// Cloud's list of files (#699, #700, #701, #702): each state drawn from the page's files state, each file's icon
// named by its kind, its name only ever text, the end of the list reading more, and nothing invented; each file's
// *Open*, its progress and *Cancel*, what its row says after, and the `memori` line; *Upload files*, the files on their
// way, and the list taking files dropped on it; the folders above the files, the files in none at the top level, an
// open folder's files, *Move to*, and where the focus goes. No Telegram here: the state is given.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FIRST_FILES,
  FIRST_OPEN,
  type FilesState,
  type FolderWork,
  type FoldersState,
  type OpenState,
  type UploadItem,
} from '../client/my-cloud-machine';
import { type CloudFile, FILE_KINDS, type FileKind, formatSize } from '../domain/files';
import type { Folder } from '../domain/folders';
import { DEVICE_DOWNLOAD_MAX } from '../domain/saving';
import {
  FILES,
  FILE_KIND_LABELS,
  FOLDERS,
  MEMORI,
  OPEN,
  UPLOAD,
  folderDoneText,
  folderWorkingText,
  openProblemText,
  waitText,
} from './my-cloud-content';
import { CloudFiles, type FileOpening, fileDate } from './my-cloud-files';
import type { FolderBrowsing } from './my-cloud-folders';
import type { FileUploading } from './my-cloud-uploads';

const DATE = '2026-12-14T09:05:00Z';

/** A file of `kind` named `name`. */
function file(id: number, name = `file-${String(id)}.pdf`, kind: FileKind = 'pdf'): CloudFile {
  return { id, name, size: id * 1000, mime: '', kind, date: DATE };
}

/** A loaded files state holding `files`, with `next`. */
function listed(files: CloudFile[], next: number | null = null): FilesState {
  return { files, next, loaded: true, loading: false, problem: null, lastPage: [] };
}

/** Opening as `open` says (no folder chosen yet by default), each action a spy. */
function openingWith(open: Partial<OpenState> = {}, busy = false) {
  return {
    open: { ...FIRST_OPEN, memori: { kind: 'none' }, ...open },
    busy,
    onOpen: vi.fn(),
    onCancel: vi.fn(),
    onCloseViewer: vi.fn(),
    onChangeFolder: vi.fn(),
    onAllowFolder: vi.fn(),
  } satisfies FileOpening;
}

/** Uploading with nothing on its way, each action a spy. */
function uploadingWith(more: Partial<FileUploading> = {}) {
  return {
    uploads: [],
    busy: false,
    onAdd: vi.fn(),
    onCancel: vi.fn(),
    onRetry: vi.fn(),
    onClear: vi.fn(),
    ...more,
  } satisfies FileUploading;
}

/** Renders the list with `files`, opening as `open` says and `uploads` on their way, with spies for every action. */
function draw(files: FilesState, open: Partial<OpenState> = {}, busy = false, uploads: readonly UploadItem[] = []) {
  const onMore = vi.fn();
  const opening = openingWith(open, busy);
  const uploading = uploadingWith({ busy, uploads });
  const view = render(<CloudFiles files={files} onMore={onMore} opening={opening} uploading={uploading} />);
  return { ...view, onMore, opening, uploading };
}

const list = () => screen.getByRole('list', { name: FILES.heading });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Cloud’s files while the first page is read (#699)', () => {
  it('says it is reading, and shows no list, no empty state and no Show more', () => {
    draw(FIRST_FILES);
    expect(screen.getByRole('region', { name: FILES.heading })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText(FILES.loading)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText(FILES.empty)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: FILES.more })).not.toBeInTheDocument();
  });
});

describe('Cloud’s listed files (#699)', () => {
  it('lists each file in a list labelled by its heading, in the order given', () => {
    draw(listed([file(3), file(2), file(1)], 1));
    const items = within(list()).getAllByRole('listitem');
    expect(items.map((item) => within(item).getByText(/^file-/).textContent)).toEqual([
      'file-3.pdf',
      'file-2.pdf',
      'file-1.pdf',
    ]);
  });

  it('shows each file’s size and its date, with the date machine-readable', () => {
    draw(listed([file(5)]));
    const item = within(list()).getByRole('listitem');
    expect(within(item).getByText(formatSize(5000))).toBeInTheDocument();
    const time = item.querySelector('time');
    expect(time).toHaveAttribute('dateTime', DATE);
    expect(time).toHaveTextContent(fileDate(DATE));
  });

  it('draws an icon for each kind, named for screen readers, and a different one for each', () => {
    draw(listed(FILE_KINDS.map((kind, index) => file(index + 1, `${kind} file`, kind))));
    const icons = FILE_KINDS.map((kind) => {
      const item = within(list()).getByText(`${kind} file`).closest('li');
      if (!item) throw new Error(`no row for ${kind}`);
      expect(item).toHaveAttribute('data-file-kind', kind);
      const icon = within(item).getByRole('img', { name: FILE_KIND_LABELS[kind] });
      return icon.innerHTML;
    });
    expect(new Set(icons).size).toBe(FILE_KINDS.length);
    expect(new Set(Object.values(FILE_KIND_LABELS)).size).toBe(FILE_KINDS.length);
  });

  it('shows a name made like markup as plain text: no element is made from it', () => {
    const name = '<img src=x onerror=alert(1)>.pdf';
    const { container } = draw(listed([file(1, name)]));
    expect(within(list()).getByText(name)).toBeInTheDocument();
    expect(container.querySelector('img[src="x"], img[onerror]')).toBeNull();
  });

  it('keeps a long name whole in the page and its tooltip, and lets a Persian name read right to left', () => {
    const long = `${'a'.repeat(246)}.txt`;
    const persian = 'گزارش سالانه.pdf';
    draw(listed([file(2, long, 'text'), file(1, persian)]));
    const longName = within(list()).getByText(long);
    expect(longName).toHaveAttribute('title', long);
    expect(longName).toHaveAttribute('dir', 'auto');
    expect(within(list()).getByText(persian)).toHaveAttribute('dir', 'auto');
  });

  it('offers Show more while more follow, which reads the next page', async () => {
    const { onMore } = draw(listed([file(2)], 2));
    await userEvent.click(screen.getByRole('button', { name: FILES.more }));
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(FILES.end)).not.toBeInTheDocument();
  });

  it('keeps Show more in reach but not working while the next page is read, and says so', async () => {
    const { onMore } = draw({ ...listed([file(2)], 2), loading: true });
    const more = screen.getByRole('button', { name: FILES.loadingMore });
    expect(more).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(more);
    expect(onMore).not.toHaveBeenCalled();
  });

  it('says that’s all at the end, with no Show more', () => {
    draw(listed([file(1)]));
    expect(screen.getByText(FILES.end)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: FILES.more })).not.toBeInTheDocument();
  });
});

describe('Cloud with no files (#699)', () => {
  it('says there are none yet, with no list, no Show more and no sample file', () => {
    const { container } = draw(listed([]));
    expect(screen.getByText(FILES.empty)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([UPLOAD.button]);
    expect(container.querySelectorAll('li, time, [role="img"]')).toHaveLength(0);
    expect(screen.queryByText(FILES.end)).not.toBeInTheDocument();
  });

  it('isn’t empty while more may follow a page that held none', () => {
    draw(listed([], 40));
    expect(screen.queryByText(FILES.empty)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: FILES.more })).toBeInTheDocument();
  });
});

describe('Cloud’s files when a read fails (#699)', () => {
  it('says Telegram couldn’t be reached and offers Try again at once, keeping what is listed', async () => {
    const { onMore } = draw({ ...listed([file(2)], 2), problem: { kind: 'network' } });
    expect(screen.getByRole('alert')).toHaveTextContent(FILES.network);
    expect(within(list()).getByText('file-2.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: FILES.more })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: FILES.retry }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it('says how long Telegram asked to wait, and offers Try again only once that time has passed', () => {
    vi.useFakeTimers();
    const { onMore } = draw({ ...FIRST_FILES, loading: false, problem: { kind: 'flood', waitSeconds: 90 } });
    expect(screen.getByRole('alert')).toHaveTextContent('Telegram asks to wait 2 minutes');
    const retry = screen.getByRole('button', { name: FILES.retry });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    act(() => retry.click());
    expect(onMore).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(89_000);
    });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(retry).not.toHaveAttribute('aria-disabled');
    expect(screen.getByText(FILES.floodOver)).toBeInTheDocument();
    act(() => retry.click());
    expect(onMore).toHaveBeenCalledTimes(1);
  });
});

describe('Cloud’s files read as the end scrolls into view (#699)', () => {
  /** A stand-in IntersectionObserver whose watched element the test scrolls into view. */
  function watchScrolling() {
    const observers: { callback: IntersectionObserverCallback; disconnect: ReturnType<typeof vi.fn> }[] = [];
    class FakeObserver {
      readonly disconnect = vi.fn();
      constructor(callback: IntersectionObserverCallback) {
        observers.push({ callback, disconnect: this.disconnect });
      }
      observe() {}
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const scroll = (isIntersecting: boolean) => {
      const last = observers.at(-1);
      if (!last) throw new Error('nothing watched');
      act(() => last.callback([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver));
    };
    return { observers, scroll };
  }

  it('reads the next page when the end of the list comes into view, not before', () => {
    const { scroll } = watchScrolling();
    const { onMore } = draw(listed([file(2)], 2));
    scroll(false);
    expect(onMore).not.toHaveBeenCalled();
    scroll(true);
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it('watches nothing while a page is read, after a failure, or at the end', () => {
    const { observers } = watchScrolling();
    draw({ ...listed([file(2)], 2), loading: true });
    draw({ ...listed([file(2)], 2), problem: { kind: 'network' } });
    draw(listed([file(1)]));
    expect(observers).toHaveLength(0);
  });

  it('stops watching when it goes', () => {
    const { observers } = watchScrolling();
    const { unmount } = draw(listed([file(2)], 2));
    unmount();
    expect(observers[0]?.disconnect).toHaveBeenCalled();
  });
});

describe('a file’s date and a wait (#699)', () => {
  it('formats a date in the given locale, short, and nothing for one that isn’t a date', () => {
    expect(fileDate(DATE, 'en-US')).toBe('Dec 14, 2026');
    expect(fileDate('not a date', 'en-US')).toBe('');
  });

  it('says a wait in seconds, minutes or hours, rounded up, singular for one', () => {
    expect(waitText(0)).toBe('1 second');
    expect(waitText(45)).toBe('45 seconds');
    expect(waitText(60)).toBe('1 minute');
    expect(waitText(61)).toBe('2 minutes');
    expect(waitText(7199)).toBe('120 minutes');
    expect(waitText(7200)).toBe('2 hours');
    expect(waitText(9000)).toBe('3 hours');
  });
});

/** A row's *Open*, by its file's name. */
const openButton = (name: string) => screen.getByRole('button', { name: OPEN.label(name) });

describe('the memori line (#700)', () => {
  it('says where files go before a folder is chosen, naming none', () => {
    draw(listed([file(1)]));
    expect(screen.getByText(MEMORI.none)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: MEMORI.change })).not.toBeInTheDocument();
  });

  it('says files open from the memori folder, and offers Change folder', async () => {
    const { opening } = draw(listed([file(1)]), { memori: { kind: 'ready', name: 'memori' } });
    expect(screen.getByText('Files open from your memori folder.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: MEMORI.change }));
    expect(opening.onChangeFolder).toHaveBeenCalledTimes(1);
  });

  it('names a folder of another name than memori', () => {
    expect(MEMORI.ready('Memori')).toBe('Files open from your memori folder.');
    draw(listed([file(1)]), { memori: { kind: 'ready', name: 'Documents' } });
    expect(screen.getByText('Files open from your memori folder (Documents).')).toBeInTheDocument();
  });

  it('asks to allow access again, when the browser needs it', async () => {
    const { opening } = draw(listed([file(1)]), { memori: { kind: 'needs-permission', name: 'Documents' } });
    expect(screen.getByText(MEMORI.needsPermission)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: MEMORI.allow }));
    expect(opening.onAllowFolder).toHaveBeenCalledTimes(1);
  });

  it('says a browser without a folder downloads files, and where to get one', () => {
    draw(listed([file(1)]), { memori: { kind: 'unsupported' } });
    expect(screen.getByText(MEMORI.unsupported)).toBeInTheDocument();
  });

  it('says it is looking for the folder, and every Open waits until it knows', async () => {
    const { opening } = draw(listed([file(1)]), { memori: { kind: 'checking' } });
    expect(screen.getByText(MEMORI.checking)).toBeInTheDocument();
    expect(openButton('file-1.pdf')).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(openButton('file-1.pdf'));
    expect(opening.onOpen).not.toHaveBeenCalled();
  });

  it('keeps Change folder from working while a file is saved', () => {
    draw(listed([file(1)]), {
      memori: { kind: 'ready', name: 'Documents' },
      saving: { id: 1, title: 'file-1.pdf', received: 0, total: 1000 },
    });
    expect(screen.getByRole('button', { name: MEMORI.change })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('opening a file from its row (#700)', () => {
  it('gives each file an Open named for it, which opens that file', async () => {
    const { opening } = draw(listed([file(2), file(1)]));
    await userEvent.click(openButton('file-1.pdf'));
    expect(opening.onOpen).toHaveBeenCalledWith(file(1));
    expect(openButton('file-2.pdf')).toHaveTextContent(OPEN.open);
  });

  it('while a file is saved, shows its progress and Cancel, and every Open waits', async () => {
    const { opening } = draw(listed([file(2), file(1)]), {
      saving: { id: 1, title: 'file-1.pdf', received: 400, total: 1000 },
    });
    const progress = screen.getByRole('progressbar', { name: OPEN.saving('file-1.pdf') });
    expect(progress).toHaveAttribute('aria-valuenow', '40');
    expect(progress).toHaveAttribute('aria-valuetext', '40%');
    expect(progress.closest('li')).toBe(openButton('file-1.pdf').closest('li'));
    for (const name of ['file-1.pdf', 'file-2.pdf']) {
      expect(openButton(name)).toHaveAttribute('aria-disabled', 'true');
      await userEvent.click(openButton(name));
    }
    expect(opening.onOpen).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: OPEN.cancel }));
    expect(opening.onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows no percent for an empty file being saved', () => {
    draw(listed([file(1)]), { saving: { id: 1, title: 'file-1.pdf', received: 0, total: 0 } });
    expect(screen.getByRole('progressbar', { name: OPEN.saving('file-1.pdf') })).not.toHaveAttribute('aria-valuenow');
  });

  it('keeps every Open waiting while the viewer shows a file, or the page disconnects', () => {
    draw(listed([file(1)]), {}, true);
    expect(openButton('file-1.pdf')).toHaveAttribute('aria-disabled', 'true');
  });

  it('says on the row where a file went that the browser can’t show', () => {
    for (const [note, text] of [
      [{ name: 'a.zip', where: 'memori', folderRefused: false, fromCopy: false, empty: false }, OPEN.saved('a.zip')],
      [{ name: 'a.zip', where: 'memori', folderRefused: false, fromCopy: true, empty: false }, OPEN.found('a.zip')],
      [
        { name: 'a.zip', where: 'download', folderRefused: false, fromCopy: false, empty: false },
        OPEN.downloaded('a.zip'),
      ],
      [
        { name: 'e.txt', where: 'memori', folderRefused: false, fromCopy: false, empty: true },
        OPEN.emptySaved('e.txt'),
      ],
      [
        { name: 'e.txt', where: 'download', folderRefused: false, fromCopy: false, empty: true },
        OPEN.emptyDownloaded('e.txt'),
      ],
      [
        { name: 'a.ini', where: 'download', folderRefused: true, fromCopy: false, empty: false },
        OPEN.refusedDownloaded('a.ini'),
      ],
      [
        { name: 'e.ini', where: 'download', folderRefused: true, fromCopy: false, empty: true },
        OPEN.emptyRefusedDownloaded('e.ini'),
      ],
    ] as const) {
      const { unmount } = draw(listed([file(1)]), { note: { id: 1, kind: 'saved', ...note } });
      const row = openButton('file-1.pdf').closest('li');
      if (!row) throw new Error('no row');
      expect(within(row).getByRole('status')).toHaveTextContent(text);
      unmount();
    }
    expect(OPEN.saved('a.zip')).toBe('Saved to memori/a.zip. Open it from that folder on your computer.');
    expect(OPEN.emptySaved('e.txt')).toContain('This file is empty.');
    expect(OPEN.refusedDownloaded('a.ini')).toBe(
      'Your browser doesn’t let websites put this kind of file in a folder, so it was downloaded as a.ini.',
    );
    expect(OPEN.emptyRefusedDownloaded('e.ini')).toContain('This file is empty.');
  });

  it('says why a file didn’t open, with Try again where trying again can help', async () => {
    for (const problem of [{ kind: 'network' }, { kind: 'folder-failed' }] as const) {
      const { opening, unmount } = draw(listed([file(1)]), { note: { id: 1, kind: 'problem', problem } });
      expect(screen.getByRole('alert')).toHaveTextContent(openProblemText(problem));
      await userEvent.click(screen.getByRole('button', { name: OPEN.retry }));
      expect(opening.onOpen).toHaveBeenCalledWith(file(1));
      unmount();
    }
  });

  it('offers Choose folder when there is no folder or no access to it', async () => {
    for (const problem of [{ kind: 'no-folder' }, { kind: 'folder-denied' }] as const) {
      const { opening, unmount } = draw(listed([file(1)]), { note: { id: 1, kind: 'problem', problem } });
      expect(screen.getByRole('alert')).toHaveTextContent(openProblemText(problem));
      await userEvent.click(screen.getByRole('button', { name: OPEN.chooseFolder }));
      expect(opening.onOpen).toHaveBeenCalledWith(file(1), { chooseFolder: true });
      unmount();
    }
    expect(openProblemText({ kind: 'no-folder' })).toContain('A folder is needed to open files');
  });

  it('says a file is gone or too large with nothing to try again', () => {
    for (const problem of [
      { kind: 'not-found' },
      { kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX },
      { kind: 'name-refused' },
    ] as const) {
      const { unmount } = draw(listed([file(1)]), { note: { id: 1, kind: 'problem', problem } });
      expect(screen.getByRole('alert')).toHaveTextContent(openProblemText(problem));
      expect(screen.queryByRole('button', { name: OPEN.retry })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: OPEN.chooseFolder })).not.toBeInTheDocument();
      unmount();
    }
    expect(openProblemText({ kind: 'not-found' })).toBe('This file is no longer in your Saved Messages.');
    expect(openProblemText({ kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX })).toContain(
      'Chrome or Edge on a computer',
    );
    // A kind of file the browser won't put in a folder, too large to download instead (#731).
    expect(openProblemText({ kind: 'name-refused' })).toBe(
      'Your browser doesn’t let websites put this kind of file in a folder, and at more than 512 MB it is too large to download here instead. To get it, save it from the Telegram app.',
    );
  });

  it('says how long Telegram asked to wait, and offers Try again only once it has passed', () => {
    vi.useFakeTimers();
    const { opening } = draw(listed([file(1)]), {
      note: { id: 1, kind: 'problem', problem: { kind: 'flood', waitSeconds: 75 } },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Telegram asks to wait 2 minutes');
    const retry = screen.getByRole('button', { name: OPEN.retry });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      vi.advanceTimersByTime(75_000);
    });
    expect(retry).not.toHaveAttribute('aria-disabled');
    act(() => retry.click());
    expect(opening.onOpen).toHaveBeenCalledWith(file(1));
  });

  it('says a note only on its own row', () => {
    draw(listed([file(2), file(1)]), { note: { id: 2, kind: 'problem', problem: { kind: 'not-found' } } });
    const other = openButton('file-1.pdf').closest('li');
    if (!other) throw new Error('no row');
    expect(within(other).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('the viewer from the list (#700)', () => {
  const viewing = {
    id: 1,
    title: 'file-1.pdf',
    opened: {
      name: 'file-1.pdf',
      file: new File(['hello'], 'file-1.pdf'),
      where: 'memori' as const,
      folderRefused: false,
      fromCopy: false,
      empty: false,
      preview: { kind: 'text' as const, type: 'text/plain;charset=utf-8' },
    },
  };

  it('shows the opened file, and on close gives the focus back to that file’s Open', async () => {
    const onMore = vi.fn();
    const opening = openingWith({ viewing });
    const uploading = uploadingWith();
    const view = render(
      <CloudFiles files={listed([file(2), file(1)])} onMore={onMore} opening={opening} uploading={uploading} />,
    );
    opening.onCloseViewer.mockImplementation(() =>
      view.rerender(
        <CloudFiles
          files={listed([file(2), file(1)])}
          onMore={onMore}
          opening={{ ...opening, open: { ...opening.open, viewing: null } }}
          uploading={uploading}
        />,
      ),
    );
    const dialog = await screen.findByRole('dialog', { name: 'file-1.pdf' });
    expect(await within(dialog).findByText('hello')).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opening.onCloseViewer).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(openButton('file-1.pdf')).toHaveFocus());
  });
});

/** A drag carrying `files`, as the list reads it. */
function carryingFiles(...files: File[]) {
  return {
    types: ['Files'],
    items: files.map((dropped) => ({
      kind: 'file',
      getAsFile: () => dropped,
      webkitGetAsEntry: () => ({ isDirectory: false, name: dropped.name }),
    })),
    files,
  };
}

describe('uploading on the list (#701)', () => {
  it('offers Upload files above the list, and says files can be dropped; the empty list says it too', () => {
    draw(listed([]));
    const region = screen.getByRole('region', { name: FILES.heading });
    expect(within(region).getByRole('button', { name: UPLOAD.button })).toBeInTheDocument();
    expect(within(region).getByText(UPLOAD.dropHint)).toBeInTheDocument();
    expect(within(region).getByText(UPLOAD.empty)).toBeInTheDocument();
  });

  it('shows the files on their way above the files', () => {
    draw(listed([file(1)]), {}, false, [
      { id: 1, name: 'notes.txt', size: 10, sent: 5, tries: 1, status: { kind: 'sending' } },
    ]);
    const uploads = screen.getByRole('list', { name: UPLOAD.list });
    expect(within(uploads).getByText('notes.txt')).toBeInTheDocument();
    expect(uploads.compareDocumentPosition(list()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('takes files dropped anywhere on the list, and shows it takes them while they are dragged over it', () => {
    const { uploading } = draw(listed([file(2), file(1)]));
    const region = screen.getByRole('region', { name: FILES.heading });
    const photo = new File(['png'], 'photo.png');
    const drag = carryingFiles(photo);
    fireEvent.dragEnter(within(list()).getByText('file-1.pdf'), { dataTransfer: drag });
    expect(region).toHaveAttribute('data-dropping', 'true');
    expect(within(region).getByText(UPLOAD.dropping)).toBeInTheDocument();
    expect(fireEvent.drop(within(list()).getByText('file-1.pdf'), { dataTransfer: drag })).toBe(false);
    expect(uploading.onAdd).toHaveBeenCalledExactlyOnceWith([{ kind: 'file', file: photo }]);
    expect(region).not.toHaveAttribute('data-dropping');
    expect(within(region).getByText(UPLOAD.dropHint)).toBeInTheDocument();
  });

  it('takes nothing dropped while the page disconnects', () => {
    const { uploading } = draw(listed([file(1)]), {}, true);
    const region = screen.getByRole('region', { name: FILES.heading });
    const drag = carryingFiles(new File(['png'], 'photo.png'));
    fireEvent.dragEnter(region, { dataTransfer: drag });
    expect(region).not.toHaveAttribute('data-dropping');
    fireEvent.drop(region, { dataTransfer: drag });
    expect(uploading.onAdd).not.toHaveBeenCalled();
  });

  it('Clear finished gives the focus to Upload files, as its button goes with the files it cleared', async () => {
    const { uploading } = draw(listed([file(1)]), {}, false, [
      { id: 1, name: 'notes.txt', size: 10, sent: 10, tries: 1, status: { kind: 'sent', fileId: 9 } },
    ]);
    await userEvent.click(screen.getByRole('button', { name: UPLOAD.clear }));
    expect(uploading.onClear).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: UPLOAD.button })).toHaveFocus();
  });
});

describe('folders in the list (#702)', () => {
  const INVOICES: Folder = { id: 'invoices0001', name: 'Invoices', files: [3, 5] };
  const PHOTOS: Folder = { id: 'photos000001', name: 'Photos', files: [] };
  const ready = (...folders: Folder[]): FoldersState => ({ kind: 'ready', index: { folders } });

  /** Folders as `more` says, each action a spy. */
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

  /** Draws the list of `files` with folders as `more` says; `redraw` draws it again as the state moves. */
  function drawFolders(files: FilesState, more: Partial<FolderBrowsing> = {}) {
    const browsing = browsingWith(more);
    const parts = { onMore: vi.fn(), onEndInView: vi.fn(), opening: openingWith(), uploading: uploadingWith() };
    const element = (next: FolderBrowsing, list: FilesState) => (
      <CloudFiles
        files={list}
        onMore={parts.onMore}
        onEndInView={parts.onEndInView}
        opening={parts.opening}
        uploading={parts.uploading}
        browsing={next}
      />
    );
    const view = render(element(browsing, files));
    const redraw = (next: Partial<FolderBrowsing>, list = files) => {
      Object.assign(browsing, next);
      view.rerender(element({ ...browsing }, list));
    };
    return { ...view, ...parts, browsing, redraw };
  }

  const names = () =>
    within(list())
      .getAllByRole('listitem')
      .map((item) => within(item).getByText(/^file-/).textContent);
  const nextFrame = () => act(() => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve())));

  it('lists the folders above the files, and at the top level only the files in no folder', () => {
    drawFolders(listed([file(6), file(5), file(4), file(3)]));
    const folders = screen.getByRole('list', { name: FOLDERS.heading });
    expect(folders.compareDocumentPosition(list()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(names()).toEqual(['file-6.pdf', 'file-4.pdf']);
    expect(screen.getByText(FILES.end)).toBeInTheDocument();
  });

  it('says every file listed so far is in a folder, and still offers Show more', async () => {
    const { onMore } = drawFolders(listed([file(5), file(3)], 3));
    expect(screen.queryByRole('list', { name: FILES.heading })).not.toBeInTheDocument();
    expect(screen.getByText(FOLDERS.allInFolders)).toBeInTheDocument();
    expect(screen.queryByText(FILES.empty)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: FILES.more }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it('waits for the folders before it lists the files, so no file shows and then goes', () => {
    const { redraw } = drawFolders(listed([file(5), file(4)]), { folders: { kind: 'loading' } });
    expect(screen.queryByRole('list', { name: FILES.heading })).not.toBeInTheDocument();
    expect(screen.getByText(FILES.loading)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: FILES.more })).not.toBeInTheDocument();
    redraw({ folders: ready(INVOICES) });
    expect(names()).toEqual(['file-4.pdf']);
  });

  it('lists every file while the folders couldn’t be read, or are a newer Xomoni’s', () => {
    const { redraw } = drawFolders(listed([file(5), file(4)]), {
      folders: { kind: 'failed', problem: { kind: 'network' } },
    });
    expect(names()).toEqual(['file-5.pdf', 'file-4.pdf']);
    expect(screen.queryByRole('button', { name: FOLDERS.moveLabel('file-5.pdf') })).not.toBeInTheDocument();
    redraw({ folders: { kind: 'newer' } });
    expect(names()).toEqual(['file-5.pdf', 'file-4.pdf']);
    expect(screen.getByRole('button', { name: FOLDERS.moveLabel('file-5.pdf') })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('reads on with the end of the list in view through onEndInView, and Show more through onMore', () => {
    const observers: IntersectionObserverCallback[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const { onMore, onEndInView } = drawFolders(listed([file(6)], 6));
    act(() => observers.at(-1)?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(onEndInView).toHaveBeenCalledTimes(1);
    expect(onMore).not.toHaveBeenCalled();
  });

  it('inside a folder: the way back, the folder’s files, its Show more, and uploads that go into it', async () => {
    const inFolder = { id: INVOICES.id, files: listed([file(5), file(3)], 3) };
    const { browsing, uploading, onMore } = drawFolders(listed([file(6), file(5)]), { inFolder });
    expect(screen.queryByRole('list', { name: FOLDERS.heading })).not.toBeInTheDocument();
    const trail = screen.getByRole('navigation', { name: FOLDERS.where });
    expect(within(trail).getByRole('heading', { name: 'Invoices' })).toBeInTheDocument();
    const files = screen.getByRole('list', { name: 'Invoices' });
    expect(within(files).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText(UPLOAD.intoFolder('Invoices'))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: FILES.more }));
    expect(browsing.onMore).toHaveBeenCalledTimes(1);
    expect(onMore).not.toHaveBeenCalled();
    const drag = carryingFiles(new File(['x'], 'scan.pdf'));
    fireEvent.drop(files, { dataTransfer: drag });
    expect(uploading.onAdd).toHaveBeenCalledTimes(1);
    await userEvent.click(within(trail).getByRole('button', { name: FOLDERS.allFiles }));
    expect(browsing.onBack).toHaveBeenCalledTimes(1);
  });

  it('says an empty folder is empty, how to put files in it, and that’s all', () => {
    drawFolders(listed([file(6)]), { inFolder: { id: PHOTOS.id, files: listed([]) } });
    expect(screen.getByText(FOLDERS.empty)).toBeInTheDocument();
    expect(FOLDERS.empty).toContain('Move to');
    expect(FOLDERS.empty).toContain('upload');
    expect(screen.queryByText(FILES.empty)).not.toBeInTheDocument();
  });

  it('says it is reading a folder’s files, and why they couldn’t be read, with Try again', async () => {
    const { browsing, redraw } = drawFolders(listed([file(6)]), {
      inFolder: { id: INVOICES.id, files: FIRST_FILES },
    });
    expect(screen.getByText(FILES.loading)).toBeInTheDocument();
    redraw({ inFolder: { id: INVOICES.id, files: { ...FIRST_FILES, loading: false, problem: { kind: 'network' } } } });
    await userEvent.click(screen.getByRole('button', { name: FILES.retry }));
    expect(browsing.onMore).toHaveBeenCalledTimes(1);
  });

  it('opening a folder takes the focus to its name; going back, to its row', async () => {
    const { redraw } = drawFolders(listed([file(6)]));
    redraw({ inFolder: { id: INVOICES.id, files: listed([file(5)]) } });
    await nextFrame();
    expect(screen.getByRole('heading', { name: 'Invoices' })).toHaveFocus();
    redraw({ inFolder: null });
    await nextFrame();
    expect(screen.getByRole('button', { name: FOLDERS.row('Invoices', 2) })).toHaveFocus();
    // A folder deleted while it was open: the focus goes to New folder.
    redraw({ inFolder: { id: INVOICES.id, files: listed([]) } });
    await nextFrame();
    redraw({ inFolder: null, folders: ready(PHOTOS) });
    await nextFrame();
    expect(screen.getByRole('button', { name: FOLDERS.new })).toHaveFocus();
  });

  it('a file moved out of the list leaves the focus on the row that took its place', async () => {
    const files = listed([file(6), file(4), file(2)]);
    const { redraw } = drawFolders(files);
    const ask = { kind: 'move', file: file(4), to: { id: PHOTOS.id, name: 'Photos' } } as const;
    redraw({ work: { ask, status: { kind: 'saving' } } });
    (document.activeElement as HTMLElement | null)?.blur();
    redraw({ work: { ask, status: { kind: 'done' } }, folders: ready(INVOICES, { ...PHOTOS, files: [4] }) });
    await nextFrame();
    expect(screen.getByRole('button', { name: OPEN.label('file-2.pdf') })).toHaveFocus();
  });

  it('says each change under way and each change kept in its own polite live region', () => {
    const ask = { kind: 'create', id: 'bills0000001', name: 'Bills' } as const;
    const { redraw } = drawFolders(listed([file(6)]), { work: { ask, status: { kind: 'saving' } } });
    const status = screen.getByTestId('my-cloud-folder-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent(folderWorkingText(ask));
    const done: FolderWork = { ask, status: { kind: 'done' } };
    redraw({ work: done });
    expect(status).toHaveTextContent(folderDoneText(ask));
  });

  it('offers Move to on each file, which moves it to the folder chosen', async () => {
    const { browsing } = drawFolders(listed([file(6)]));
    const row = within(list()).getByRole('listitem');
    await userEvent.click(within(row).getByRole('button', { name: FOLDERS.moveLabel('file-6.pdf') }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Photos' }));
    expect(browsing.onMove).toHaveBeenCalledExactlyOnceWith(file(6), PHOTOS);
  });

  it('draws no folder and no Move to without folders, as before', () => {
    draw(listed([file(6)]));
    expect(screen.queryByRole('list', { name: FOLDERS.heading })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: FOLDERS.moveLabel('file-6.pdf') })).not.toBeInTheDocument();
    expect(screen.queryByTestId('my-cloud-folder-status')).not.toBeInTheDocument();
  });
});
