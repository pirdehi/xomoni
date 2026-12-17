'use client';
// The viewer of an opened file (#700, ADR-0069 §7): a dialog titled with the file's name, the file shown as a picture,
// a PDF, a video, a sound or plain text, and where it was saved. The bytes are never shown as a page: they go into a
// new Blob whose type is `previewOf`'s, by the name (never the file's own type, nor Telegram's), and only into the
// element for their kind. A picture, an SVG too, is only ever an image, where it can't run script, shown once the
// browser has decoded it; text is read and shown as text, whatever it holds. The object URLs live as long as their
// element and are revoked with it; none is ever opened in a window.
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import Image from 'next/image';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useBrandStyles } from '@/modules/brand/ui/brand-page';
import type { Viewing } from '../client/my-cloud-machine';
import { TEXT_PREVIEW_MAX } from '../domain/saving';
import { VIEWER } from './my-cloud-content';

const useStyles = makeStyles({
  // As wide as the file needs on a computer, the whole width less a margin on a phone.
  surface: { width: 'min(960px, calc(100vw - 32px))', maxWidth: 'none', boxSizing: 'border-box' },
  title: { overflowWrap: 'anywhere' },
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0 },
  // The picture's own size, made smaller to fit, never larger; its proportions kept.
  image: {
    display: 'block',
    width: 'auto',
    height: 'auto',
    maxWidth: '100%',
    maxHeight: '65vh',
    marginInline: 'auto',
    objectFit: 'contain',
  },
  frame: {
    display: 'block',
    width: '100%',
    height: 'min(65vh, 900px)',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    boxSizing: 'border-box',
  },
  video: { display: 'block', width: '100%', maxHeight: '65vh' },
  audio: { display: 'block', width: '100%' },
  text: {
    margin: 0,
    maxHeight: '60vh',
    overflow: 'auto',
    padding: tokens.spacingHorizontalM,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
});

/** An element whose `src` the viewer sets: a frame, a video or a sound. */
type SourceElement = HTMLIFrameElement | HTMLVideoElement | HTMLAudioElement;

/**
 * A ref for an element that shows `blob`: once the element is there, its `src` is an object URL of `blob`, revoked
 * (and the `src` removed) when the element goes or the blob changes.
 */
function useBlobSource<T extends SourceElement>(blob: Blob): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const url = URL.createObjectURL(blob);
    element.src = url;
    return () => {
      element.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  return ref;
}

/** A picture the browser has decoded: its object URL and size; or `failed` when it can't decode it. */
type Decoded = { url: string; width: number; height: number } | 'failed';

/**
 * `blob` decoded as a picture: null while the browser decodes it, then its object URL and size, or `failed`. The URL
 * is revoked when the picture goes or the blob changes.
 */
