'use client';
// My Cloud's page (#698, ADR-0069): the person connects their Telegram Saved Messages from this browser, behind two
// locks. One step at a time, each a card with its own heading, which takes the focus when the step changes; a live
// region says what is happening. The steps: not available yet, the introduction, the QR code, the cloud password,
// choosing a passphrase, unlocking, connected (with the files in Saved Messages, #699, `my-cloud-files.tsx`,
// uploading to them, #701, and the person's folders, #702), and a disconnect that couldn't finish. In every step, a file dropped anywhere on the page
// never makes the browser leave it. The passphrase and the cloud password sit only in their fields' state and are
// cleared once used. On Fluent UI with Sky material's tokens (ADR-0019, ADR-0064).
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Link,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { type Ref, type SubmitEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { PasswordField, SubmitButton } from '@/modules/auth/ui/fields';
import { useBrandStyles } from '@/modules/brand/ui/brand-page';
import { SkyIcon } from '@/shared/ui/sky-icon';
import {
  type FilesState,
  type FolderWork,
  type FoldersState,
  type InFolder,
  type MyCloudView,
  type OpenState,
  type UploadItem,
  folderById,
  folderFiles,
  savingPercent,
  topLevelFiles,
  uploadPercent,
} from '../client/my-cloud-machine';
import { myCloudServices } from '../client/services';
import { type MyCloudControls, type MyCloudServices, useMyCloud } from '../client/use-my-cloud';
import { passphraseProblem } from '../domain/envelope';
import type { MyCloudConnection } from '../domain/settings';
import { forgetMyCloudSession, openMyCloudSession, saveMyCloudSession } from '../server/actions';
import {
  CANCEL,
  CONNECTED,
  DISCONNECT_DIALOG,
  DISCONNECT_FAILED,
  FILES,
  FOLDERS,
  INTRO,
  MY_CLOUD_TITLE,
  NOTICES,
  NOT_AFFILIATED,
  OPEN,
  PASSPHRASE,
  PASSPHRASE_PROBLEMS,
  PASSWORD,
  QR,
  SAVE_PROBLEMS,
  UNAVAILABLE,
  UNLOCK,
  UNLOCK_PROBLEMS,
  UPLOAD,
} from './my-cloud-content';
import { CloudFiles } from './my-cloud-files';
import type { FolderBrowsing } from './my-cloud-folders';
import type { UploadPick } from '../client/use-my-cloud';
import { useWindowDropGuard } from './my-cloud-uploads';
import { QrCode } from './qr-code';

const useStyles = makeStyles({
  // At least 44 px to touch where the phone's menus are (#565), as the brand pages' buttons.
  touch: { '@media (max-width: 1023.98px)': { minHeight: '44px' } },
  // A button's words wrap inside the card on a 360 px phone instead of widening the page.
  wrap: { maxWidth: '100%', whiteSpace: 'normal', textAlign: 'center' },
  heading: { ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` } },
  // The QR code beside its steps on a wider screen; above them on a phone.
  qr: {
    display: 'grid',
    gap: tokens.spacingHorizontalXL,
    alignItems: 'start',
    '@media (min-width: 640px)': { gridTemplateColumns: 'minmax(0, 256px) minmax(0, 1fr)' },
  },
  qrBox: { display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '160px' },
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, maxWidth: '420px' },
  plain: { margin: 0 },
});

/** The server's three Server Actions, as the page's `SessionVault`. */
const SERVER_VAULT = { save: saveMyCloudSession, open: openMyCloudSession, forget: forgetMyCloudSession };

/** What the live region says on each step, for a screen reader; empty where the step says it all. */
export function statusText(view: MyCloudView): string {
  switch (view.step) {
    case 'qr':
      return view.link ? QR.ready : QR.waiting;
    case 'password':
      return view.busy ? PASSWORD.checking : '';
    case 'passphrase':
      return view.busy ? PASSPHRASE.saving : '';
    case 'unlock':
      return view.busy ? UNLOCK.unlocking : '';
    case 'connected':
      return view.busy ? CONNECTED.disconnecting : connectedStatus(view);
    default:
      return '';
  }
}

/**
 * What the live region says once connected: a file being saved, in steps of ten, or that it opened; else a file being
 * sent, in steps of ten (the upload log says each result); else nothing while a row's note says what opening its file
 * came to; else the files listed, in the open folder or at the top level. The folders' changes have their own live
 * region (`my-cloud-folders.tsx`).
 */
function connectedStatus(view: Extract<MyCloudView, { step: 'connected' }>): string {
  const { open, uploads } = view;
  if (open.saving) {
    const percent = savingPercent(open.saving) ?? 0;
    return OPEN.savingStatus(open.saving.title, Math.floor(percent / 10) * 10);
  }
  if (open.viewing) return OPEN.opened(open.viewing.title);
  const sending = uploads.find((item) => item.status.kind === 'sending');
  if (sending) return UPLOAD.sendingStatus(sending.name, Math.floor(uploadPercent(sending) / 10) * 10);
  return open.note ? '' : filesStatus(view.files, view.folders, view.inFolder);
}

/**
 * What the live region says of the files: being read, how many are listed (in the open folder, or at the top level,
 * which waits for the folders), or that there are none.
 */
function filesStatus(files: FilesState, folders: FoldersState, inFolder: InFolder | null): string {
  const folder = inFolder ? folderById(folders, inFolder.id) : null;
  if (folder && inFolder) {
    const list = inFolder.files;
    if (list.loading) return list.loaded ? FILES.loadingMore : FILES.loading;
    if (!list.loaded || list.problem) return CONNECTED.status;
    return FOLDERS.listed(folderFiles(inFolder, folders).length, folder.name, list.next === null);
  }
  if (files.loading) return files.loaded ? FILES.loadingMore : `${CONNECTED.status} ${FILES.loading}`;
  if (!files.loaded || files.problem) return CONNECTED.status;
  if (folders.kind === 'loading') return `${CONNECTED.status} ${FILES.loading}`;
  if (files.files.length === 0 && files.next === null) return FILES.empty;
  return FILES.listed(topLevelFiles(files, folders).length, files.next === null);
}

/** A step's heading: the target of the focus when the page moves to the step. */
function StepHeading({
  id,
  headingRef,
  children,
}: {
  id: string;
  headingRef: Ref<HTMLHeadingElement>;
  children: string;
}) {
  const s = useBrandStyles();
  const own = useStyles();
  return (
    <h2 id={id} ref={headingRef} tabIndex={-1} className={mergeClasses(s.subtitle, own.heading)}>
      {children}
    </h2>
  );
}

/** A message above a step: an error (`alert`) or what just happened (`status`). */
function Note({ intent, children }: { intent: 'error' | 'info' | 'success' | 'warning'; children: string }) {
  return (
    <MessageBar intent={intent} role={intent === 'error' ? 'alert' : 'status'}>
      <MessageBarBody>{children}</MessageBarBody>
    </MessageBar>
  );
}

/** The props every step gets: its heading's ref and the page's controls. */
interface StepProps {
  headingRef: Ref<HTMLHeadingElement>;
  controls: MyCloudControls;
}

function Unavailable({ headingRef }: { headingRef: Ref<HTMLHeadingElement> }) {
  const s = useBrandStyles();
  const id = useId();
  return (
    <section className={s.card} aria-labelledby={id}>
      <StepHeading id={id} headingRef={headingRef}>
        {UNAVAILABLE.heading}
      </StepHeading>
      <p className={s.text}>{UNAVAILABLE.text}</p>
    </section>
  );
}

function Intro({ headingRef, controls, notice }: StepProps & { notice: keyof typeof NOTICES | null }) {
  const s = useBrandStyles();
  const own = useStyles();
  const id = useId();
  const keepsId = useId();
  return (
    <section className={s.card} aria-labelledby={id}>
      <StepHeading id={id} headingRef={headingRef}>
        {INTRO.heading}
      </StepHeading>
      {notice && <Note intent={notice === 'disconnected' ? 'success' : 'warning'}>{NOTICES[notice]}</Note>}
      <p className={s.lead}>{INTRO.lead}</p>
      <h3 id={keepsId} className={mergeClasses(s.subtitle, s.row)}>
        <SkyIcon name="lock" size={20} />
        {INTRO.keepsHeading}
      </h3>
      <ul className={s.list} aria-labelledby={keepsId}>
        {INTRO.keeps.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className={s.row}>
        <Button appearance="primary" className={mergeClasses(own.touch, own.wrap)} onClick={controls.connect}>
          {INTRO.connect}
        </Button>
      </div>
    </section>
  );
}

function QrStep({ headingRef, controls, link }: StepProps & { link: string | null }) {
  const s = useBrandStyles();
  const own = useStyles();
  const id = useId();
  return (
    <section className={s.card} aria-labelledby={id}>
      <StepHeading id={id} headingRef={headingRef}>
        {QR.heading}
      </StepHeading>
      <div className={own.qr}>
        <div className={s.stack}>
          <div className={own.qrBox}>
            {link ? <QrCode value={link} label={QR.label} /> : <Spinner size="medium" label={QR.waiting} />}
          </div>
          {link && (
            // The same login link the code holds: Telegram's app opens it on the phone this page is on.
            <Link href={link} className={own.touch}>
              {QR.onThisPhone}
            </Link>
          )}
        </div>
        <div className={s.stack}>
          <ol className={s.list}>
            {QR.steps.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <p className={s.muted}>{QR.refreshes}</p>
        </div>
      </div>
      <div className={s.row}>
        <Button className={own.touch} onClick={controls.cancel}>
          {CANCEL}
        </Button>
      </div>
    </section>
  );
}

function PasswordStep({
  headingRef,
  controls,
  hint,
  retry,
  busy,
}: StepProps & { hint: string | null; retry: boolean; busy: boolean }) {
  const s = useBrandStyles();
  const own = useStyles();
  const id = useId();
  const [password, setPassword] = useState('');
  const [empty, setEmpty] = useState(false);

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (password.length === 0) {
      setEmpty(true);
      return;
    }
    controls.sendPassword(password);
    setPassword('');
    setEmpty(false);
  }

  return (
    <section className={s.card} aria-labelledby={id}>
      <StepHeading id={id} headingRef={headingRef}>
        {PASSWORD.heading}
      </StepHeading>
      {retry && !busy && <Note intent="error">{PASSWORD.wrong}</Note>}
      <p className={s.text}>{PASSWORD.text}</p>
      <p className={s.text}>{PASSWORD.onlyTelegram}</p>
      {hint && <p className={s.muted}>{PASSWORD.hint(hint)}</p>}
      <form className={own.form} onSubmit={onSubmit} noValidate>
        <PasswordField
          label={PASSWORD.label}
          name="cloud-password"
          autoComplete="off"
          value={password}
          onInput={(event) => setPassword(event.currentTarget.value)}
          error={empty ? PASSWORD.empty : undefined}
        />
        <SubmitButton pending={busy}>{busy ? PASSWORD.busy : PASSWORD.submit}</SubmitButton>
      </form>
      <div className={s.row}>
        <Button className={own.touch} onClick={controls.cancel}>
          {CANCEL}
        </Button>
      </div>
    </section>
  );
}

function PassphraseStep({
  headingRef,
  controls,
  busy,
  problem,
}: StepProps & { busy: boolean; problem: keyof typeof SAVE_PROBLEMS | null }) {
  const s = useBrandStyles();
  const own = useStyles();
  const id = useId();
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [checked, setChecked] = useState(false);
  const rule = passphraseProblem(passphrase);
  const mismatch = passphrase !== confirm;

  // Once kept, the step goes and its fields' words with it; until then the person may try again with the same words.
  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setChecked(true);
    if (rule || mismatch) return;
    await controls.choosePassphrase(passphrase);
  }

  return (
    <section className={s.card} aria-labelledby={id}>
      <StepHeading id={id} headingRef={headingRef}>
        {PASSPHRASE.heading}
      </StepHeading>
      {problem && <Note intent="error">{SAVE_PROBLEMS[problem]}</Note>}
      <ul className={s.list}>
        {PASSPHRASE.why.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <form className={own.form} onSubmit={(event) => void onSubmit(event)} noValidate>
        <PasswordField
          label={PASSPHRASE.label}
          name="passphrase"
          autoComplete="new-password"
          value={passphrase}
          onInput={(event) => setPassphrase(event.currentTarget.value)}
          error={checked && rule ? PASSPHRASE_PROBLEMS[rule] : undefined}
        />
        <p className={s.muted}>{PASSPHRASE.rule}</p>
        <PasswordField
          label={PASSPHRASE.confirmLabel}
          name="passphrase-confirm"
          autoComplete="new-password"
          value={confirm}
          onInput={(event) => setConfirm(event.currentTarget.value)}
          error={checked && !rule && mismatch ? PASSPHRASE.mismatch : undefined}
        />
        <SubmitButton pending={busy}>{busy ? PASSPHRASE.busy : PASSPHRASE.submit}</SubmitButton>
      </form>
      <div className={s.row}>
        <Button className={own.touch} onClick={controls.cancel} disabled={busy}>
          {CANCEL}
        </Button>
      </div>
    </section>
  );
}

function UnlockStep({
  headingRef,
  controls,
  busy,
  problem,
  notice,
}: StepProps & {
  busy: boolean;
  problem: keyof typeof UNLOCK_PROBLEMS | null;
  notice: keyof typeof NOTICES | null;
}) {
  const s = useBrandStyles();
  const own = useStyles();
  const id = useId();
  const [passphrase, setPassphrase] = useState('');
  const [empty, setEmpty] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (passphrase.length === 0) {
      setEmpty(true);
      return;
    }
    setEmpty(false);
    const typed = passphrase;
    setPassphrase('');
    await controls.unlock(typed);
  }

  return (
    <section className={s.card} aria-labelledby={id}>
      <StepHeading id={id} headingRef={headingRef}>
        {UNLOCK.heading}
      </StepHeading>
      {problem && <Note intent="error">{UNLOCK_PROBLEMS[problem]}</Note>}
      {!problem && notice && <Note intent="info">{NOTICES[notice]}</Note>}
      <p className={s.text}>{UNLOCK.text}</p>
      <form className={own.form} onSubmit={(event) => void onSubmit(event)} noValidate>
        <PasswordField
          label={UNLOCK.label}
          name="passphrase"
          autoComplete="current-password"
          value={passphrase}
          onInput={(event) => setPassphrase(event.currentTarget.value)}
          error={empty ? UNLOCK.empty : undefined}
        />
        <SubmitButton pending={busy}>{busy ? UNLOCK.busy : UNLOCK.submit}</SubmitButton>
      </form>
      <div className={s.stack}>
        <p className={s.muted}>{UNLOCK.forgotNote}</p>
        <div>
          <Link as="button" className={own.touch} onClick={controls.connect} disabled={busy}>
            {UNLOCK.forgot}
          </Link>
        </div>
      </div>
    </section>
  );
}

function Connected({
  headingRef,
  controls,
  busy,
  files,
  open,
  uploads,
  folders,
  inFolder,
  folderWork,
}: StepProps & {
  busy: boolean;
  files: FilesState;
  open: OpenState;
  uploads: readonly UploadItem[];
  folders: FoldersState;
  inFolder: InFolder | null;
  folderWork: FolderWork | null;
}) {
  const s = useBrandStyles();
  const own = useStyles();
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const { moreFiles, filesEndInView, openFile, cancelOpen, closeViewer, changeFolder, allowFolder } = controls;
  const { addUploads, cancelUpload, retryUpload, clearUploads } = controls;
  const { retryFolders, openFolder, closeFolder, moreFolderFiles, createFolder, renameFolder } = controls;
  const { deleteFolder, moveFile, retryFolderWork, clearFolderWork } = controls;
  // Stable while the page lives, so the list's scroll watcher isn't set up again on every render.
  const onMore = useCallback(() => {
    void moreFiles();
  }, [moreFiles]);
  const onFolderMore = useCallback(() => {
    void moreFolderFiles();
  }, [moreFolderFiles]);
  // Files chosen or dropped while a folder is open go into it.
  const here = inFolder ? folderById(folders, inFolder.id) : null;
  const onAdd = useCallback((picks: readonly UploadPick[]) => addUploads(picks, here), [addUploads, here]);
  const opening = useMemo(
    () => ({
      open,
      busy,
      onOpen: openFile,
      onCancel: cancelOpen,
      onCloseViewer: closeViewer,
      onChangeFolder: changeFolder,
      onAllowFolder: allowFolder,
    }),
    [open, busy, openFile, cancelOpen, closeViewer, changeFolder, allowFolder],
  );
  const uploading = useMemo(
    () => ({
      uploads,
      busy,
      onAdd,
      onCancel: cancelUpload,
      onRetry: retryUpload,
      onClear: clearUploads,
    }),
    [uploads, busy, onAdd, cancelUpload, retryUpload, clearUploads],
  );
  const browsing = useMemo(
    (): FolderBrowsing => ({
      folders,
      inFolder,
      work: folderWork,
      busy,
      onRetry: retryFolders,
      onOpen: openFolder,
      onBack: closeFolder,
      onMore: onFolderMore,
      onCreate: createFolder,
      onRename: renameFolder,
      onDelete: deleteFolder,
      onMove: moveFile,
      onRetryWork: retryFolderWork,
      onClearWork: clearFolderWork,
    }),
    [
      folders,
      inFolder,
      folderWork,
      busy,
      retryFolders,
      openFolder,
      closeFolder,
      onFolderMore,
      createFolder,
      renameFolder,
      deleteFolder,
      moveFile,
      retryFolderWork,
      clearFolderWork,
    ],
  );
  return (
    <section className={s.card} aria-labelledby={id}>
      <StepHeading id={id} headingRef={headingRef}>
        {CONNECTED.heading}
      </StepHeading>
      <p className={s.text}>{CONNECTED.text}</p>
      <CloudFiles
        files={files}
        onMore={onMore}
        onEndInView={filesEndInView}
        opening={opening}
        uploading={uploading}
        browsing={browsing}
      />
      <p className={s.muted}>{CONNECTED.lockNote}</p>
      <div className={s.row}>
        <Button className={own.touch} onClick={controls.lock} disabled={busy}>
          {CONNECTED.lock}
        </Button>
        <Button className={own.touch} onClick={() => setConfirming(true)} disabled={busy} aria-haspopup="dialog">
          {busy ? CONNECTED.disconnecting : CONNECTED.disconnect}
        </Button>
      </div>
      <Dialog open={confirming} onOpenChange={(_, data) => setConfirming(data.open)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{DISCONNECT_DIALOG.title}</DialogTitle>
            <DialogContent>
              <p className={own.plain}>{DISCONNECT_DIALOG.text}</p>
            </DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button>{DISCONNECT_DIALOG.cancel}</Button>
              </DialogTrigger>
              <Button
                appearance="primary"
                onClick={() => {
                  setConfirming(false);
                  void controls.disconnect();
                }}
              >
                {DISCONNECT_DIALOG.confirm}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </section>
  );
}

function DisconnectFailed({
  headingRef,
  controls,
  loggedOut,
  busy,
}: StepProps & { loggedOut: boolean; busy: boolean }) {
  const s = useBrandStyles();
  const own = useStyles();
  const id = useId();
  return (
    <section className={s.card} aria-labelledby={id}>
      <StepHeading id={id} headingRef={headingRef}>
        {DISCONNECT_FAILED.heading}
      </StepHeading>
      <Note intent="error">{loggedOut ? DISCONNECT_FAILED.loggedOut : DISCONNECT_FAILED.notLoggedOut}</Note>
      <div className={s.row}>
        <Button appearance="primary" className={own.touch} onClick={() => void controls.retryForget()} disabled={busy}>
          {busy ? DISCONNECT_FAILED.busy : DISCONNECT_FAILED.retry}
        </Button>
      </div>
    </section>
  );
}

/** The step the page is on. */
function Step({ view, ...props }: StepProps & { view: MyCloudView }) {
  switch (view.step) {
    case 'unavailable':
      return <Unavailable headingRef={props.headingRef} />;
    case 'intro':
      return <Intro {...props} notice={view.notice} />;
    case 'qr':
      return <QrStep {...props} link={view.link} />;
    case 'password':
      return <PasswordStep {...props} hint={view.hint} retry={view.retry} busy={view.busy} />;
    case 'passphrase':
      return <PassphraseStep {...props} busy={view.busy} problem={view.problem} />;
    case 'unlock':
      return <UnlockStep {...props} busy={view.busy} problem={view.problem} notice={view.notice} />;
    case 'connected':
      return (
        <Connected
          {...props}
          busy={view.busy}
          files={view.files}
          open={view.open}
          uploads={view.uploads}
          folders={view.folders}
          inFolder={view.inFolder}
          folderWork={view.folderWork}
        />
      );
    case 'disconnect-failed':
      return <DisconnectFailed {...props} loggedOut={view.loggedOut} busy={view.busy} />;
  }
}

/**
 * My Cloud's page for the signed-in person `userId`: `connection` is how the browser reaches Telegram (from the
 * server's settings), `saved` whether the server keeps a locked session for them. `services` replace Telegram, the
 * lock and the server in tests; the page's own are mtcute (or the end-to-end tests' fake), WebCrypto and the Server
 * Actions.
 */
export function MyCloudPlace({
  connection,
  userId,
  saved,
  services,
}: {
  connection: MyCloudConnection;
  userId: string;
  saved: boolean;
  services?: MyCloudServices;
}) {
  const s = useBrandStyles();
  const [deps] = useState(() => services ?? myCloudServices(connection, SERVER_VAULT));
  const controls = useMyCloud({ connection, userId, saved, services: deps });
  const { view } = controls.state;
  const heading = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  useWindowDropGuard();

  // Each new step takes the focus to its heading, so a keyboard or screen reader follows; the first one doesn't.
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    heading.current?.focus();
  }, [view.step]);

  return (
    <>
      <h1 className={s.title}>{MY_CLOUD_TITLE}</h1>
      <p role="status" aria-live="polite" className={s.visuallyHidden} data-testid="my-cloud-status">
        {statusText(view)}
      </p>
      <Step view={view} headingRef={heading} controls={controls} />
      {view.step !== 'unavailable' && (
        <p className={s.note}>
          <SkyIcon name="info" size={16} />
          {NOT_AFFILIATED}
        </p>
      )}
    </>
  );
}
