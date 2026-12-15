'use client';
// Uploading in My Cloud's connected step (#701, ADR-0069 §8): *Upload files* opens the browser's own file picker, and
// the list of files takes files dropped on it, with a visible state while files are dragged over it. Each file on its
// way shows its name, its progress with *Cancel*, and what it came to: sent, refused before a byte was sent (empty,
// over Telegram's limit, a folder), failed (with *Try again* where trying again can help) or cancelled. A polite live
// log says each result. While a file is sent or waits, leaving the page asks first: a reload or a close, and a link to
// another page of the site. While the page lives, in every step, a drop that misses the list is stopped, so the
// browser never opens the file in place of the page, which would end the Telegram connection. Nothing here reaches Xomoni: the files go from the browser to Telegram, through
// `use-my-cloud.ts`, and only their names and sizes are in the page's state.
import { Button, ProgressBar, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { type DragEvent, type Ref, useEffect, useRef, useState } from 'react';
import { useBrandStyles } from '@/modules/brand/ui/brand-page';
import { type UploadItem, uploadPending, uploadPercent, uploadRetryable } from '../client/my-cloud-machine';
import type { UploadPick } from '../client/use-my-cloud';
import { UPLOAD, uploadFailureText, uploadRefusalText } from './my-cloud-content';
import { useWaited } from './use-waited';

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
  },
  hint: { margin: 0, minWidth: 0, color: tokens.colorNeutralForeground2 },
  dropping: { color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold },
  touch: { minHeight: '44px', maxWidth: '100%' },
  uploads: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0 },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', minWidth: 0 },
  // The name on its own line, cut with an ellipsis on screen (whole in its tooltip and for a screen reader); below it,
  // the progress with *Cancel*, or what the file came to.
  item: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    minWidth: 0,
    paddingBlock: tokens.spacingVerticalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  name: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground1,
  },
  line: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalXS,
    minWidth: 0,
  },
  progress: { flexGrow: 1, flexBasis: '8rem', minWidth: 0 },
  amount: { fontVariantNumeric: 'tabular-nums', color: tokens.colorNeutralForeground2, whiteSpace: 'nowrap' },
  note: { margin: 0, flexGrow: 1, flexBasis: '12rem', minWidth: 0, color: tokens.colorNeutralForeground2 },
});

/** One item of a drop, as `dropPicks` reads it: a `DataTransferItem`. */
interface DroppedItem {
  readonly kind: string;
  getAsFile(): File | null;
  /** The item as a file system entry, to tell a folder; missing in a browser that can't say. */
  webkitGetAsEntry?: () => { readonly isDirectory: boolean; readonly name: string } | null;
}

/** What a drop carries, as `dropPicks` reads it: a `DataTransfer`. */
export interface DroppedData {
  readonly items: ArrayLike<DroppedItem>;
  readonly files: ArrayLike<File>;
}

/**
 * The files and folders in a drop, in order. A folder is told by its entry (`webkitGetAsEntry`), as a browser gives a
 * folder as a file too; text, a link or anything else with no file in it gives nothing. Read during the `drop` event
 * itself: the browser empties the drop after it.
 */
export function dropPicks(data: DroppedData): UploadPick[] {
  const items = Array.from(data.items);
  if (items.length === 0) return Array.from(data.files, (file): UploadPick => ({ kind: 'file', file }));
  const picks: UploadPick[] = [];
  for (const item of items) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry?.isDirectory) {
      picks.push({ kind: 'folder', name: entry.name });
      continue;
    }
    const file = item.getAsFile();
    if (file) picks.push({ kind: 'file', file });
  }
  return picks;
}

/** True when a drag carries files (not only text or a link). */
function carriesFiles(data: DataTransfer | null): boolean {
  return data !== null && Array.from(data.types).includes('Files');
}

/** True for text or a link dragged into a text field, which the browser may put there as it always does. */
function textIntoField(event: globalThis.DragEvent): boolean {
  const { target } = event;
  return (
    !carriesFiles(event.dataTransfer) && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
  );
}

/**
 * While the page is mounted, a drag or a drop that nothing on the page took is stopped at the window: the browser
 * would open a dropped file, or follow a dropped link, in place of the page, and with the page go the Telegram
 * connection and any upload. Text dragged into a text field still lands there.
 */