function useDecodedPicture(blob: Blob): Decoded | null {
  const [decoded, setDecoded] = useState<{ blob: Blob; picture: Decoded } | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    const image = new window.Image();
    let live = true;
    image.src = url;
    image.decode().then(
      () => {
        if (live) setDecoded({ blob, picture: { url, width: image.naturalWidth, height: image.naturalHeight } });
      },
      () => {
        if (live) setDecoded({ blob, picture: 'failed' });
      },
    );
    return () => {
      live = false;
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  return decoded?.blob === blob ? decoded.picture : null;
}

function Picture({ blob, title }: { blob: Blob; title: string }) {
  const s = useBrandStyles();
  const own = useStyles();
  const picture = useDecodedPicture(blob);
  if (picture === null) return <Spinner size="small" label={VIEWER.reading} />;
  if (picture === 'failed') return <p className={s.muted}>{VIEWER.badPicture}</p>;
  // A `blob:` source: Next.js shows it as it is, with nothing sent to its image optimizer.
  return <Image src={picture.url} alt={title} width={picture.width} height={picture.height} className={own.image} />;
}

function Pdf({ blob, title }: { blob: Blob; title: string }) {
  const own = useStyles();
  const ref = useBlobSource<HTMLIFrameElement>(blob);
  return <iframe ref={ref} title={VIEWER.pdf(title)} className={own.frame} />;
}

function Video({ blob, title }: { blob: Blob; title: string }) {
  const own = useStyles();
  const ref = useBlobSource<HTMLVideoElement>(blob);
  return <video ref={ref} controls preload="metadata" aria-label={title} className={own.video} />;
}

function Sound({ blob, title }: { blob: Blob; title: string }) {
  const own = useStyles();
  const ref = useBlobSource<HTMLAudioElement>(blob);
  return <audio ref={ref} controls preload="metadata" aria-label={title} className={own.audio} />;
}

/** The first `TEXT_PREVIEW_MAX` bytes of `blob`, read as UTF-8 text; a character cut at the end is left out. */
export async function previewText(blob: Blob): Promise<string> {
  const buffer = await blob.slice(0, TEXT_PREVIEW_MAX).arrayBuffer();
  return new TextDecoder('utf-8').decode(buffer, { stream: blob.size > TEXT_PREVIEW_MAX });
}

/** A text file as text: never parsed, never a page, in its own direction. */
function Text({ blob, title }: { blob: Blob; title: string }) {
  const s = useBrandStyles();
  const own = useStyles();
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void previewText(blob).then((read) => {
      if (live) setText(read);
    });
    return () => {
      live = false;
    };
  }, [blob]);

  if (text === null) return <Spinner size="small" label={VIEWER.reading} />;
  return (
    <>
      {/* Focusable, so a keyboard can scroll it. */}
      <pre className={own.text} dir="auto" tabIndex={0} aria-label={title}>
        {text}
      </pre>
      {blob.size > TEXT_PREVIEW_MAX && <p className={s.muted}>{VIEWER.textCut}</p>}
    </>
  );
}

/** The opened file shown as its kind, from a Blob of the preview's own type. */
function Media({ viewing }: { viewing: Viewing }) {
  const { opened, title } = viewing;
  const { preview, file } = opened;
  // Never `file.type`: only the type `previewOf` gave, by the name.
  const blob = useMemo(() => new Blob([file], { type: preview.type }), [file, preview.type]);
  switch (preview.kind) {
    case 'image':
      return <Picture blob={blob} title={title} />;
    case 'pdf':
      return <Pdf blob={blob} title={title} />;
    case 'video':
      return <Video blob={blob} title={title} />;
    case 'audio':
      return <Sound blob={blob} title={title} />;
    case 'text':
      return <Text blob={blob} title={title} />;
  }
}

/** Where the shown file is: saved to `memori` now, there already, or downloaded. */
export function savedLine(opened: Viewing['opened']): string {
  if (opened.where === 'download') return VIEWER.downloaded(opened.name);
  return opened.fromCopy ? VIEWER.fromCopy(opened.name) : VIEWER.saved(opened.name);
}

/**
 * The viewer of `viewing`, a modal dialog: it takes the focus, and Escape or *Close* close it (`onClose`). Nothing
 * when no file is shown. The page returns the focus to the file's *Open*. Under the file it says where the file is
 * (`savedLine`) and, for a kind of file the browser won't put in a folder (#731), why it was downloaded instead.
 */
export function FileViewer({ viewing, onClose }: { viewing: Viewing | null; onClose: () => void }) {
  const s = useBrandStyles();
  const own = useStyles();
  if (!viewing) return null;
  return (
    <Dialog
      open
      onOpenChange={(_, data) => {
        if (!data.open) onClose();
      }}
    >
      <DialogSurface className={own.surface}>
        <DialogBody>
          <DialogTitle className={own.title}>
            <span dir="auto">{viewing.title}</span>
          </DialogTitle>
          <DialogContent className={own.content}>
            <Media key={viewing.id} viewing={viewing} />
            <p className={s.muted}>{savedLine(viewing.opened)}</p>
            {viewing.opened.folderRefused && <p className={s.muted}>{VIEWER.folderRefused}</p>}
          </DialogContent>
          <DialogActions>
            <Button appearance="primary" onClick={onClose}>
              {VIEWER.close}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
