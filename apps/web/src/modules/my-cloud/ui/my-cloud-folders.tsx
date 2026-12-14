'use client';
// My Cloud's folders (#702, ADR-0069 §6), in the connected step: at the top level, the folders above the files, one row
// each with its icon, its name as plain text and how many files it holds, sorted by name, each opened by a click or
// Enter, with *Rename* and *Delete* in its menu, and *New folder*; inside a folder, the way back to all files; on each
// file, *Move to*, a menu of the other folders and the top level. Making, renaming and deleting a folder each take a
// dialog, which checks the name as it is typed and gives the focus back where it was. Each change is said in a polite
// live region. The folders come from the index in the person's own Saved Messages, through the page's state: nothing
// here is fetched from or sent to Xomoni.
import {
  Breadcrumb,
  BreadcrumbButton,
  BreadcrumbDivider,
  BreadcrumbItem,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { FolderAddRegular, FolderArrowRightRegular, FolderRegular, MoreHorizontalRegular } from '@fluentui/react-icons';
import { type Ref, type RefObject, type SubmitEvent, useCallback, useId, useRef, useState } from 'react';
import { useBrandStyles } from '@/modules/brand/ui/brand-page';
import type { FolderAsk, FolderIndexProblem, FolderWork, FoldersState, InFolder } from '../client/my-cloud-machine';
import type { CloudFile } from '../domain/files';
import { type Folder, type FolderIndex, folderNameProblem, folderOf } from '../domain/folders';
import {
  FILES,
  FOLDERS,
  FOLDER_DIALOG,
  folderDoneText,
  folderFailureText,
  folderNotDoneText,
  folderProblemText,
  folderWorkingText,
} from './my-cloud-content';
import { useWaited } from './use-waited';

const useStyles = makeStyles({
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0 },
  head: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
  },
  heading: { ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` } },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', minWidth: 0 },
  // The row that opens the folder, then its menu.
  folder: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  open: {
    flexGrow: 1,
    minWidth: 0,
    minHeight: '44px',
    justifyContent: 'flex-start',
    columnGap: tokens.spacingHorizontalM,
    fontWeight: tokens.fontWeightRegular,
    textAlign: 'start',
  },
  icon: { color: tokens.colorBrandForeground1 },
  name: {
    flexGrow: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground1,
  },
  count: {
    flexShrink: 0,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  touch: { minHeight: '44px', minWidth: '44px', maxWidth: '100%' },
  // A long name wraps in a menu instead of being cut: the menu is as wide as a phone allows.
  menuName: { overflowWrap: 'anywhere' },
  trail: { minWidth: 0 },
  // The breadcrumb's last item, which may narrow below its name's width so that the name wraps.
  hereItem: { minWidth: 0 },
  // The folder's name, the breadcrumb's last item: the heading the focus goes to as the folder opens. A breadcrumb
  // item keeps its text on one line; a long name wraps instead, so a phone shows it whole.
  here: {
    margin: 0,
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    whiteSpace: 'normal',
    textWrap: 'wrap',
    overflowWrap: 'anywhere',
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  note: { margin: 0, flexBasis: '100%', color: tokens.colorNeutralForeground2, overflowWrap: 'anywhere' },
  extra: {
    gridColumn: '2 / -1',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  fields: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
});

/** What the files' list needs for folders: where they are, and what the person can do with them. */
export interface FolderBrowsing {
  /** The folders as read: being read, ready, a newer Xomoni's, or failed. */
  readonly folders: FoldersState;
  /** The folder open in the list, or null at the top level. */
  readonly inFolder: InFolder | null;
  /** The person's last change, and where it is. */
  readonly work: FolderWork | null;
  /** True while the page disconnects: nothing can be changed. */
  readonly busy: boolean;
  /** *Try again* after the folders couldn't be read. */
  readonly onRetry: () => void;
  /** Opens folder `id`. */
  readonly onOpen: (id: string) => void;
  /** Goes back to all files. */
  readonly onBack: () => void;
  /** The open folder's next page, or the same page again after it failed. */
  readonly onMore: () => void;
  /** *New folder*'s *Create*: resolves true once kept. */
  readonly onCreate: (name: string) => Promise<boolean>;
  /** *Rename*: resolves true once kept. */
  readonly onRename: (folder: Folder, name: string) => Promise<boolean>;
  /** *Delete folder*: resolves true once kept. */
  readonly onDelete: (folder: Folder) => Promise<boolean>;
  /** *Move to*: resolves true once kept. */
  readonly onMove: (file: CloudFile, to: Folder | null) => Promise<boolean>;
  /** *Try again* on the last change after it failed. */
  readonly onRetryWork: () => Promise<boolean>;
  /** Puts away what the last change said. */
  readonly onClearWork: () => void;
}

/** The folders as listed: by name, in the order of the person's language, numbers in theirs (`2` before `10`). */
export function sortedFolders(index: FolderIndex): Folder[] {
  return [...index.folders].sort(
    (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.id.localeCompare(b.id),
  );
}

/** Where *Move to* can put `fileId`: every folder but the one it is in, sorted, and that folder (null at the top). */
export function moveTargets(index: FolderIndex, fileId: number): { targets: Folder[]; current: Folder | null } {
  const current = folderOf(index, fileId);
  return { targets: sortedFolders(index).filter((folder) => folder.id !== current?.id), current };
}

/** What the live region says of the person's last change: under way, or kept. A refusal or failure is said where it is. */
export function folderStatusText(work: FolderWork | null): string {
  if (!work) return '';
  switch (work.status.kind) {
    case 'saving':
      return folderWorkingText(work.ask);
    case 'done':
      return folderDoneText(work.ask);
    default:
      return '';
  }
}

/** Why a change didn't happen, in full: what stayed as it was, and why. */
export function folderWorkProblemText(work: FolderWork): string | null {
  const { ask, status } = work;
  if (status.kind === 'refused') return `${folderNotDoneText(ask)} ${folderProblemText(status.problem)}`;
  if (status.kind === 'failed') return `${folderNotDoneText(ask)} ${folderFailureText(status.problem)}`;
  return null;
}

/** *Try again* on a change that failed: at once, or once the wait Telegram asked for is over. */
function RetryWork({ problem, label, onRetry }: { problem: FolderIndexProblem; label?: string; onRetry: () => void }) {
  const own = useStyles();
  const waited = useWaited(problem.kind === 'flood' ? problem.waitSeconds : null);
  return (
    <Button className={own.touch} aria-label={label} disabledFocusable={!waited} onClick={onRetry}>
      {FOLDER_DIALOG.retry}
    </Button>
  );
}

/** A change's failure in a dialog, with *Try again*. */
function FailedNote({ work, onRetry }: { work: FolderWork; onRetry: () => void }) {
  const s = useBrandStyles();
  const text = folderWorkProblemText(work);
  if (work.status.kind !== 'failed' || text === null) return null;
  return (
    <div className={s.stack}>
      <MessageBar intent="error" role="alert">
        <MessageBarBody>{text}</MessageBarBody>
      </MessageBar>
      <div className={s.row}>
        <RetryWork problem={work.status.problem} onRetry={onRetry} />
      </div>
    </div>
  );
}

/** True when `work` is the change a dialog for `kind` (of folder `id`) asked for. */
function workOf(work: FolderWork | null, kind: FolderAsk['kind'], id: string | null): FolderWork | null {
  if (!work || work.ask.kind !== kind) return null;
  return id === null || ('id' in work.ask && work.ask.id === id) ? work : null;
}

/**
 * *New folder*, or *Rename* `folder`: the name, checked as it is typed (`folderNameProblem`; an empty name is said only
 * once the person tries), sent with *Create* or *Rename*, and what it came to. Closing it changes nothing; while the
 * change is under way, it can't close.
 */
function FolderNameDialog({
  folder,
  index,
  work,
  onSubmit,
  onRetry,
  onClose,
}: {
  folder: Folder | null;
  index: FolderIndex;
  work: FolderWork | null;
  onSubmit: (name: string) => Promise<boolean>;
  onRetry: () => Promise<boolean>;
  onClose: (done: boolean) => void;
}) {
  const own = useStyles();
  const [name, setName] = useState(folder?.name ?? '');
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const mine = sent ? workOf(work, folder ? 'rename' : 'create', folder?.id ?? null) : null;
  const saving = mine?.status.kind === 'saving';
  const problem = folderNameProblem(name, index, folder?.id);
  const refused = mine?.status.kind === 'refused' ? mine.status.problem : null;
  const shown = refused ?? (problem === 'empty' && !tried ? null : problem);
  const close = (done: boolean) => {
    if (!saving) onClose(done);
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setTried(true);
    if (problem) return;
    setSent(true);
    void onSubmit(name).then((kept) => {
      if (kept) onClose(true);
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(_, data) => {
        if (!data.open) close(false);
      }}
    >
      <DialogSurface>
        <form onSubmit={submit} noValidate>
          <DialogBody>
            <DialogTitle>{folder ? FOLDER_DIALOG.renameTitle(folder.name) : FOLDER_DIALOG.createTitle}</DialogTitle>
            <DialogContent className={own.fields}>
              <Field
                label={FOLDER_DIALOG.name}
                validationState={shown ? 'error' : 'none'}
                validationMessage={shown ? folderProblemText(shown) : undefined}
              >
                <Input
                  value={name}
                  autoComplete="off"
                  input={{ dir: 'auto' }}
                  onChange={(_, data) => {
                    setName(data.value);
                    setSent(false);
                  }}
                />
              </Field>
              {mine && (
                <FailedNote
                  work={mine}
                  onRetry={() =>
                    void onRetry().then((kept) => {
                      if (kept) onClose(true);
                    })
                  }
                />
              )}
            </DialogContent>
            <DialogActions>
              <Button className={own.touch} disabledFocusable={saving} onClick={() => close(false)}>
                {FOLDER_DIALOG.cancel}
              </Button>
              <Button appearance="primary" className={own.touch} type="submit" disabledFocusable={saving}>
                {folder
                  ? saving
                    ? FOLDER_DIALOG.renaming
                    : FOLDER_DIALOG.rename
                  : saving
                    ? FOLDER_DIALOG.creating
                    : FOLDER_DIALOG.create}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}

/** Asks before folder `folder` is deleted: its files stay in Saved Messages and go back to the top level. */
function DeleteFolderDialog({
  folder,
  work,
  onDelete,
  onRetry,
  onClose,
}: {
  folder: Folder;
  work: FolderWork | null;
  onDelete: () => Promise<boolean>;
  onRetry: () => Promise<boolean>;
  onClose: (done: boolean) => void;
}) {
  const own = useStyles();
  const s = useBrandStyles();
  const [sent, setSent] = useState(false);
  const mine = sent ? workOf(work, 'delete', folder.id) : null;
  const saving = mine?.status.kind === 'saving';
  const close = (done: boolean) => {
    if (!saving) onClose(done);
  };
  const done = (kept: boolean) => {
    if (kept) onClose(true);
  };
  return (
    <Dialog
      open
      onOpenChange={(_, data) => {
        if (!data.open) close(false);
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{FOLDER_DIALOG.deleteTitle(folder.name)}</DialogTitle>
          <DialogContent className={own.fields}>
            <p className={s.text}>{FOLDER_DIALOG.deleteText(folder.files.length)}</p>
            {mine && <FailedNote work={mine} onRetry={() => void onRetry().then(done)} />}
          </DialogContent>
          <DialogActions>
            <Button className={own.touch} disabledFocusable={saving} onClick={() => close(false)}>
              {FOLDER_DIALOG.cancel}
            </Button>
            <Button
              appearance="primary"
              className={own.touch}
              disabledFocusable={saving}
              onClick={() => {
                if (saving) return;
                setSent(true);
                void onDelete().then(done);
              }}
            >
              {saving ? FOLDER_DIALOG.deleting : FOLDER_DIALOG.delete}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** One folder: the row that opens it (its icon, name and count), and its menu, *Rename* and *Delete*. */
function FolderRow({
  folder,
  disabled,
  onOpen,
  onRename,
  onDelete,
  keepRow,
  keepMenu,
}: {
  folder: Folder;
  disabled: boolean;
  onOpen: (id: string) => void;
  onRename: (folder: Folder) => void;
  onDelete: (folder: Folder) => void;
  keepRow: (id: string, button: HTMLButtonElement | null) => void;
  keepMenu: (id: string, button: HTMLButtonElement | null) => void;
}) {
  const own = useStyles();
  const { id, name, files } = folder;
  const rowRef = useCallback((button: HTMLButtonElement | null) => keepRow(id, button), [keepRow, id]);
  const menuRef = useCallback((button: HTMLButtonElement | null) => keepMenu(id, button), [keepMenu, id]);
  return (
    <li className={own.folder}>
      <Button
        ref={rowRef}
        appearance="subtle"
        className={own.open}
        icon={<FolderRegular className={own.icon} />}
        aria-label={FOLDERS.row(name, files.length)}
        onClick={() => onOpen(id)}
      >
        {/* The space between the name and the count isn't shown, but read: the words shown are then part of the
            row's accessible name (WCAG 2.5.3). */}
        <span className={own.name} dir="auto" title={name}>
          {name}
        </span>{' '}
        <span className={own.count}>{FOLDERS.count(files.length)}</span>
      </Button>
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Button
            ref={menuRef}
            appearance="subtle"
            className={own.touch}
            icon={<MoreHorizontalRegular />}
            aria-label={FOLDERS.actions(name)}
            disabledFocusable={disabled}
          />
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={() => onRename(folder)}>{FOLDERS.rename}</MenuItem>
            <MenuItem onClick={() => onDelete(folder)}>{FOLDERS.delete}</MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </li>
  );
}

/** Why the folders couldn't be read, and *Try again* (once Telegram's wait is over). Every file is listed meanwhile. */
function FoldersProblemNote({ problem, onRetry }: { problem: FolderIndexProblem; onRetry: () => void }) {
  const s = useBrandStyles();
  const own = useStyles();
  const waited = useWaited(problem.kind === 'flood' ? problem.waitSeconds : null);
  const text =
    problem.kind === 'flood'
      ? FOLDERS.loadFlood(problem.waitSeconds)
      : problem.kind === 'network'
        ? FOLDERS.loadNetwork
        : FOLDERS.loadRefused;
  return (
    <div className={s.stack}>
      <p role="alert" className={s.text}>
        {text}
      </p>
      {problem.kind === 'flood' && waited && (
        <p role="status" className={s.muted}>
          {FILES.floodOver}
        </p>
      )}
      <div className={s.row}>
        <Button className={own.touch} onClick={onRetry} disabledFocusable={!waited}>
          {FOLDERS.retry}
        </Button>
      </div>
    </div>
  );
}

/** A dialog the folders' section shows: *New folder*, or *Rename* or *Delete* of a folder. */
type FolderDialogAsk =
  | { readonly kind: 'create' }
  | { readonly kind: 'rename'; readonly folder: Folder }
  | { readonly kind: 'delete'; readonly folder: Folder };

/**
 * The folders at the top level: *New folder*, then one row per folder, sorted by name, or why there is none to show.
 * `keepRow` keeps each row's button, where the focus goes back from the folder; `newFolderRef` is *New folder*.
 */
export function FolderSection({
  browsing,
  keepRow,
  newFolderRef,
}: {
  browsing: FolderBrowsing;
  keepRow: (id: string, button: HTMLButtonElement | null) => void;
  newFolderRef: RefObject<HTMLButtonElement | null>;
}) {
  const s = useBrandStyles();
  const own = useStyles();
  const headingId = useId();
  const menus = useRef(new Map<string, HTMLButtonElement>());
  const [dialog, setDialog] = useState<FolderDialogAsk | null>(null);
  const { folders, work, busy, onOpen, onCreate, onRename, onDelete, onRetryWork, onClearWork } = browsing;
  const index = folders.kind === 'ready' ? folders.index : null;
  const listed = index ? sortedFolders(index) : [];
  const saving = work?.status.kind === 'saving';

  const keepMenu = useCallback((id: string, button: HTMLButtonElement | null) => {
    if (button) menus.current.set(id, button);
    else menus.current.delete(id);
  }, []);

  /** Closes the dialog: the focus goes back to what opened it, or to *New folder* when that went with the change. */
  const close = (done: boolean) => {
    const was = dialog;
    setDialog(null);
    if (!done) onClearWork();
    const back =
      !was || was.kind === 'create' || (was.kind === 'delete' && done) ? null : menus.current.get(was.folder.id);
    window.requestAnimationFrame(() => (back ?? newFolderRef.current)?.focus());
  };

  return (
    <section className={own.section} aria-labelledby={headingId}>
      <div className={own.head}>
        <h4 id={headingId} className={s.subtitle}>
          {FOLDERS.heading}
        </h4>
        <Button
          ref={newFolderRef}
          className={own.touch}
          icon={<FolderAddRegular />}
          aria-haspopup="dialog"
          disabledFocusable={!index || busy || saving}
          onClick={() => setDialog({ kind: 'create' })}
        >
          {FOLDERS.new}
        </Button>
      </div>
      {folders.kind === 'loading' && <Spinner size="tiny" label={FOLDERS.loading} />}
      {folders.kind === 'newer' && (
        <MessageBar intent="warning" role="status">
          <MessageBarBody>{FOLDERS.newer}</MessageBarBody>
        </MessageBar>
      )}
      {folders.kind === 'failed' && <FoldersProblemNote problem={folders.problem} onRetry={browsing.onRetry} />}
      {index && listed.length === 0 && <p className={s.muted}>{FOLDERS.none}</p>}
      {listed.length > 0 && (
        <ul className={own.list} aria-labelledby={headingId}>
          {listed.map((folder) => (
            <FolderRow
              key={folder.id}
              folder={folder}
              disabled={busy || saving}
              onOpen={onOpen}
              onRename={(chosen) => setDialog({ kind: 'rename', folder: chosen })}
              onDelete={(chosen) => setDialog({ kind: 'delete', folder: chosen })}
              keepRow={keepRow}
              keepMenu={keepMenu}
            />
          ))}
        </ul>
      )}
      {index && dialog?.kind === 'create' && (
        <FolderNameDialog
          folder={null}
          index={index}
          work={work}
          onSubmit={onCreate}
          onRetry={onRetryWork}
          onClose={close}
        />
      )}
      {index && dialog?.kind === 'rename' && (
        <FolderNameDialog
          folder={dialog.folder}
          index={index}
          work={work}
          onSubmit={(name) => onRename(dialog.folder, name)}
          onRetry={onRetryWork}
          onClose={close}
        />
      )}
      {index && dialog?.kind === 'delete' && (
        <DeleteFolderDialog
          folder={dialog.folder}
          work={work}
          onDelete={() => onDelete(dialog.folder)}
          onRetry={onRetryWork}
          onClose={close}
        />
      )}
    </section>
  );
}

/**
 * Inside folder `folder`: the way back to all files, then the folder's name, the heading the focus goes to as it
 * opens.
 */
export function FolderTrail({
  folder,
  headingId,
  headingRef,
  onBack,
}: {
  folder: Folder;
  headingId: string;
  headingRef: Ref<HTMLHeadingElement>;
  onBack: () => void;
}) {
  const own = useStyles();
  return (
    <Breadcrumb aria-label={FOLDERS.where} className={own.trail}>
      <BreadcrumbItem>
        <BreadcrumbButton className={own.touch} onClick={onBack}>
          {FOLDERS.allFiles}
        </BreadcrumbButton>
      </BreadcrumbItem>
      <BreadcrumbDivider />
      <BreadcrumbItem className={own.hereItem}>
        <h4 id={headingId} ref={headingRef} tabIndex={-1} className={own.here} dir="auto" aria-current="location">
          {folder.name}
        </h4>
      </BreadcrumbItem>
    </Breadcrumb>
  );
}

/**
 * *Move to* on file `file`: a menu of the folders it isn't in, sorted, and the top level when it is in one. None while
 * the folders aren't read, or when there is nowhere to move it; shown but doing nothing when a newer Xomoni wrote them.
 */
export function MoveTo({ file, browsing }: { file: CloudFile; browsing: FolderBrowsing }) {
  const own = useStyles();
  const { folders, work, busy, onMove } = browsing;
  const label = FOLDERS.moveLabel(file.name);
  if (folders.kind === 'newer') {
    return (
      <Button className={own.touch} icon={<FolderArrowRightRegular />} aria-label={label} disabledFocusable>
        {FOLDERS.move}
      </Button>
    );
  }
  if (folders.kind !== 'ready') return null;
  const { targets, current } = moveTargets(folders.index, file.id);
  if (targets.length === 0 && !current) return null;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button
          className={own.touch}
          icon={<FolderArrowRightRegular />}
          aria-label={label}
          disabledFocusable={busy || work?.status.kind === 'saving'}
        >
          {FOLDERS.move}
        </Button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {targets.map((folder) => (
            <MenuItem key={folder.id} icon={<FolderRegular />} onClick={() => void onMove(file, folder)}>
              <span className={own.menuName} dir="auto">
                {folder.name}
              </span>
            </MenuItem>
          ))}
          {current && <MenuItem onClick={() => void onMove(file, null)}>{FOLDERS.topLevel}</MenuItem>}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

/** What a file's row says of its move: under way, or why it didn't happen, with *Try again* after a failure. */
export function MoveNote({ file, browsing }: { file: CloudFile; browsing: FolderBrowsing }) {
  const own = useStyles();
  const { work, onRetryWork } = browsing;
  if (work?.ask.kind !== 'move' || work.ask.file.id !== file.id) return null;
  const { status } = work;
  if (status.kind === 'saving') {
    return (
      <div className={own.extra}>
        <Spinner size="extra-tiny" label={folderWorkingText(work.ask)} />
      </div>
    );
  }
  const text = folderWorkProblemText(work);
  if (text === null) return null;
  return (
    <div className={own.extra}>
      <p role="alert" className={own.note}>
        {text}
      </p>
      {status.kind === 'failed' && (
        <RetryWork problem={status.problem} label={FOLDERS.retryLabel(file.name)} onRetry={() => void onRetryWork()} />
      )}
    </div>
  );
}