export function useWindowDropGuard(): void {
  useEffect(() => {
    const guard = (event: globalThis.DragEvent) => {
      if (event.defaultPrevented || textIntoField(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', guard);
    window.addEventListener('drop', guard);
    return () => {
      window.removeEventListener('dragover', guard);
      window.removeEventListener('drop', guard);
    };
  }, []);
}

/** What `linkAway` reads of a click: a `MouseEvent`'s button, its keys, its target and whether it was taken already. */
export interface LinkClick {
  readonly button: number;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly defaultPrevented: boolean;
  readonly target: EventTarget | null;
}

/**
 * The page of this site that a click on a link would show in place of this one, or null when the click keeps this
 * page or loses nothing on it: a key held (Ctrl, Cmd or Shift open the link in a new tab or window, Alt downloads it,
 * as Next.js's own links read them), a button other than the main one, a link that opens elsewhere (a `target` other
 * than `_self`) or downloads, a link to another site, which the browser asks about itself as it unloads the page, or
 * a link to this very page or a place on it (`#…`). `here` is the page's address: `window.location`.
 */
export function linkAway(click: LinkClick, here: Pick<Location, 'origin' | 'pathname' | 'search'>): URL | null {
  if (click.defaultPrevented || click.button !== 0) return null;
  if (click.altKey || click.ctrlKey || click.metaKey || click.shiftKey) return null;
  if (!(click.target instanceof Element)) return null;
  const link = click.target.closest('a[href]');
  if (!(link instanceof HTMLAnchorElement)) return null;
  const opens = link.target.toLowerCase();
  if ((opens !== '' && opens !== '_self') || link.hasAttribute('download')) return null;
  let url: URL;
  try {
    url = new URL(link.href);
  } catch {
    return null;
  }
  if (url.origin !== here.origin) return null;
  if (url.pathname === here.pathname && url.search === here.search) return null;
  return url;
}

/** For this long after the person said yes to a link, the browser doesn't ask again if the page unloads for it. */
const AGREED_MS = 1_000;

/**
 * While `pending`, leaving the page asks first, as leaving cancels the files on their way. A reload, a close or an
 * address typed in: the browser's own question (`beforeunload`). A link to another page of the site, which Next.js
 * follows without unloading the page: the page's question (`UPLOAD.leave`), asked in the click's capture phase at the
 * window, before React and Next.js's link see the click. *Cancel* keeps the page and lets the files go on; *OK* lets
 * the link go, and the browser doesn't ask again if the page unloads for it. The browser's Back and Forward buttons
 * can't be asked about.
 */
export function useLeaveGuard(pending: boolean): void {
  useEffect(() => {
    if (!pending) return;
    let agreedAt = Number.NEGATIVE_INFINITY;
    const onUnload = (event: BeforeUnloadEvent) => {
      if (Date.now() - agreedAt < AGREED_MS) return;
      event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (linkAway(event, window.location) === null) return;
      if (window.confirm(UPLOAD.leave)) {
        agreedAt = Date.now();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('click', onClick, true);
    };
  }, [pending]);
}

/** The handlers that make an element a place to drop files on. */
export interface DropZoneHandlers {
  onDragEnter: (event: DragEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragLeave: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
}

/**
 * An element as a place to drop files on: its handlers, and whether files are dragged over it now. `onDrop` gets the
 * files and folders dropped, never an empty list. While `enabled` is false, nothing dropped is taken.
 */
export function useDropZone(
  onDrop: (picks: UploadPick[]) => void,
  enabled: boolean,
): { dragging: boolean; handlers: DropZoneHandlers } {
  const [dragging, setDragging] = useState(false);
  // How deep in the element the drag is: entering a child fires before leaving its parent.
  const depth = useRef(0);

  // A drag that ends anywhere (dropped elsewhere, or Escape) leaves no drop state behind.
  useEffect(() => {
    if (!dragging) return;
    const end = () => {
      depth.current = 0;
      setDragging(false);
    };
    window.addEventListener('dragend', end);
    window.addEventListener('drop', end);
    return () => {
      window.removeEventListener('dragend', end);
      window.removeEventListener('drop', end);
    };
  }, [dragging]);

  const handlers: DropZoneHandlers = {
    onDragEnter: (event) => {
      if (!enabled || !carriesFiles(event.dataTransfer)) return;
      event.preventDefault();
      depth.current += 1;
      setDragging(true);
    },
    onDragOver: (event) => {
      if (!enabled || !carriesFiles(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: () => {
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    },
    onDrop: (event) => {
      // Whatever lands here stays here: a link or text dropped is let go of, never followed.
      event.preventDefault();
      depth.current = 0;
      setDragging(false);
      if (!enabled) return;
      const picks = dropPicks(event.dataTransfer);
      if (picks.length > 0) onDrop(picks);
    },
  };
  return { dragging: dragging && enabled, handlers };
}

/**
 * *Upload files*, with the browser's file picker behind it (several files at once), and the line that says files can
 * be dropped, or, while files are dragged over the list, that they can be let go of. Closing the picker without a file
 * changes nothing; the same file can be chosen again.
 */
export function UploadFiles({
  busy,
  dragging,
  onAdd,
  buttonRef,
  hint = UPLOAD.dropHint,
}: {
  busy: boolean;
  dragging: boolean;
  onAdd: (picks: readonly UploadPick[]) => void;
  buttonRef?: Ref<HTMLButtonElement>;
  /** The line beside the button: that files can be dropped, or, in a folder (#702), that they go into it. */
  hint?: string;
}) {
  const own = useStyles();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={own.bar}>
      <Button
        ref={buttonRef}
        appearance="primary"
        className={own.touch}
        disabledFocusable={busy}
        onClick={() => input.current?.click()}
      >
        {UPLOAD.button}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        tabIndex={-1}
        onChange={(event) => {
          const chosen = Array.from(event.currentTarget.files ?? [], (file): UploadPick => ({ kind: 'file', file }));
          // Emptied, so choosing the same file again is a change too.
          event.currentTarget.value = '';
          if (chosen.length > 0) onAdd(chosen);
        }}
      />
      <p className={mergeClasses(own.hint, dragging && own.dropping)}>{dragging ? UPLOAD.dropping : hint}</p>
    </div>
  );
}

/**
 * What a finished file came to, in words; null while it waits or is sent. A file uploaded in a folder (#702) says
 * whether it is in it, or stayed at the top level.
 */
export function uploadResultText(item: UploadItem): string | null {
  const { status, folder } = item;
  switch (status.kind) {
    case 'waiting':
    case 'sending':
      return null;
    case 'sent':
      if (!folder) return UPLOAD.sent;
      if (folder.placed === 'moved') return UPLOAD.placed(folder.name);
      return folder.placed === 'stayed' ? UPLOAD.notPlaced(folder.name) : UPLOAD.placing(folder.name);
    case 'refused':
      return uploadRefusalText(status.refusal);
    case 'failed':
      return uploadFailureText(status.failure);
    case 'cancelled':
      return UPLOAD.cancelled;
  }
}

/** *Try again* on a file that broke off at once; after the wait Telegram asked for, when it asked. */
function RetryUpload({
  item,
  waitSeconds,
  busy,
  onRetry,
}: {
  item: UploadItem;
  waitSeconds: number | null;
  busy: boolean;
  onRetry: () => void;
}) {
  const own = useStyles();
  const waited = useWaited(waitSeconds);
  return (
    <Button
      className={own.touch}
      aria-label={UPLOAD.retryLabel(item.name)}
      disabledFocusable={busy || !waited}
      onClick={onRetry}
    >
      {UPLOAD.retry}
    </Button>
  );
}

/**
 * One file on its way: its name, then its progress and *Cancel* while it waits or is sent, or what it came to, with
 * *Try again* where that can help. A button pressed here that goes with the state it belonged to leaves the focus on
 * the row, never lost from the page.
 */
function UploadRow({
  item,
  busy,
  onCancel,
  onRetry,
}: {
  item: UploadItem;
  busy: boolean;
  onCancel: (id: number) => void;
  onRetry: (id: number) => void;
}) {
  const own = useStyles();
  const row = useRef<HTMLLIElement>(null);
  const pressed = useRef(false);
  const { id, name, status } = item;

  useEffect(() => {
    const element = row.current;
    if (!pressed.current || !element) return;
    pressed.current = false;
    const focused = document.activeElement;
    if (focused === null || focused === document.body) element.focus();
  }, [status.kind]);

  const cancel = (
    <Button
      className={own.touch}
      aria-label={UPLOAD.cancelLabel(name)}
      disabledFocusable={busy}
      onClick={() => {
        pressed.current = true;
        onCancel(id);
      }}
    >
      {UPLOAD.cancel}
    </Button>
  );
  const result = uploadResultText(item);
  return (
    <li ref={row} tabIndex={-1} className={own.item} data-upload-status={status.kind}>
      <span className={own.name} dir="auto" title={name}>
        {name}
      </span>
      {status.kind === 'waiting' && (
        <div className={own.line}>
          <span className={own.amount}>{UPLOAD.waiting}</span>
          {cancel}
        </div>
      )}
      {status.kind === 'sending' && (
        <div className={own.line}>
          <ProgressBar
            className={own.progress}
            thickness="large"
            max={100}
            value={uploadPercent(item)}
            aria-label={UPLOAD.sending(name)}
            aria-valuetext={UPLOAD.progress(item.sent, item.size)}
          />
          <span className={own.amount} aria-hidden>
            {UPLOAD.progress(item.sent, item.size)}
          </span>
          {cancel}
        </div>
      )}
      {result !== null && (
        <div className={own.line}>
          <p className={own.note}>{result}</p>
          {status.kind === 'failed' && uploadRetryable(status.failure) && (
            <RetryUpload
              item={item}
              waitSeconds={status.failure.kind === 'flood' ? status.failure.waitSeconds : null}
              busy={busy}
              onRetry={() => {
                pressed.current = true;
                onRetry(id);
              }}
            />
          )}
        </div>
      )}
    </li>
  );
}

/** What the list needs to upload files: the files on their way, and what the person can do with them. */
export interface FileUploading {
  /** The files chosen or dropped, in that order, each with where it is. */
  readonly uploads: readonly UploadItem[];
  /** True while the page disconnects: nothing can be uploaded. */
  readonly busy: boolean;
  /** Files chosen with *Upload files*, or dropped on the list. */
  readonly onAdd: (picks: readonly UploadPick[]) => void;
  /** *Cancel* on a file waiting or being sent. */
  readonly onCancel: (id: number) => void;
  /** *Try again* on a file that broke off or that Telegram asked to wait for. */
  readonly onRetry: (id: number) => void;
  /** *Clear finished*. */
  readonly onClear: () => void;
}

/**
 * The files on their way, in the order they were chosen, with *Clear finished* once one is done, and the live log
 * that says each result; while a file waits or is sent, leaving the page asks first. `onCleared` runs after *Clear
 * finished*, whose button goes with the files it cleared.
 */
export function UploadList({ uploading, onCleared }: { uploading: FileUploading; onCleared?: () => void }) {
  const s = useBrandStyles();
  const own = useStyles();
  const { uploads, busy, onCancel, onRetry, onClear } = uploading;
  const finished = uploads.some((item) => !uploadPending(item));
  useLeaveGuard(uploads.some(uploadPending));

  return (
    <>
      {uploads.length > 0 && (
        <div className={own.uploads}>
          <ul className={own.list} aria-label={UPLOAD.list}>
            {uploads.map((item) => (
              <UploadRow key={item.id} item={item} busy={busy} onCancel={onCancel} onRetry={onRetry} />
            ))}
          </ul>
          {finished && (
            <div className={s.row}>
              <Button
                className={own.touch}
                disabledFocusable={busy}
                onClick={() => {
                  onClear();
                  onCleared?.();
                }}
              >
                {UPLOAD.clear}
              </Button>
            </div>
          )}
        </div>
      )}
      <div role="log" aria-live="polite" className={s.visuallyHidden} data-testid="my-cloud-upload-log">
        {uploads.map((item) => {
          // A file put in a folder is said once it is there, or stayed at the top level.
          const placing = item.folder?.placed === 'pending' || item.folder?.placed === 'moving';
          const result = placing ? null : uploadResultText(item);
          return result === null ? null : (
            <p key={`${String(item.id)}-${String(item.tries)}`}>{UPLOAD.result(item.name, result)}</p>
          );
        })}
      </div>
    </>
  );
}
