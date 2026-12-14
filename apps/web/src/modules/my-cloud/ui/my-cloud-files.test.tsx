// @vitest-environment happy-dom
// My Cloud's list of files (#699, #700, #701): each state drawn from the page's files state, each file's icon named by
// its kind, its name only ever text, the end of the list reading more, and nothing invented; each file's *Open*, its
// progress and *Cancel*, what its row says after, and the `memori` line; *Upload files*, the files on their way, and
// the list taking files dropped on it. No Telegram here: the state is given.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FIRST_FILES, FIRST_OPEN, type FilesState, type OpenState, type UploadItem } from '../client/my-cloud-machine';
import { type CloudFile, FILE_KINDS, type FileKind, formatSize } from '../domain/files';
import { DEVICE_DOWNLOAD_MAX } from '../domain/saving';
import { FILES, FILE_KIND_LABELS, MEMORI, OPEN, UPLOAD, openProblemText, waitText } from './my-cloud-content';
import { CloudFiles, type FileOpening, fileDate } from './my-cloud-files';
import type { FileUploading } from './my-cloud-uploads';

const DATE = '2026-12-14T09:05:00Z';

/** A file of `kind` named `name`. */
function file(id: number, name = `file-${String(id)}.pdf`, kind: FileKind = 'pdf'): CloudFile {
  return { id, name, size: id * 1000, mime: '', kind, date: DATE };
}

/** A loaded files state holding `files`, with `next`. */
function listed(files: CloudFile[], next: number | null = null): FilesState {
  return { files, next, loaded: true, loading: false, problem: null };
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

describe('My Cloud’s files while the first page is read (#699)', () => {
  it('says it is reading, and shows no list, no empty state and no Show more', () => {
    draw(FIRST_FILES);
    expect(screen.getByRole('region', { name: FILES.heading })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText(FILES.loading)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText(FILES.empty)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: FILES.more })).not.toBeInTheDocument();
  });
});

describe('My Cloud’s listed files (#699)', () => {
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

describe('My Cloud with no files (#699)', () => {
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

describe('My Cloud’s files when a read fails (#699)', () => {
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

describe('My Cloud’s files read as the end scrolls into view (#699)', () => {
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
      [{ name: 'a.zip', where: 'memori', fromCopy: false, empty: false }, OPEN.saved('a.zip')],
      [{ name: 'a.zip', where: 'memori', fromCopy: true, empty: false }, OPEN.found('a.zip')],
      [{ name: 'a.zip', where: 'download', fromCopy: false, empty: false }, OPEN.downloaded('a.zip')],
      [{ name: 'e.txt', where: 'memori', fromCopy: false, empty: true }, OPEN.emptySaved('e.txt')],
      [{ name: 'e.txt', where: 'download', fromCopy: false, empty: true }, OPEN.emptyDownloaded('e.txt')],
    ] as const) {
      const { unmount } = draw(listed([file(1)]), { note: { id: 1, kind: 'saved', ...note } });
      const row = openButton('file-1.pdf').closest('li');
      if (!row) throw new Error('no row');
      expect(within(row).getByRole('status')).toHaveTextContent(text);
      unmount();
    }
    expect(OPEN.saved('a.zip')).toBe('Saved to memori/a.zip. Open it from that folder on your computer.');
    expect(OPEN.emptySaved('e.txt')).toContain('This file is empty.');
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
    for (const problem of [{ kind: 'not-found' }, { kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX }] as const) {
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
