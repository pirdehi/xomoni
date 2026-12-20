// @vitest-environment happy-dom
// Cloud's viewer (#700): each kind shown in its own element, from a Blob of the preview's type alone (never the
// file's own type, which here always says HTML), an SVG only as a picture, HTML shown as its text, the object URLs
// revoked when the viewer goes, and where the file was saved.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Viewing } from '../client/my-cloud-machine';
import { type Preview, TEXT_PREVIEW_MAX } from '../domain/saving';
import { FileViewer, previewText, savedLine } from './file-viewer';
import { VIEWER } from './my-cloud-content';

/** A file opened as `name`, whose own type claims HTML, shown with `preview`. */
function viewingOf(
  name: string,
  preview: Preview,
  body: BlobPart = 'bytes',
  more: Partial<Viewing['opened']> = {},
): Viewing {
  return {
    id: 3,
    title: name,
    opened: {
      name,
      file: new File([body], name, { type: 'text/html' }),
      where: 'memori',
      folderRefused: false,
      fromCopy: false,
      empty: false,
      preview,
      ...more,
    },
  };
}

let made: Blob[] = [];
const createObjectURL = vi.fn((blob: Blob) => {
  made.push(blob);
  return `blob:https://xomoni.test/${String(made.length)}`;
});
const revokeObjectURL = vi.fn();

