// @vitest-environment happy-dom
// My Cloud's list of files (#699): each state drawn from the page's files state, each file's icon named by its kind, its
// name only ever text, the end of the list reading more, and nothing invented. No Telegram here: the state is given.
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FIRST_FILES, type FilesState } from '../client/my-cloud-machine';
import { type CloudFile, FILE_KINDS, type FileKind, formatSize } from '../domain/files';
import { FILES, FILE_KIND_LABELS, waitText } from './my-cloud-content';
import { CloudFiles, fileDate } from './my-cloud-files';

const DATE = '2026-12-14T09:05:00Z';

/** A file of `kind` named `name`. */
function file(id: number, name = `file-${String(id)}.pdf`, kind: FileKind = 'pdf'): CloudFile {
  return { id, name, size: id * 1000, mime: '', kind, date: DATE };
}

/** A loaded files state holding `files`, with `next`. */
function listed(files: CloudFile[], next: number | null = null): FilesState {
  return { files, next, loaded: true, loading: false, problem: null };
}

/** Renders the list with `files`, and a spy for reading more. */
function draw(files: FilesState) {
  const onMore = vi.fn();
  const view = render(<CloudFiles files={files} onMore={onMore} />);
  return { ...view, onMore };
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
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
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
