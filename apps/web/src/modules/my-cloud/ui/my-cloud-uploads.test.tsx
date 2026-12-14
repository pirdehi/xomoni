// @vitest-environment happy-dom
// Uploading in My Cloud (#701): *Upload files* and its picker, a drop read for its files and folders (text or a link
// gives nothing), the list as a place to drop on, the window stopping a drop that misses, each file's progress,
// *Cancel*, result and *Try again* where it can help, the live log, *Clear finished*, and leaving the page asking first
// while a file is on its way. No Telegram here: the uploads are given.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadItem } from '../client/my-cloud-machine';
import type { UploadPick } from '../client/use-my-cloud';
import { UPLOAD, uploadFailureText, uploadRefusalText, waitText } from './my-cloud-content';
import {
  type FileUploading,
  type LinkClick,
  UploadFiles,
  UploadList,
  dropPicks,
  linkAway,
  uploadResultText,
  useDropZone,
  useWindowDropGuard,
} from './my-cloud-uploads';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Whether the browser would ask before unloading the page now: a page that wants it cancels `beforeunload`. */
function unloadAsks(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

/** A file of the drop: its item, as the browser gives it. */
function fileItem(file: File, directory = false) {
  return {
    kind: 'file',
    getAsFile: () => file,
    webkitGetAsEntry: () => ({ isDirectory: directory, name: file.name }),
  };
}

/** Text or a link in a drop: no file in it. */
const textItem = { kind: 'string', getAsFile: () => null, webkitGetAsEntry: () => null };

/** What a drag carries, as the page reads it: `types` says whether files are in it. */
function carrying(items: readonly ReturnType<typeof fileItem>[] | readonly (typeof textItem)[], files: File[] = []) {
  const types = items.some((item) => item.kind === 'file') ? ['Files'] : ['text/plain', 'text/uri-list'];
  return { types, items, files };
}

/** An upload named `name` of 3 MB, at `status`, with `sent` bytes gone. */
function item(id: number, status: UploadItem['status'], sent = 0, name = `file-${String(id)}.pdf`): UploadItem {
  return { id, name, size: 3 * 1024 * 1024, sent, tries: 1, status };
}

/** Uploading `uploads`, each action a spy. */
function uploadingWith(uploads: readonly UploadItem[], busy = false) {
  return {
    uploads,
    busy,
    onAdd: vi.fn(),
    onCancel: vi.fn(),
    onRetry: vi.fn(),
    onClear: vi.fn(),
  } satisfies FileUploading;
}

describe('what a drop carries (#701)', () => {
  it('gives its files in order, a folder as a folder, and nothing for text or a link', () => {
    const photo = new File(['png'], 'photo.png');
    const notes = new File(['text'], 'notes.txt');
    const folder = new File([], 'Photos');
    expect(
      dropPicks({ items: [fileItem(photo), fileItem(folder, true), textItem, fileItem(notes)], files: [] }),
    ).toEqual([
      { kind: 'file', file: photo },
      { kind: 'folder', name: 'Photos' },
      { kind: 'file', file: notes },
    ]);
    expect(dropPicks({ items: [textItem], files: [] })).toEqual([]);
  });

  it('takes a file where the browser can’t say what an item is, skips an item with no file, and reads files alone', () => {
    const photo = new File(['png'], 'photo.png');
    expect(dropPicks({ items: [{ kind: 'file', getAsFile: () => photo }], files: [] })).toEqual([
      { kind: 'file', file: photo },
    ]);
    expect(dropPicks({ items: [{ kind: 'file', getAsFile: () => null }], files: [] })).toEqual([]);
    expect(dropPicks({ items: [], files: [photo] })).toEqual([{ kind: 'file', file: photo }]);
  });
});

/** The window guard, mounted. */
function Guarded() {
  useWindowDropGuard();
  return <input aria-label="Field" />;
}

/** A drag event of `type` carrying `types`, as it reaches the window. */
function dragEvent(type: 'dragover' | 'drop', types: string[]) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const dataTransfer = { types, dropEffect: 'copy' };
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
  return { event, dataTransfer };
}

