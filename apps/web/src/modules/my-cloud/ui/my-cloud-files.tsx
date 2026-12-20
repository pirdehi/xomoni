'use client';
// The files in the person's Saved Messages, in Cloud's connected step (#699, ADR-0069 §2): a labelled list, newest
// first, each file with an icon for its kind (named for screen readers), its name as plain text (cut with an ellipsis
// on screen, whole for a screen reader and in its tooltip, in its own direction so a Persian name reads right to left),
// its size and its date in the person's locale. More come as the end of the list scrolls into view, or with
// *Show more* for a keyboard. Each file has *Open* (#700): it is saved to the `memori` folder with its progress and
// *Cancel*, then shown in the viewer, or its row says where it was saved, or why it didn't open; the line above the
// list says which folder files go to. Above the list, *Upload files* (#701, `my-cloud-uploads.tsx`) and the files on
// their way; the whole list takes files dropped on it. With the person's folders (#702, `my-cloud-folders.tsx`), the
// top level lists the folders above the files that are in none, and each file has *Move to*; inside a folder, its
// files are listed, and files uploaded there go into it. Nothing here is fetched from or sent to Xomoni: the files
// come from the page's state.
import { Button, ProgressBar, Spinner, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import {
  CodeRegular,
  DocumentOnePageRegular,
  DocumentPdfRegular,
  DocumentRegular,
  DocumentTableRegular,
  DocumentTextRegular,
  FolderRegular,
  FolderZipRegular,
  ImageRegular,
  MusicNote2Regular,
  SlideTextRegular,
  VideoRegular,
} from '@fluentui/react-icons';
import { type ComponentType, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useBrandStyles } from '@/modules/brand/ui/brand-page';
import {
  type FileProblem,
  type FilesProblem,
  type FilesState,
  type MemoriView,
  type OpenNote,
  type OpenState,
  type Saving,
  canReadMore,
  folderById,
  folderFiles,
  savingPercent,
  topLevelFiles,
} from '../client/my-cloud-machine';
import { type CloudFile, type FileKind, formatSize } from '../domain/files';
import { FileViewer } from './file-viewer';
import { FILES, FILE_KIND_LABELS, FOLDERS, MEMORI, OPEN, UPLOAD, openProblemText } from './my-cloud-content';
import {
  type FolderBrowsing,
  FolderSection,
  FolderTrail,
  MoveNote,
  MoveTo,
  folderStatusText,
} from './my-cloud-folders';
import { type FileUploading, UploadFiles, UploadList, useDropZone } from './my-cloud-uploads';
import { useWaited } from './use-waited';

const useStyles = makeStyles({
  region: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0 },
  // Files dragged over the list: it says it takes them.
  dropping: {
    outline: `${tokens.strokeWidthThick} dashed ${tokens.colorBrandStroke1}`,
    outlineOffset: tokens.spacingHorizontalS,
    backgroundColor: tokens.colorBrandBackground2,
  },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' },
  // The icon, the name with its size and date, and *Open* (and *Move to*); below them, what opening it says.
  item: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
    minHeight: '44px',
    paddingBlock: tokens.spacingVerticalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  extra: {
    gridColumn: '2 / -1',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  progress: { flexGrow: 1, flexBasis: '8rem', minWidth: 0 },
  percent: { fontVariantNumeric: 'tabular-nums', color: tokens.colorNeutralForeground2 },
  note: { margin: 0, flexBasis: '100%', color: tokens.colorNeutralForeground2, overflowWrap: 'anywhere' },
  memori: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
  },
  memoriText: { margin: 0, display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, minWidth: 0 },
  memoriIcon: { flexShrink: 0, fontSize: '20px', color: tokens.colorBrandForeground1 },
  icon: { display: 'inline-flex', color: tokens.colorBrandForeground1, fontSize: '24px' },
  // The name beside its size and date where they fit, the size and date on a line of their own below it where they
  // don't (a phone): one wrapping line, so no width needs a media query.
  body: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    minWidth: 0,
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXXS,
  },
  name: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '12rem',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground1,
  },
  meta: {
    display: 'flex',
    flexShrink: 0,
    gap: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  touch: { minHeight: '44px' },
  // *Open* and *Move to*: beside the name where they fit, on a line of their own under it on a phone.
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: tokens.spacingHorizontalS,
    '@media (max-width: 479.98px)': { gridColumn: '2 / -1', justifyContent: 'flex-start' },
  },
  heading: { ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` } },
  sentinel: { height: '1px' },
});

/** The icon of each kind of file. */
const KIND_ICONS: Readonly<Record<FileKind, ComponentType>> = {
  picture: ImageRegular,
  video: VideoRegular,
  audio: MusicNote2Regular,
  pdf: DocumentPdfRegular,
  document: DocumentTextRegular,
  spreadsheet: DocumentTableRegular,
  presentation: SlideTextRegular,
  archive: FolderZipRegular,
  code: CodeRegular,
  text: DocumentOnePageRegular,
  other: DocumentRegular,
};

/** A file's date in the person's locale, short (`Dec 14, 2026`); the empty string for a date that isn't one. */
export function fileDate(iso: string, locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}

/** What the rows need to open their files: where opening is, and what the person can do. */
export interface FileOpening {
  /** Opening in the connected step: the folder, the file being saved, the last note and the viewer. */
  readonly open: OpenState;
  /** True while the page disconnects: nothing can be opened. */
  readonly busy: boolean;
  /** *Open*, or *Choose folder* with `chooseFolder`: called straight from the click. */
  readonly onOpen: (file: CloudFile, options?: { chooseFolder?: boolean }) => void;
  /** *Cancel* on the file being saved. */
  readonly onCancel: () => void;
  /** Closes the viewer. */
  readonly onCloseViewer: () => void;
  /** *Change folder*. */
  readonly onChangeFolder: () => void;
  /** *Allow access to your memori folder*. */
  readonly onAllowFolder: () => void;
}

/** The progress of the file being saved, and *Cancel*. */
function SavingProgress({ saving, onCancel }: { saving: Saving; onCancel: () => void }) {
  const own = useStyles();
  const percent = savingPercent(saving);
  return (
    <div className={own.extra}>
      <ProgressBar
        className={own.progress}
        thickness="large"
        max={100}
        value={percent ?? undefined}
        aria-label={OPEN.saving(saving.title)}
        aria-valuetext={percent === null ? undefined : `${String(percent)}%`}
      />
      {percent !== null && (
        <span className={own.percent} aria-hidden>
          {percent}%
        </span>
      )}
      <Button className={own.touch} onClick={onCancel}>
        {OPEN.cancel}
      </Button>
    </div>
  );
}

/**
 * What a row says once its file is saved but not shown: where it went, whether it is empty, and, for a kind of file
 * the browser won't put in a folder (#731), why it was downloaded instead.
 */
export function savedNoteText(note: Extract<OpenNote, { kind: 'saved' }>): string {
  if (note.folderRefused) {
    return note.empty ? OPEN.emptyRefusedDownloaded(note.name) : OPEN.refusedDownloaded(note.name);
  }
  if (note.where === 'download') return note.empty ? OPEN.emptyDownloaded(note.name) : OPEN.downloaded(note.name);
  if (note.empty) return OPEN.emptySaved(note.name);
  return note.fromCopy ? OPEN.found(note.name) : OPEN.saved(note.name);
}

/** Why a row's file didn't open, and what the person can do: try again (after Telegram's wait), or choose a folder. */
function ProblemNote({
  problem,
  onRetry,
  onChoose,
}: {
  problem: FileProblem;
  onRetry: () => void;
  onChoose: () => void;
}) {
  const own = useStyles();
  const waited = useWaited(problem.kind === 'flood' ? problem.waitSeconds : null);
  const retry = problem.kind === 'network' || problem.kind === 'folder-failed' || problem.kind === 'flood';
  const choose = problem.kind === 'folder-denied' || problem.kind === 'no-folder';
  return (
    <div className={own.extra}>
      <p role="alert" className={own.note}>
        {openProblemText(problem)}
      </p>
      {retry && (
        <Button className={own.touch} onClick={onRetry} disabledFocusable={!waited}>
          {OPEN.retry}
        </Button>
      )}
      {choose && (
        <Button className={own.touch} onClick={onChoose}>
          {OPEN.chooseFolder}
        </Button>
      )}
    </div>
  );
}

/**
 * One file: its kind's icon (an image named by the kind), its name, its size and its date, *Open*, and *Move to* with
 * the person's folders; while it is saved, its progress and *Cancel*; after, what its row says. `keepButton` keeps
 * *Open*, where the focus returns after the viewer.
 */
function FileRow({
  file,
  opening,
  browsing,
  keepButton,
}: {
  file: CloudFile;
  opening: FileOpening;
  browsing: FolderBrowsing | null;
  keepButton: (id: number, button: HTMLButtonElement | null) => void;
}) {
  const own = useStyles();
  const Icon = KIND_ICONS[file.kind];
  const buttonRef = useCallback(
    (button: HTMLButtonElement | null) => keepButton(file.id, button),
    [keepButton, file.id],
  );
  const { open, busy, onOpen, onCancel } = opening;
  const saving = open.saving?.id === file.id ? open.saving : null;
  const note = open.note?.id === file.id ? open.note : null;
  // One file at a time, and only once the browser said which folder it has.
  const waiting = busy || open.memori.kind === 'checking' || open.saving !== null || open.viewing !== null;
  return (
    <li className={own.item} data-file-kind={file.kind}>
      <span role="img" aria-label={FILE_KIND_LABELS[file.kind]} className={own.icon}>
        <Icon />
      </span>
      <span className={own.body}>
        <span className={own.name} dir="auto" title={file.name}>
          {file.name}
        </span>
        <span className={own.meta}>
          <span>{formatSize(file.size)}</span>
          <time dateTime={file.date}>{fileDate(file.date)}</time>
        </span>
      </span>
      <span className={own.actions}>
        <Button
          ref={buttonRef}
          className={own.touch}
          aria-label={OPEN.label(file.name)}
          disabledFocusable={waiting}
          onClick={() => onOpen(file)}
        >
          {OPEN.open}
        </Button>
        {browsing && <MoveTo file={file} browsing={browsing} />}
      </span>
      {browsing && <MoveNote file={file} browsing={browsing} />}
      {saving && <SavingProgress saving={saving} onCancel={onCancel} />}
      {note?.kind === 'saved' && (
        <div className={own.extra}>
          <p role="status" className={own.note}>
            {savedNoteText(note)}
          </p>
        </div>
      )}
      {note?.kind === 'problem' && (
        <ProblemNote
          problem={note.problem}
          onRetry={() => onOpen(file)}
          onChoose={() => onOpen(file, { chooseFolder: true })}
        />
      )}
    </li>
  );
}

/** Where opened files go in this browser, and the folder's own actions: *Change folder*, *Allow access*. */
export function MemoriLine({
  memori,
  disabled,
  onChange,
  onAllow,
}: {
  memori: MemoriView;
  disabled: boolean;
  onChange: () => void;
  onAllow: () => void;
}) {
  const own = useStyles();
  const text = (words: string) => (
    <p className={own.memoriText}>
      <FolderRegular className={own.memoriIcon} aria-hidden />
      <span>{words}</span>
    </p>
  );
  switch (memori.kind) {
    case 'checking':
      return <div className={own.memori}>{text(MEMORI.checking)}</div>;
    case 'unsupported':
      return <div className={own.memori}>{text(MEMORI.unsupported)}</div>;
    case 'none':
      return <div className={own.memori}>{text(MEMORI.none)}</div>;
    case 'needs-permission':
      return (
        <div className={own.memori}>
          {text(MEMORI.needsPermission)}
          <Button className={own.touch} onClick={onAllow} disabledFocusable={disabled}>
            {MEMORI.allow}
          </Button>
        </div>
      );
    case 'ready':
      return (
        <div className={own.memori}>
          {text(MEMORI.ready(memori.name))}
          <Button className={own.touch} onClick={onChange} disabledFocusable={disabled}>
            {MEMORI.change}
          </Button>
        </div>
      );
  }
}

/** *Try again* after a failed read: at once after a network failure, after the wait Telegram asked for otherwise. */
function Retry({ problem, onRetry }: { problem: FilesProblem; onRetry: () => void }) {
  const s = useBrandStyles();
  const own = useStyles();
  const [waited, setWaited] = useState(problem.kind !== 'flood');

  useEffect(() => {
    if (problem.kind !== 'flood') return;
    const timer = window.setTimeout(() => setWaited(true), problem.waitSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [problem]);

  return (
    <div className={s.stack}>
      <p role="alert" className={s.text}>
        {problem.kind === 'flood' ? FILES.flood(problem.waitSeconds) : FILES.network}
      </p>
      {problem.kind === 'flood' && waited && (
        <p role="status" className={s.muted}>
          {FILES.floodOver}
        </p>
      )}
      <div className={s.row}>
        <Button className={own.touch} onClick={onRetry} disabledFocusable={!waited}>
          {FILES.retry}
        </Button>
      </div>
    </div>
  );
}

/**
 * The person's files as read so far (`files`), with what comes next: reading, *Show more*, the end, the empty list, or
 * why a read failed. `onMore` reads the next page, or the same one again after a failure; `onEndInView`, the end of the
 * list scrolled into view (else `onMore`). `opening` opens them: the `memori` line above the list, each row's *Open*,
 * and the viewer. `uploading` sends files to them: *Upload files*, the files on their way, and the list as a place to
 * drop files on. `browsing` brings the person's folders (#702): the folders above the files at the top level, which
 * shows only the files in none, the open folder's files with the way back, *Move to* on each file, and a polite live
 * region that says each change.
 */
export function CloudFiles({
  files,
  onMore,
  onEndInView,
  opening,
  uploading,
  browsing = null,
}: {
  files: FilesState;
  onMore: () => void;
  onEndInView?: () => void;
  opening: FileOpening;
  uploading: FileUploading;
  browsing?: FolderBrowsing | null;
}) {
  const s = useBrandStyles();
  const own = useStyles();
  const headingId = useId();
  const folderHeadingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const folderHeading = useRef<HTMLHeadingElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const openButtons = useRef(new Map<number, HTMLButtonElement>());
  const folderRows = useRef(new Map<string, HTMLButtonElement>());
  const newFolder = useRef<HTMLButtonElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const { dragging, handlers } = useDropZone(uploading.onAdd, !uploading.busy);
  // *Clear finished* goes with the files it cleared: the focus goes to *Upload files*.
  const cleared = useCallback(() => uploadButton.current?.focus(), []);
  const folders = browsing?.folders ?? null;
  const inFolder = browsing?.inFolder ?? null;
  const folder = inFolder && folders ? folderById(folders, inFolder.id) : null;
  // The list shown: the open folder's, or the top level's, which waits for the folders so a file never shows and goes.
  const list = folder && inFolder ? inFolder.files : files;
  const shown =
    folder && inFolder && folders
      ? folderFiles(inFolder, folders)
      : folders
        ? topLevelFiles(files, folders)
        : files.files;
  const waiting = !folder && folders?.kind === 'loading';
  const more = canReadMore(list) && !waiting;
  const readMore = folder && browsing ? browsing.onMore : onMore;
  const readOn = folder && browsing ? browsing.onMore : (onEndInView ?? onMore);
  const empty = !folder && files.loaded && files.files.length === 0 && files.next === null;
  const { open, onCloseViewer } = opening;
  const viewingId = open.viewing?.id;
  const work = browsing?.work ?? null;
  const openId = folder?.id ?? null;
  const lastOpen = useRef<string | null>(null);
  const lastShown = useRef<readonly CloudFile[]>([]);

  // The viewer closed, the focus goes back to the *Open* of the file it showed.
  const closeViewer = useCallback(() => {
    onCloseViewer();
    if (viewingId === undefined) return;
    window.requestAnimationFrame(() => openButtons.current.get(viewingId)?.focus());
  }, [onCloseViewer, viewingId]);

  /** Keeps each row's *Open*, by its file's id. */
  const keepButton = useCallback((id: number, button: HTMLButtonElement | null) => {
    if (button) openButtons.current.set(id, button);
    else openButtons.current.delete(id);
  }, []);

  /** Keeps each folder's row, by the folder's id. */
  const keepRow = useCallback((id: string, button: HTMLButtonElement | null) => {
    if (button) folderRows.current.set(id, button);
    else folderRows.current.delete(id);
  }, []);

  // A folder opened, the focus goes to its name; back at the top level, to the folder's row (or *New folder*).
  useEffect(() => {
    const was = lastOpen.current;
    lastOpen.current = openId;
    if (openId === was) return;
    window.requestAnimationFrame(() => {
      if (openId !== null) folderHeading.current?.focus();
      else if (was !== null) (folderRows.current.get(was) ?? newFolder.current)?.focus();
    });
  }, [openId]);

  // A file moved out of the list takes its row with it: the focus, left nowhere, goes to the row that took its place.
  useEffect(() => {
    const before = lastShown.current;
    lastShown.current = shown;
    if (work?.status.kind !== 'done' || work.ask.kind !== 'move') return;
    const at = before.findIndex((file) => file.id === (work.ask.kind === 'move' ? work.ask.file.id : null));
    if (at === -1 || shown.some((file) => file.id === before[at]?.id)) return;
    const next = shown[Math.min(at, shown.length - 1)];
    window.requestAnimationFrame(() => {
      const focused = document.activeElement;
      if (focused !== null && focused !== document.body) return;
      const target = next ? openButtons.current.get(next.id) : null;
      (target ?? (openId !== null ? folderHeading.current : heading.current))?.focus();
    });
  }, [shown, work, openId]);

  // The end of the list scrolled into view reads the next page, as long as one follows and nothing failed.
  useEffect(() => {
    const target = sentinel.current;
    if (!more || !target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) readOn();
      },
      { rootMargin: '200px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [more, readOn]);

  return (
    <section
      className={mergeClasses(own.region, dragging && own.dropping)}
      aria-labelledby={headingId}
      aria-busy={list.loading}
      data-dropping={dragging || undefined}
      {...handlers}
    >
      <h3 id={headingId} ref={heading} tabIndex={-1} className={mergeClasses(s.subtitle, own.heading)}>
        {FILES.heading}
      </h3>
      <p className={s.text}>{FILES.text}</p>
      <MemoriLine
        memori={open.memori}
        disabled={opening.busy || open.saving !== null}
        onChange={opening.onChangeFolder}
        onAllow={opening.onAllowFolder}
      />
      {browsing && !folder && <FolderSection browsing={browsing} keepRow={keepRow} newFolderRef={newFolder} />}
      {browsing && folder && (
        <FolderTrail folder={folder} headingId={folderHeadingId} headingRef={folderHeading} onBack={browsing.onBack} />
      )}
      <UploadFiles
        busy={uploading.busy}
        dragging={dragging}
        onAdd={uploading.onAdd}
        buttonRef={uploadButton}
        hint={folder ? UPLOAD.intoFolder(folder.name) : undefined}
      />
      <UploadList uploading={uploading} onCleared={cleared} />
      {shown.length > 0 && !waiting && (
        <ul className={own.list} aria-labelledby={folder ? folderHeadingId : headingId}>
          {shown.map((file) => (
            <FileRow key={file.id} file={file} opening={opening} browsing={browsing} keepButton={keepButton} />
          ))}
        </ul>
      )}
      {empty && (
        <div className={s.stack}>
          <p className={s.lead}>{FILES.empty}</p>
          <p className={s.muted}>{FILES.emptyNote}</p>
          <p className={s.muted}>{UPLOAD.empty}</p>
        </div>
      )}
      {!folder && !empty && !waiting && files.loaded && shown.length === 0 && (
        <p className={s.muted}>{FOLDERS.allInFolders}</p>
      )}
      {folder && list.loaded && shown.length === 0 && list.next === null && !list.problem && (
        <p className={s.lead}>{FOLDERS.empty}</p>
      )}
      {((list.loading && !list.loaded) || (waiting && files.loaded)) && <Spinner size="small" label={FILES.loading} />}
      {list.problem && <Retry problem={list.problem} onRetry={readMore} />}
      {list.loaded && list.next !== null && !list.problem && !waiting && (
        <>
          <div ref={sentinel} className={own.sentinel} aria-hidden />
          <div className={s.row}>
            <Button className={own.touch} onClick={readMore} disabledFocusable={list.loading}>
              {list.loading ? FILES.loadingMore : FILES.more}
            </Button>
          </div>
        </>
      )}
      {list.loaded && list.next === null && shown.length > 0 && !waiting && (
        <p className={s.muted}>{folder ? FOLDERS.end : FILES.end}</p>
      )}
      {browsing && (
        <p role="status" aria-live="polite" className={s.visuallyHidden} data-testid="my-cloud-folder-status">
          {folderStatusText(work)}
        </p>
      )}
      <FileViewer viewing={open.viewing} onClose={closeViewer} />
    </section>
  );
}