beforeEach(() => {
  made = [];
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const dialog = () => screen.findByRole('dialog');

describe('the viewer of an opened file (#700)', () => {
  it('shows a picture as an image once decoded, from a Blob of the picture’s type, not the file’s', async () => {
    render(<FileViewer viewing={viewingOf('Holiday.png', { kind: 'image', type: 'image/png' })} onClose={vi.fn()} />);
    const image = await within(await dialog()).findByRole('img', { name: 'Holiday.png' });
    expect(image.tagName).toBe('IMG');
    expect(image).toHaveAttribute('src', 'blob:https://xomoni.test/1');
    expect(made.map((blob) => blob.type)).toEqual(['image/png']);
  });

  it('says so when the browser can’t decode a picture, and shows no image', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockRejectedValueOnce(new DOMException('bad', 'EncodingError'));
    const { rerender } = render(
      <FileViewer viewing={viewingOf('Broken.jpg', { kind: 'image', type: 'image/jpeg' })} onClose={vi.fn()} />,
    );
    const shown = await dialog();
    expect(await within(shown).findByText(VIEWER.badPicture)).toBeInTheDocument();
    expect(within(shown).queryByRole('img')).not.toBeInTheDocument();
    expect(within(shown).getByText(VIEWER.saved('Broken.jpg'))).toBeInTheDocument();
    rerender(<FileViewer viewing={null} onClose={vi.fn()} />);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:https://xomoni.test/1'));
  });

  it('shows an SVG only as an image, so its script can’t run', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>window.__pwned = true</script></svg>';
    const { container } = render(
      <FileViewer viewing={viewingOf('logo.svg', { kind: 'image', type: 'image/svg+xml' }, svg)} onClose={vi.fn()} />,
    );
    const image = await within(await dialog()).findByRole('img', { name: 'logo.svg' });
    expect(image.tagName).toBe('IMG');
    expect(made.map((blob) => blob.type)).toEqual(['image/svg+xml']);
    expect(document.querySelector('iframe, object, embed, svg script')).toBeNull();
    expect(container.ownerDocument.body.innerHTML).not.toContain('__pwned');
  });

  it('shows a PDF in a titled frame, from a Blob typed as a PDF', async () => {
    render(<FileViewer viewing={viewingOf('Plan.pdf', { kind: 'pdf', type: 'application/pdf' })} onClose={vi.fn()} />);
    const frame = within(await dialog()).getByTitle(VIEWER.pdf('Plan.pdf'));
    expect(frame.tagName).toBe('IFRAME');
    expect(frame).toHaveAttribute('src', 'blob:https://xomoni.test/1');
    expect(made.map((blob) => blob.type)).toEqual(['application/pdf']);
  });

  it('plays a video and a sound with their controls', async () => {
    const video = render(
      <FileViewer viewing={viewingOf('Clip.mp4', { kind: 'video', type: 'video/mp4' })} onClose={vi.fn()} />,
    );
    const player = (await dialog()).querySelector('video');
    expect(player).toHaveAttribute('controls');
    expect(player).toHaveAttribute('aria-label', 'Clip.mp4');
    video.unmount();
    render(<FileViewer viewing={viewingOf('Song.mp3', { kind: 'audio', type: 'audio/mpeg' })} onClose={vi.fn()} />);
    const sound = (await dialog()).querySelector('audio');
    expect(sound).toHaveAttribute('controls');
    expect(made.map((blob) => blob.type)).toEqual(['video/mp4', 'audio/mpeg']);
  });

  it('shows HTML as its text: nothing in it becomes an element, and it reads in its own direction', async () => {
    const html = '<h1>Hi</h1><img src=x onerror="window.__pwned = true"><script>window.__pwned = true</script>';
    render(
      <FileViewer
        viewing={viewingOf('page.html', { kind: 'text', type: 'text/plain;charset=utf-8' }, html)}
        onClose={vi.fn()}
      />,
    );
    const text = await within(await dialog()).findByText(html);
    expect(text.tagName).toBe('PRE');
    expect(text).toHaveAttribute('dir', 'auto');
    expect(text).toHaveAttribute('tabindex', '0');
    expect(document.querySelector('h1, img[src="x"], dialog script')).toBeNull();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('shows only the first part of a long text, and says so', async () => {
    const long = 'a'.repeat(TEXT_PREVIEW_MAX + 10);
    render(
      <FileViewer
        viewing={viewingOf('log.txt', { kind: 'text', type: 'text/plain;charset=utf-8' }, long)}
        onClose={vi.fn()}
      />,
    );
    const shown = await within(await dialog()).findByText(VIEWER.textCut);
    expect(shown).toBeInTheDocument();
    expect(document.querySelector('pre')?.textContent).toHaveLength(TEXT_PREVIEW_MAX);
  });

  it('revokes its object URL when it closes', async () => {
    const { rerender } = render(
      <FileViewer viewing={viewingOf('Holiday.png', { kind: 'image', type: 'image/png' })} onClose={vi.fn()} />,
    );
    await within(await dialog()).findByRole('img', { name: 'Holiday.png' });
    expect(revokeObjectURL).not.toHaveBeenCalled();
    rerender(<FileViewer viewing={null} onClose={vi.fn()} />);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:https://xomoni.test/1'));
  });

  it('says where the file is, and closes with Close or Escape', async () => {
    const onClose = vi.fn();
    render(<FileViewer viewing={viewingOf('Plan.pdf', { kind: 'pdf', type: 'application/pdf' })} onClose={onClose} />);
    const shown = await dialog();
    expect(within(shown).getByText(VIEWER.saved('Plan.pdf'))).toBeInTheDocument();
    await userEvent.click(within(shown).getByRole('button', { name: VIEWER.close }));
    fireEvent.keyDown(shown, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('says why a kind of file the browser won’t put in a folder was downloaded instead (#731)', async () => {
    const text: Preview = { kind: 'text', type: 'text/plain;charset=utf-8' };
    const refused = viewingOf('settings.ini', text, '[general]', { where: 'download', folderRefused: true });
    render(<FileViewer viewing={refused} onClose={vi.fn()} />);
    const shown = await dialog();
    expect(within(shown).getByText(VIEWER.downloaded('settings.ini'))).toBeInTheDocument();
    expect(within(shown).getByText(VIEWER.folderRefused)).toBeInTheDocument();
    expect(VIEWER.folderRefused).toBe(
      'Your browser doesn’t let websites put this kind of file in a folder, so it was downloaded instead.',
    );
  });

  it('says nothing of a refusal for a file downloaded in a browser without a folder', async () => {
    const text: Preview = { kind: 'text', type: 'text/plain;charset=utf-8' };
    render(<FileViewer viewing={viewingOf('a.txt', text, 'x', { where: 'download' })} onClose={vi.fn()} />);
    const shown = await dialog();
    expect(within(shown).getByText(VIEWER.downloaded('a.txt'))).toBeInTheDocument();
    expect(within(shown).queryByText(VIEWER.folderRefused)).not.toBeInTheDocument();
  });

  it('shows nothing when no file is open', () => {
    render(<FileViewer viewing={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('where a shown file is (#700)', () => {
  it('says saved to memori, opened from memori, or downloaded', () => {
    const pdf: Preview = { kind: 'pdf', type: 'application/pdf' };
    expect(savedLine(viewingOf('a.pdf', pdf).opened)).toBe('Saved to memori/a.pdf');
    expect(savedLine(viewingOf('a.pdf', pdf, 'x', { fromCopy: true }).opened)).toBe('Opened from memori/a.pdf');
    expect(savedLine(viewingOf('a.pdf', pdf, 'x', { where: 'download' }).opened)).toBe('Downloaded as a.pdf');
  });
});

describe('a text preview (#700)', () => {
  it('reads the whole of a short file, and leaves out a character cut at the end of a long one', async () => {
    expect(await previewText(new Blob(['سلام، world']))).toBe('سلام، world');
    // "é" is two bytes: cut between them at the limit, it is left out rather than shown broken.
    const long = new Blob(['a'.repeat(TEXT_PREVIEW_MAX - 1), 'é', 'tail']);
    const read = await previewText(long);
    expect(read).toBe('a'.repeat(TEXT_PREVIEW_MAX - 1));
    expect(read).not.toContain('�');
  });
});