describe('a drop that misses the list (#701)', () => {
  it('is stopped at the window while the page is mounted, so the browser never leaves the page', () => {
    const view = render(<Guarded />);
    for (const type of ['dragover', 'drop'] as const) {
      for (const types of [['Files'], ['text/uri-list']]) {
        const { event, dataTransfer } = dragEvent(type, types);
        window.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(dataTransfer.dropEffect).toBe('none');
      }
    }
    view.unmount();
    const { event } = dragEvent('drop', ['Files']);
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves a drop something on the page took, and text dragged into a text field, as they are', () => {
    render(<Guarded />);
    const taken = dragEvent('dragover', ['Files']);
    taken.event.preventDefault();
    window.dispatchEvent(taken.event);
    expect(taken.dataTransfer.dropEffect).toBe('copy');
    const text = dragEvent('drop', ['text/plain']);
    screen.getByRole('textbox', { name: 'Field' }).dispatchEvent(text.event);
    expect(text.event.defaultPrevented).toBe(false);
    const file = dragEvent('drop', ['Files']);
    screen.getByRole('textbox', { name: 'Field' }).dispatchEvent(file.event);
    expect(file.event.defaultPrevented).toBe(true);
  });
});

/** A place to drop files on, with the hook's state shown. */
function Zone({ onDrop, enabled = true }: { onDrop: (picks: UploadPick[]) => void; enabled?: boolean }) {
  const { dragging, handlers } = useDropZone(onDrop, enabled);
  return (
    <section aria-label="Zone" data-dropping={dragging || undefined} {...handlers}>
      <p>Inside</p>
    </section>
  );
}

describe('the list as a place to drop files on (#701)', () => {
  it('shows it takes files while they are dragged over it, also over what is inside it, until they leave', () => {
    render(<Zone onDrop={vi.fn()} />);
    const zone = screen.getByRole('region', { name: 'Zone' });
    const photo = carrying([fileItem(new File(['png'], 'photo.png'))]);
    expect(fireEvent.dragEnter(zone, { dataTransfer: photo })).toBe(false);
    expect(zone).toHaveAttribute('data-dropping', 'true');
    fireEvent.dragEnter(screen.getByText('Inside'), { dataTransfer: photo });
    fireEvent.dragLeave(zone, { dataTransfer: photo });
    expect(zone).toHaveAttribute('data-dropping', 'true');
    expect(fireEvent.dragOver(zone, { dataTransfer: photo })).toBe(false);
    fireEvent.dragLeave(screen.getByText('Inside'), { dataTransfer: photo });
    expect(zone).not.toHaveAttribute('data-dropping');
  });

  it('gives the files dropped, in order, and forgets the drag', () => {
    const onDrop = vi.fn();
    render(<Zone onDrop={onDrop} />);
    const zone = screen.getByRole('region', { name: 'Zone' });
    const photo = new File(['png'], 'photo.png');
    const notes = new File(['text'], 'notes.txt');
    const drop = carrying([fileItem(photo), fileItem(notes)]);
    fireEvent.dragEnter(zone, { dataTransfer: drop });
    expect(fireEvent.drop(zone, { dataTransfer: drop })).toBe(false);
    expect(onDrop).toHaveBeenCalledExactlyOnceWith([
      { kind: 'file', file: photo },
      { kind: 'file', file: notes },
    ]);
    expect(zone).not.toHaveAttribute('data-dropping');
  });

  it('takes no text or link: no drop state, nothing given, and the drop never followed', () => {
    const onDrop = vi.fn();
    render(<Zone onDrop={onDrop} />);
    const zone = screen.getByRole('region', { name: 'Zone' });
    const link = carrying([textItem]);
    expect(fireEvent.dragEnter(zone, { dataTransfer: link })).toBe(true);
    expect(fireEvent.dragOver(zone, { dataTransfer: link })).toBe(true);
    expect(zone).not.toHaveAttribute('data-dropping');
    expect(fireEvent.drop(zone, { dataTransfer: link })).toBe(false);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('takes nothing while it can’t upload (disconnecting)', () => {
    const onDrop = vi.fn();
    render(<Zone onDrop={onDrop} enabled={false} />);
    const zone = screen.getByRole('region', { name: 'Zone' });
    const drop = carrying([fileItem(new File(['png'], 'photo.png'))]);
    fireEvent.dragEnter(zone, { dataTransfer: drop });
    expect(zone).not.toHaveAttribute('data-dropping');
    expect(fireEvent.drop(zone, { dataTransfer: drop })).toBe(false);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('forgets a drag that ends elsewhere', () => {
    render(<Zone onDrop={vi.fn()} />);
    const zone = screen.getByRole('region', { name: 'Zone' });
    fireEvent.dragEnter(zone, { dataTransfer: carrying([fileItem(new File(['png'], 'photo.png'))]) });
    expect(zone).toHaveAttribute('data-dropping', 'true');
    act(() => void window.dispatchEvent(new Event('dragend')));
    expect(zone).not.toHaveAttribute('data-dropping');
  });
});

describe('Upload files (#701)', () => {
  const input = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[type="file"]');

  it('opens the browser’s picker for several files, and gives the files chosen in order', async () => {
    const onAdd = vi.fn();
    const { container } = render(<UploadFiles busy={false} dragging={false} onAdd={onAdd} />);
    const picker = input(container);
    expect(picker).toHaveAttribute('multiple');
    expect(picker).not.toBeVisible();
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    await userEvent.click(screen.getByRole('button', { name: UPLOAD.button }));
    expect(click).toHaveBeenCalledTimes(1);
    const photo = new File(['png'], 'photo.png');
    const notes = new File(['text'], 'notes.txt');
    fireEvent.change(picker as HTMLInputElement, { target: { files: [photo, notes] } });
    expect(onAdd).toHaveBeenCalledExactlyOnceWith([
      { kind: 'file', file: photo },
      { kind: 'file', file: notes },
    ]);
  });

  it('changes nothing when the picker closes with no file', () => {
    const onAdd = vi.fn();
    const { container } = render(<UploadFiles busy={false} dragging={false} onAdd={onAdd} />);
    fireEvent.change(input(container) as HTMLInputElement, { target: { files: [] } });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('says files can be dropped, and while they are dragged over the list, that they can be let go', () => {
    const view = render(<UploadFiles busy={false} dragging={false} onAdd={vi.fn()} />);
    expect(screen.getByText(UPLOAD.dropHint)).toBeInTheDocument();
    view.rerender(<UploadFiles busy={false} dragging onAdd={vi.fn()} />);
    expect(screen.getByText(UPLOAD.dropping)).toBeInTheDocument();
  });

  it('opens nothing while the page disconnects', async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    render(<UploadFiles busy dragging={false} onAdd={vi.fn()} />);
    const button = screen.getByRole('button', { name: UPLOAD.button });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button);
    expect(click).not.toHaveBeenCalled();
  });
});

describe('the files on their way (#701)', () => {
  const row = (name: string) => {
    const found = screen.getAllByRole('listitem').find((li) => within(li).queryByText(name));
    if (!found) throw new Error(`no row for ${name}`);
    return found;
  };

  it('shows the file being sent with its progress in bytes and Cancel, and one waiting with Cancel', async () => {
    const uploading = uploadingWith([item(1, { kind: 'sending' }, 1.5 * 1024 * 1024), item(2, { kind: 'waiting' })]);
    render(<UploadList uploading={uploading} />);
    const list = screen.getByRole('list', { name: UPLOAD.list });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    const progress = screen.getByRole('progressbar', { name: UPLOAD.sending('file-1.pdf') });
    expect(progress).toHaveAttribute('aria-valuetext', '1.5 MB of 3.0 MB');
    expect(within(row('file-1.pdf')).getByText('1.5 MB of 3.0 MB')).toBeInTheDocument();
    expect(within(row('file-2.pdf')).getByText(UPLOAD.waiting)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: UPLOAD.cancelLabel('file-1.pdf') }));
    await userEvent.click(screen.getByRole('button', { name: UPLOAD.cancelLabel('file-2.pdf') }));
    expect(uploading.onCancel.mock.calls).toEqual([[1], [2]]);
    expect(screen.queryByRole('button', { name: UPLOAD.clear })).not.toBeInTheDocument();
  });

  it('says what each file came to, with Try again only where it can help', async () => {
    const uploading = uploadingWith([
      item(1, { kind: 'sent', fileId: 9 }),
      item(2, { kind: 'refused', refusal: { reason: 'empty' } }),
      item(3, { kind: 'refused', refusal: { reason: 'too-large', premium: false } }),
      item(4, { kind: 'refused', refusal: { reason: 'too-large', premium: true } }),
      item(5, { kind: 'refused', refusal: { reason: 'folder' } }),
      item(6, { kind: 'failed', failure: { kind: 'network' } }),
      item(7, { kind: 'failed', failure: { kind: 'refused' } }),
      item(8, { kind: 'failed', failure: { kind: 'unreadable' } }),
      item(9, { kind: 'cancelled' }),
    ]);
    render(<UploadList uploading={uploading} />);
    for (const upload of uploading.uploads) {
      const text = uploadResultText(upload);
      expect(text).not.toBeNull();
      expect(within(row(upload.name)).getByText(text ?? '')).toBeInTheDocument();
    }
    expect(screen.getAllByRole('button', { name: /^Try again/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Cancel/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: UPLOAD.retryLabel('file-6.pdf') }));
    expect(uploading.onRetry).toHaveBeenCalledExactlyOnceWith(6);
  });

  it('says the limits in words: 2 GB, or 4 GB with Premium; how long Telegram asked to wait; to choose a folder’s files', () => {
    expect(uploadRefusalText({ reason: 'too-large', premium: false })).toContain(
      'up to 2 GB, or 4 GB with Telegram Premium',
    );
    expect(uploadRefusalText({ reason: 'too-large', premium: true })).toContain('up to 4 GB,');
    expect(uploadRefusalText({ reason: 'empty' })).toContain('Telegram keeps no empty file');
    expect(uploadRefusalText({ reason: 'folder' })).toContain('Choose the files inside it');
    expect(uploadFailureText({ kind: 'flood', waitSeconds: 90 })).toContain(`wait ${waitText(90)}`);
    expect(uploadFailureText({ kind: 'network' })).toContain('The upload broke off');
    expect(uploadFailureText({ kind: 'unreadable' })).toContain('couldn’t read this file from your computer');
    expect(uploadResultText(item(1, { kind: 'waiting' }))).toBeNull();
    expect(uploadResultText(item(1, { kind: 'sending' }))).toBeNull();
  });

  it('offers Try again after Telegram’s wait only once the wait is over', () => {
    vi.useFakeTimers();
    const uploading = uploadingWith([item(1, { kind: 'failed', failure: { kind: 'flood', waitSeconds: 90 } })]);
    render(<UploadList uploading={uploading} />);
    const retry = screen.getByRole('button', { name: UPLOAD.retryLabel('file-1.pdf') });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      vi.advanceTimersByTime(89_000);
    });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(retry).not.toHaveAttribute('aria-disabled');
  });

  it('shows a name only as text, in its own direction, whole in its tooltip', () => {
    const name = '<img src=x onerror=alert(1)>.pdf';
    const { container } = render(<UploadList uploading={uploadingWith([item(1, { kind: 'waiting' }, 0, name)])} />);
    const shown = screen.getByText(name);
    expect(shown).toHaveAttribute('dir', 'auto');
    expect(shown).toHaveAttribute('title', name);
    expect(container.querySelector('img')).toBeNull();
  });

  it('says each result in the live log, and nothing for a file on its way', () => {
    const uploads = [
      item(1, { kind: 'sent', fileId: 9 }),
      item(2, { kind: 'sending' }),
      item(3, { kind: 'refused', refusal: { reason: 'empty' } }),
    ];
    render(<UploadList uploading={uploadingWith(uploads)} />);
    const log = screen.getByRole('log');
    expect(log).toHaveAttribute('aria-live', 'polite');
    expect(
      within(log)
        .getAllByText(/.+/)
        .map((line) => line.textContent),
    ).toEqual([
      UPLOAD.result('file-1.pdf', UPLOAD.sent),
      UPLOAD.result('file-3.pdf', uploadRefusalText({ reason: 'empty' })),
    ]);
  });

  it('keeps the log on the page with nothing on its way, so the first result is said', () => {
    render(<UploadList uploading={uploadingWith([])} />);
    expect(screen.getByRole('log')).toBeEmptyDOMElement();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('Clear finished clears the files done, then says so to the list around it', async () => {
    const onCleared = vi.fn();
    const uploading = uploadingWith([item(1, { kind: 'sent', fileId: 9 }), item(2, { kind: 'waiting' })]);
    render(<UploadList uploading={uploading} onCleared={onCleared} />);
    await userEvent.click(screen.getByRole('button', { name: UPLOAD.clear }));
    expect(uploading.onClear).toHaveBeenCalledTimes(1);
    expect(onCleared).toHaveBeenCalledTimes(1);
  });

  it('leaves the focus on a row whose button went with its state, never lost from the page', async () => {
    const uploading = uploadingWith([item(1, { kind: 'sending' })]);
    const view = render(<UploadList uploading={uploading} />);
    await userEvent.click(screen.getByRole('button', { name: UPLOAD.cancelLabel('file-1.pdf') }));
    view.rerender(<UploadList uploading={{ ...uploading, uploads: [item(1, { kind: 'cancelled' })] }} />);
    expect(row('file-1.pdf')).toHaveFocus();
  });

  it('asks before the page is left while a file is on its way, and not once none is', () => {
    const view = render(<UploadList uploading={uploadingWith([item(1, { kind: 'waiting' })])} />);
    expect(unloadAsks()).toBe(true);
    view.rerender(<UploadList uploading={uploadingWith([item(1, { kind: 'sending' })])} />);
    expect(unloadAsks()).toBe(true);
    view.rerender(<UploadList uploading={uploadingWith([item(1, { kind: 'sent', fileId: 9 })])} />);
    expect(unloadAsks()).toBe(false);
    view.rerender(<UploadList uploading={uploadingWith([item(1, { kind: 'sending' })])} />);
    view.unmount();
    expect(unloadAsks()).toBe(false);
  });

  it('turns its buttons off while the page disconnects', () => {
    render(
      <UploadList
        uploading={uploadingWith(
          [item(1, { kind: 'failed', failure: { kind: 'network' } }), item(2, { kind: 'waiting' })],
          true,
        )}
      />,
    );
    expect(screen.getByRole('button', { name: UPLOAD.cancelLabel('file-2.pdf') })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('button', { name: UPLOAD.retryLabel('file-1.pdf') })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('button', { name: UPLOAD.clear })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('a file uploaded in a folder (#702)', () => {
  const into = (placed: 'pending' | 'moving' | 'moved' | 'stayed') => ({
    id: 'invoices0001',
    name: 'Invoices',
    placed,
  });
  const sent: UploadItem['status'] = { kind: 'sent', fileId: 9 };

  it('says it is being put in its folder, then that it is there, or that it stayed at the top level', () => {
    expect(uploadResultText({ ...item(1, sent), folder: into('moving') })).toBe(UPLOAD.placing('Invoices'));
    expect(uploadResultText({ ...item(1, sent), folder: into('moved') })).toBe(UPLOAD.placed('Invoices'));
    expect(uploadResultText({ ...item(1, sent), folder: into('stayed') })).toBe(UPLOAD.notPlaced('Invoices'));
    expect(UPLOAD.notPlaced('Invoices')).toContain('top level');
    expect(UPLOAD.notPlaced('Invoices')).toContain('Move to');
    expect(uploadResultText({ ...item(1, { kind: 'sending' }), folder: into('pending') })).toBeNull();
    expect(uploadResultText(item(1, sent))).toBe(UPLOAD.sent);
  });

  it('says it in the log once it is in its folder or stayed, not while it is put there', () => {
    const uploading = uploadingWith([{ ...item(1, sent), folder: into('moving') }]);
    const { rerender } = render(<UploadList uploading={uploading} />);
    const log = screen.getByTestId('my-cloud-upload-log');
    expect(log).toBeEmptyDOMElement();
    expect(screen.getByText(UPLOAD.placing('Invoices'))).toBeInTheDocument();
    rerender(<UploadList uploading={{ ...uploading, uploads: [{ ...item(1, sent), folder: into('moved') }] }} />);
    expect(log).toHaveTextContent(UPLOAD.result('file-1.pdf', UPLOAD.placed('Invoices')));
    rerender(<UploadList uploading={{ ...uploading, uploads: [{ ...item(1, sent), folder: into('stayed') }] }} />);
    expect(log).toHaveTextContent(UPLOAD.result('file-1.pdf', UPLOAD.notPlaced('Invoices')));
  });

  it('says in a folder that what is uploaded or dropped goes into it', () => {
    render(<UploadFiles busy={false} dragging={false} onAdd={vi.fn()} hint={UPLOAD.intoFolder('Invoices')} />);
    expect(screen.getByText('Files you upload or drop here go into Invoices.')).toBeInTheDocument();
  });
});

describe('leaving by a link while files are on their way (#701)', () => {
  let before = '';
  let away: HTMLDivElement;

  beforeEach(() => {
    before = window.location.href;
    window.history.replaceState(null, '', '/brand/cloud');
    away = document.createElement('div');
    document.body.append(away);
  });

  afterEach(() => {
    away.remove();
    window.history.replaceState(null, '', before);
  });

  /** A link to `href` with `attributes`, outside the page's own tree; it shows no page itself. */
  function linkTo(href: string, attributes: Readonly<Record<string, string>> = {}): HTMLAnchorElement {
    const link = document.createElement('a');
    link.setAttribute('href', href);
    for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
    link.textContent = href;
    link.addEventListener('click', (event) => {
      event.preventDefault();
    });
    away.append(link);
    return link;
  }

  /** A click with the main button and no key held, on `target`, with `changes`. */
  const clickOn = (target: EventTarget | null, changes: Partial<LinkClick> = {}): LinkClick => ({
    button: 0,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    defaultPrevented: false,
    target,
    ...changes,
  });

  /** The browser's `confirm`, answering `answer`. */
  function answering(answer: boolean) {
    const ask = vi.fn<(message?: string) => boolean>(() => answer);
    vi.stubGlobal('confirm', ask);
    return ask;
  }

  /**
   * The page with `uploads` on their way, beside two of the dashboard's links, each as Next.js's: it takes the click
   * and shows the page itself, which here only says where it went (`followed`).
   */
  function dashboardWith(uploads: readonly UploadItem[]) {
    const followed: string[] = [];
    const follow = (event: ReactMouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      followed.push(event.currentTarget.pathname);
    };
    const tree = (list: readonly UploadItem[]) => (
      <>
        <nav aria-label="Dashboard">
          <a href="/brand" onClick={follow}>
            Journey
          </a>
          <a href="/brand/coach" target="_blank" onClick={follow}>
            Brand coach
          </a>
        </nav>
        <UploadList uploading={uploadingWith(list)} />
      </>
    );
    const view = render(tree(uploads));
    return {
      followed,
      view,
      show: (list: readonly UploadItem[]) => {
        view.rerender(tree(list));
      },
    };
  }

  const roadmap = () => screen.getByRole('link', { name: 'Journey' });

  it('finds the page of the site a plain click on a link would show, from the link or from inside it', () => {
    const link = linkTo('/brand/coach');
    const icon = document.createElement('span');
    link.append(icon);
    expect(linkAway(clickOn(link), window.location)?.href).toBe(`${window.location.origin}/brand/coach`);
    expect(linkAway(clickOn(icon), window.location)?.pathname).toBe('/brand/coach');
    expect(linkAway(clickOn(linkTo('/brand/cloud?folder=2')), window.location)?.search).toBe('?folder=2');
    expect(linkAway(clickOn(linkTo('/brand', { target: '_self' })), window.location)?.pathname).toBe('/brand');
  });

  it('finds none for a click with a key held, with another button, or taken already: they lose nothing here', () => {
    const link = linkTo('/brand');
    for (const changes of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { altKey: true },
      { button: 1 },
      { defaultPrevented: true },
    ])
      expect(linkAway(clickOn(link, changes), window.location), JSON.stringify(changes)).toBeNull();
  });

  it('finds none for a link to a new tab, a download, another site, this page or a place on it, or no link', () => {
    for (const link of [
      linkTo('/brand', { target: '_blank' }),
      linkTo('/brand', { target: 'other' }),
      linkTo('/brand/report.pdf', { download: '' }),
      linkTo('https://telegram.org/'),
      linkTo('/brand/cloud'),
      linkTo('/brand/cloud#files'),
      linkTo('#main'),
    ])
      expect(linkAway(clickOn(link), window.location), link.outerHTML).toBeNull();
    const words = away.appendChild(document.createElement('span'));
    const anchor = away.appendChild(document.createElement('a'));
    expect(linkAway(clickOn(words), window.location)).toBeNull();
    expect(linkAway(clickOn(anchor), window.location)).toBeNull();
    expect(linkAway(clickOn(null), window.location)).toBeNull();
  });

  it('asks before a link to another page while a file is on its way: Cancel stays, and no link goes', () => {
    const ask = answering(false);
    const { followed } = dashboardWith([item(1, { kind: 'sending' }, 1024), item(2, { kind: 'waiting' })]);
    fireEvent.click(roadmap());
    expect(ask).toHaveBeenCalledOnce();
    expect(ask).toHaveBeenCalledWith(UPLOAD.leave);
    expect(followed).toEqual([]);
    // A plain link, which the browser would follow itself, stays too.
    const plain = away.appendChild(document.createElement('a'));
    plain.setAttribute('href', '/brand/analyses');
    expect(fireEvent.click(plain)).toBe(false);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('follows the link on OK, and the browser doesn’t ask again as the page goes, but would if it stayed on', () => {
    vi.useFakeTimers();
    const ask = answering(true);
    const { followed } = dashboardWith([item(1, { kind: 'waiting' })]);
    fireEvent.click(roadmap());
    expect(ask).toHaveBeenCalledOnce();
    expect(followed).toEqual(['/brand']);
    expect(unloadAsks()).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(unloadAsks()).toBe(true);
  });

  it('lets a click with a key held and a link to a new tab go without asking', () => {
    const ask = answering(false);
    const { followed } = dashboardWith([item(1, { kind: 'sending' })]);
    fireEvent.click(roadmap(), { ctrlKey: true });
    fireEvent.click(roadmap(), { metaKey: true });
    fireEvent.click(roadmap(), { shiftKey: true });
    fireEvent.click(screen.getByRole('link', { name: 'Brand coach' }));
    expect(ask).not.toHaveBeenCalled();
    expect(followed).toEqual(['/brand', '/brand', '/brand', '/brand/coach']);
  });

  it('asks only while a file is sent or waits, and no more once the page is gone', () => {
    const ask = answering(false);
    const dashboard = dashboardWith([item(1, { kind: 'sent', fileId: 9 }), item(2, { kind: 'cancelled' })]);
    fireEvent.click(roadmap());
    expect(ask).not.toHaveBeenCalled();
    dashboard.show([item(3, { kind: 'sending' })]);
    fireEvent.click(roadmap());
    expect(ask).toHaveBeenCalledOnce();
    dashboard.show([item(3, { kind: 'failed', failure: { kind: 'network' } })]);
    fireEvent.click(roadmap());
    expect(ask).toHaveBeenCalledOnce();
    expect(dashboard.followed).toEqual(['/brand', '/brand']);
    dashboard.show([item(4, { kind: 'waiting' })]);
    dashboard.view.unmount();
    fireEvent.click(linkTo('/brand'));
    expect(ask).toHaveBeenCalledOnce();
  });
});
