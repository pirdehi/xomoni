// Cloud's words (#698, ADR-0069), in one place so the page and its tests say the same. Plain and exact: what Xomoni
// keeps (only the session, locked twice), what it never keeps (files, names, messages), where a password goes, and
// that Xomoni isn't Telegram (the Telegram API's terms). No promise of a date, and no made-up data.
import { PASSPHRASE_MAX, PASSPHRASE_MIN, type PassphraseProblem } from '../domain/envelope';
import { UNLOCKS_PER_HOUR } from '../domain/limits';
import { type FileKind, formatSize } from '../domain/files';
import { FOLDERS_MAX, FOLDER_NAME_MAX, type FolderChangeProblem } from '../domain/folders';
import { DEVICE_DOWNLOAD_MAX, MEMORI_FOLDER, TEXT_PREVIEW_MAX } from '../domain/saving';
import type {
  FileProblem,
  FolderAsk,
  FolderIndexProblem,
  MyCloudNotice,
  SaveProblem,
  UnlockFormProblem,
  UploadItemFailure,
  UploadRefusalReason,
} from '../client/my-cloud-machine';

/** The page's title: Xomoni's own name for the place, never Telegram's (the Telegram API's terms, 2.3). */
export const MY_CLOUD_TITLE = 'Cloud';

/** The line the Telegram API's terms ask for, on every step that talks to Telegram. */
export const NOT_AFFILIATED = 'Cloud uses the Telegram API. Xomoni isn’t affiliated with Telegram.';

/** When the server has no Telegram app or seal key yet. */
export const UNAVAILABLE = {
  heading: 'Not available yet',
  text: 'Cloud isn’t available yet. Once it is, it will show your Telegram Saved Messages here.',
} as const;

/** The introduction, before anything is kept. */
export const INTRO = {
  heading: 'Your Telegram Saved Messages, here',
  lead: 'Cloud shows the files you keep in your Telegram Saved Messages, your own free cloud on Telegram, here in Xomoni.',
  keepsHeading: 'What Xomoni keeps',
  keeps: [
    'Only your Telegram session, locked twice: first in this browser with a passphrase only you know, then again on Xomoni’s server.',
    'Never your files, their names or your messages: they go only between your browser and Telegram.',
    'Nobody at Xomoni can open your Telegram. Disconnect at any time, and the locked session is deleted.',
  ],
  connect: 'Connect Telegram',
} as const;

/** The QR code step. */
export const QR = {
  heading: 'Scan the code with Telegram',
  steps: ['Open Telegram on your phone.', 'Go to Settings › Devices › Link Desktop Device.', 'Scan this code.'],
  waiting: 'Getting a code from Telegram…',
  refreshes: 'The code changes by itself when Telegram replaces it.',
  /** A phone can't scan its own screen: the code's login link, opened in Telegram's app on the same phone. */
  onThisPhone: 'On this phone? Open Telegram',
  label: 'QR code to sign in to Telegram',
  ready: 'The QR code is ready. Scan it with Telegram on your phone.',
} as const;

/** The cloud password step (Telegram's two-step verification). */
export const PASSWORD = {
  heading: 'Your Telegram cloud password',
  text: 'Your Telegram account has a cloud password. Type it to finish signing in.',
  onlyTelegram: 'It goes only to Telegram. Xomoni never sees, keeps or sends it.',
  label: 'Cloud password',
  hint: (hint: string) => `Telegram’s hint: ${hint}`,
  wrong: 'That password wasn’t right. Try again.',
  empty: 'Type your cloud password.',
  submit: 'Continue',
  busy: 'Checking…',
  checking: 'Checking your cloud password with Telegram…',
} as const;

/** The step where the person chooses their passphrase. */
export const PASSPHRASE = {
  heading: 'Choose a Cloud passphrase',
  why: [
    'It locks your Telegram connection in this browser before it is saved.',
    'Xomoni can’t read it or reset it.',
    'If you forget it, you lose nothing: your files stay in Telegram, and you connect again.',
  ],
  label: 'Passphrase',
  confirmLabel: 'Confirm passphrase',
  rule: `At least ${String(PASSPHRASE_MIN)} characters. Spaces count.`,
  mismatch: 'The two passphrases don’t match.',
  submit: 'Lock and save',
  busy: 'Locking and saving…',
  saving: 'Locking and saving your connection…',
} as const;

/** What the passphrase rules say when one is refused (`passphraseProblem`). */
export const PASSPHRASE_PROBLEMS: Readonly<Record<Exclude<PassphraseProblem, null>, string>> = {
  'too-short': `Use at least ${String(PASSPHRASE_MIN)} characters.`,
  'too-long': `Use at most ${String(PASSPHRASE_MAX)} characters.`,
};

/** Why a new connection couldn't be saved. */
export const SAVE_PROBLEMS: Readonly<Record<SaveProblem, string>> = {
  unauthenticated: 'Your Xomoni sign-in has ended. Sign in again, then connect Cloud.',
  unavailable: 'Cloud isn’t available right now, so nothing was saved. Try again later.',
  passphrase: `Choose a passphrase of ${String(PASSPHRASE_MIN)} to ${String(PASSPHRASE_MAX)} characters.`,
  failed: 'Cloud couldn’t save your connection. Check your internet connection and try again.',
};

/** The unlock step, for a session kept on Xomoni's server but not open in this page. */
export const UNLOCK = {
  heading: 'Unlock Cloud',
  text: 'Your Telegram connection is saved, locked with your passphrase. Type it to open Cloud in this browser.',
  label: 'Passphrase',
  empty: 'Type your passphrase.',
  submit: 'Unlock',
  busy: 'Unlocking…',
  unlocking: 'Unlocking Cloud…',
  forgot: 'Forgot your passphrase?',
  forgotNote: 'Connect again with a QR code and choose a new passphrase: the new connection replaces the saved one.',
} as const;

/** Why the kept session didn't open (the ones the unlock form shows; `none` and `ended` go back to the start). */
export const UNLOCK_PROBLEMS: Readonly<Record<UnlockFormProblem, string>> = {
  'wrong-passphrase': 'That passphrase doesn’t open it. Check it and try again.',
  'rate-limited': `Cloud was unlocked ${String(UNLOCKS_PER_HOUR)} times in the last hour, the most it allows. Try again later.`,
  network: 'Telegram can’t be reached right now. Check your internet connection and try again.',
  unauthenticated: 'Your Xomoni sign-in has ended. Sign in again, then unlock Cloud.',
  unavailable: 'Cloud isn’t available right now. Try again later.',
  failed: 'Cloud couldn’t open your connection. Try again.',
  'load-failed':
    'Cloud couldn’t load its connection to Telegram. Check your internet connection and try again, or reload the page.',
};

/** What the start says after something happened. */
export const NOTICES: Readonly<Record<MyCloudNotice, string>> = {
  ended:
    'Your Telegram connection ended, so Xomoni deleted its locked copy. Your files are still in Telegram. Connect again to use Cloud.',
  disconnected:
    'Disconnected. Telegram ended Xomoni’s session, and Xomoni deleted its locked copy. Your files stay in your Saved Messages.',
  'disconnected-here':
    'Xomoni deleted its locked copy, but couldn’t reach Telegram to end the session. To end it, open Telegram › Settings › Devices and end Xomoni’s session.',
  'sign-in-failed': 'Signing in to Telegram didn’t finish. Try connecting again.',
  'load-failed':
    'Cloud couldn’t load its connection to Telegram. Check your internet connection and try again, or reload the page.',
  locked: 'Cloud is locked in this browser. Your passphrase opens it again.',
};

/** The connected step. */
export const CONNECTED = {
  heading: 'Connected',
  text: 'Cloud is connected to your Telegram Saved Messages in this browser.',
  lock: 'Lock',
  lockNote: 'Lock closes the connection in this browser. Your passphrase opens it again.',
  disconnect: 'Disconnect',
  disconnecting: 'Disconnecting…',
  status: 'Cloud is connected.',
} as const;

/** The dialog that confirms *Disconnect*. */
export const DISCONNECT_DIALOG = {
  title: 'Disconnect Cloud?',
  text: 'This ends Xomoni’s session in Telegram and deletes the locked copy Xomoni keeps. Your files stay in your Saved Messages, and you can connect again at any time.',
  cancel: 'Cancel',
  confirm: 'Disconnect',
} as const;

/** When disconnecting left the locked copy on Xomoni's server. */
export const DISCONNECT_FAILED = {
  heading: 'Couldn’t finish disconnecting',
  loggedOut: 'Telegram ended Xomoni’s session, but Xomoni couldn’t delete its locked copy. Try again.',
  notLoggedOut:
    'Xomoni couldn’t delete its locked copy, and Telegram couldn’t be reached to end the session. Try again.',
  retry: 'Try again',
  busy: 'Trying again…',
} as const;

/** The cancel button of the sign-in and passphrase steps. */
export const CANCEL = 'Cancel';

/** A count with its noun, singular for one: `1 minute`, `3 minutes`. */
function counted(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * How long Telegram asked Cloud to wait, as people say it: seconds under a minute, else minutes under two hours,
 * else hours, each rounded up so the wait is never said shorter than it is.
 */
export function waitText(seconds: number): string {
  const whole = Math.max(1, Math.ceil(seconds));
  if (whole < 60) return counted(whole, 'second');
  if (whole < 7200) return counted(Math.ceil(whole / 60), 'minute');
  return counted(Math.ceil(whole / 3600), 'hour');
}

/** The list of files in the connected step (#699). Only the person's own files: never a sample one. */
export const FILES = {
  heading: 'Your files',
  text: 'The files in your Telegram Saved Messages, newest first. Cloud reads them straight from Telegram; Xomoni never receives them.',
  loading: 'Reading your files from Telegram…',
  loadingMore: 'Reading more files…',
  more: 'Show more',
  end: 'That’s all your files.',
  empty: 'No files in your Saved Messages yet',
  emptyNote: 'Files you send to your Saved Messages in Telegram show here.',
  network: 'Cloud couldn’t read your files from Telegram. Check your internet connection and try again.',
  flood: (seconds: number) => `Telegram asks to wait ${waitText(seconds)} before Cloud reads your files again.`,
  floodOver: 'You can try again now.',
  retry: 'Try again',
  listed: (count: number, end: boolean) => `${counted(count, 'file')} listed.${end ? ' That’s all.' : ''}`,
} as const;

/** Each kind of file as a screen reader names its icon. */
export const FILE_KIND_LABELS: Readonly<Record<FileKind, string>> = {
  picture: 'Picture',
  video: 'Video',
  audio: 'Audio',
  pdf: 'PDF',
  document: 'Document',
  spreadsheet: 'Spreadsheet',
  presentation: 'Presentation',
  archive: 'Archive',
  code: 'Code',
  text: 'Text',
  other: 'Other file',
};

/** `name` in the `memori` folder, as the page writes it: `memori/report.pdf`. */
export function inMemori(name: string): string {
  return `${MEMORI_FOLDER}/${name}`;
}

/** The line about the `memori` folder above the files (#700): where opened files go, in this browser. */
export const MEMORI = {
  checking: 'Looking for your memori folder…',
  /**
   * The folder files open from. The adapter keeps only the `memori` folder itself, so its name is `memori` and goes
   * unsaid; a folder of another name, which only another adapter could give, is named.
   */
  ready: (name: string) =>
    name.toLowerCase() === MEMORI_FOLDER
      ? 'Files open from your memori folder.'
      : `Files open from your memori folder (${name}).`,
  change: 'Change folder',
  none: 'Files you open are saved to a folder named memori on this computer. On your first Open, you’ll choose where your memori folder is.',
  needsPermission: 'This browser needs your permission again to use your memori folder.',
  allow: 'Allow access to your memori folder',
  unsupported:
    'This browser downloads files instead of keeping a memori folder. For a memori folder, use Chrome or Edge on a computer.',
} as const;

/** Why a file was downloaded and not saved to `memori` (#731): Chromium won't let a site put its kind in a folder. */
const FOLDER_REFUSED = 'Your browser doesn’t let websites put this kind of file in a folder';

/** A file's *Open*, its progress, and what its row says after (#700). */
export const OPEN = {
  open: 'Open',
  /** *Open*'s accessible name, which starts with the word it shows. */
  label: (name: string) => `Open ${name}`,
  cancel: 'Cancel',
  /** The progress bar's accessible name. */
  saving: (name: string) => `Saving ${name}`,
  /** The live region while a file is saved, in steps of ten. */
  savingStatus: (name: string, percent: number) => `Saving ${name}: ${String(percent)}%`,
  saved: (name: string) => `Saved to ${inMemori(name)}. Open it from that folder on your computer.`,
  found: (name: string) => `Already in ${inMemori(name)}. Open it from that folder on your computer.`,
  downloaded: (name: string) => `Downloaded as ${name}.`,
  emptySaved: (name: string) => `This file is empty. It was saved to ${inMemori(name)}.`,
  emptyDownloaded: (name: string) => `This file is empty. It was downloaded as ${name}.`,
  /** A kind of file the browser won't put in a folder (#731), downloaded instead. */
  refusedDownloaded: (name: string) => `${FOLDER_REFUSED}, so it was downloaded as ${name}.`,
  /** The same, for a file of 0 bytes. */
  emptyRefusedDownloaded: (name: string) => `This file is empty. ${FOLDER_REFUSED}, so it was downloaded as ${name}.`,
  opened: (name: string) => `Opened ${name}.`,
  retry: 'Try again',
  chooseFolder: 'Choose folder',
} as const;

/** What a file's row says when it didn't open (#700): what happened, and what the person can do next. */
export function openProblemText(problem: FileProblem): string {
  switch (problem.kind) {
    case 'network':
      return 'The download broke off. Check your internet connection and try again.';
    case 'flood':
      return `Telegram asks to wait ${waitText(problem.waitSeconds)} before Cloud downloads this file.`;
    case 'not-found':
      return 'This file is no longer in your Saved Messages.';
    case 'folder-denied':
      return 'Cloud can’t save files without access to your memori folder. Choose the folder again to open files.';
    case 'folder-failed':
      return 'Cloud couldn’t write the file to your memori folder. The disk may be full, or the folder was moved or is read-only.';
    case 'too-large':
      return `This file is larger than ${formatSize(problem.maxBytes)}, too large to save in this browser. To open it, use Chrome or Edge on a computer.`;
    case 'name-refused':
      return `${FOLDER_REFUSED}, and at more than ${formatSize(DEVICE_DOWNLOAD_MAX)} it is too large to download here instead. To get it, save it from the Telegram app.`;
    case 'no-folder':
      return 'A folder is needed to open files. Choose Open again to pick where your memori folder is.';
  }
}

/** The viewer that shows an opened file (#700). */
export const VIEWER = {
  close: 'Close',
  saved: (name: string) => `Saved to ${inMemori(name)}`,
  fromCopy: (name: string) => `Opened from ${inMemori(name)}`,
  downloaded: (name: string) => `Downloaded as ${name}`,
  /** Said under `downloaded` for a kind of file the browser won't put in a folder (#731). */
  folderRefused: `${FOLDER_REFUSED}, so it was downloaded instead.`,
  pdf: (name: string) => `${name} (PDF)`,
  reading: 'Reading the file…',
  badPicture: 'This browser can’t show this picture.',
  textCut: `This shows the first ${formatSize(TEXT_PREVIEW_MAX)} of the file.`,
} as const;

/** Uploading files from the computer to Saved Messages (#701): *Upload files*, dropping, and each file on its way. */
export const UPLOAD = {
  button: 'Upload files',
  dropHint: 'You can also drop files on this list.',
  /** Said in place of the hint while files are dragged over the list. */
  dropping: 'Drop the files here to upload them to your Saved Messages.',
  /** The empty list's line: it offers *Upload files*, and says files can be dropped there. */
  empty: 'Choose Upload files, or drop files here, to send them from this computer to your Saved Messages.',
  list: 'Uploads',
  waiting: 'Waiting…',
  /** The progress bar's accessible name. */
  sending: (name: string) => `Sending ${name}`,
  /** How much is sent, shown beside the progress bar and read as its value. */
  progress: (sent: number, size: number) => `${formatSize(sent)} of ${formatSize(size)}`,
  /** The live region while a file is sent, in steps of ten. */
  sendingStatus: (name: string, percent: number) => `Sending ${name}: ${String(percent)}%`,
  sent: 'Sent to your Saved Messages.',
  /** A file uploaded in a folder (#702), sent and being put in it. */
  placing: (folder: string) => `Sent to your Saved Messages. Putting it in ${folder}…`,
  /** A file uploaded in a folder, sent and put in it. */
  placed: (folder: string) => `Sent to your Saved Messages, in ${folder}.`,
  /** A file uploaded in a folder, sent but not put in it: the folder gone, or Telegram's failure. */
  notPlaced: (folder: string) =>
    `Sent to your Saved Messages, but Cloud couldn’t put it in ${folder}, so it’s at the top level. Use Move to to put it there.`,
  /** The line beside *Upload files* while a folder is open: what is uploaded goes into it. */
  intoFolder: (folder: string) => `Files you upload or drop here go into ${folder}.`,
  cancelled: 'Cancelled. Nothing was sent.',
  cancel: 'Cancel',
  /** *Cancel*'s accessible name, which starts with the word it shows. */
  cancelLabel: (name: string) => `Cancel ${name}`,
  retry: 'Try again',
  /** *Try again*'s accessible name, which starts with the words it shows. */
  retryLabel: (name: string) => `Try again ${name}`,
  clear: 'Clear finished',
  /** One line the live log says when a file is done: its name and what became of it. */
  result: (name: string, text: string) => `${name}: ${text}`,
  /**
   * Asked before a link to another page of the site is followed while a file is sent or waits; *OK* leaves, *Cancel*
   * stays. The browser's own question, on a reload or a close, has the browser's words: no page can set them.
   */
  leave: 'Leave Cloud? The files still on their way to your Saved Messages won’t be sent.',
} as const;

/** Why a file was refused before a byte of it was sent (#701), and what the person can do instead. */
export function uploadRefusalText(refusal: UploadRefusalReason): string {
  switch (refusal.reason) {
    case 'empty':
      return 'This file is empty. Telegram keeps no empty file, so it wasn’t sent.';
    case 'too-large':
      return refusal.premium
        ? 'This file is too large. Telegram takes files of up to 4 GB, so it wasn’t sent.'
        : 'This file is too large. Telegram takes files of up to 2 GB, or 4 GB with Telegram Premium, so it wasn’t sent.';
    case 'folder':
      return 'This is a folder. Choose the files inside it to upload them.';
  }
}

/** Why a file didn't finish sending (#701), and what the person can do next. */
export function uploadFailureText(failure: UploadItemFailure): string {
  switch (failure.kind) {
    case 'network':
      return 'The upload broke off. Check your internet connection and try again. Nothing was sent.';
    case 'flood':
      return `Telegram asks to wait ${waitText(failure.waitSeconds)} before Cloud sends this file. Nothing was sent; try again after that.`;
    case 'refused':
      return 'Telegram refused this file, so it wasn’t sent.';
    case 'unreadable':
      return 'The browser couldn’t read this file from your computer, so it wasn’t sent. It may have been moved, changed or deleted.';
  }
}

/** The person's folders (#702): one small file in their own Saved Messages, never on Xomoni's server. */
export const FOLDERS = {
  heading: 'Folders',
  new: 'New folder',
  loading: 'Reading your folders…',
  /** No folder yet: the files are listed as before. */
  none: 'No folders yet. Make one with New folder, then put files in it with Move to.',
  /** How many files a folder holds, on its row. */
  count: (count: number) => counted(count, 'file'),
  /** A folder's row, which opens it: its name and how many files it holds. */
  row: (name: string, count: number) => `${name}, ${counted(count, 'file')}`,
  /** The button of a folder's menu, which shows no words: what it offers. */
  actions: (name: string) => `Rename or delete ${name}`,
  rename: 'Rename',
  delete: 'Delete',
  /** The way back from a folder (a breadcrumb), and its landmark's name. */
  allFiles: 'All files',
  where: 'Where you are in Cloud',
  empty: 'This folder is empty. Put files in it with Move to, or upload files while it is open.',
  end: 'That’s all the files in this folder.',
  /** The top level when every file read so far is in a folder. */
  allInFolders: 'Every file listed so far is in a folder.',
  move: 'Move to',
  /** *Move to*'s accessible name, which starts with the words it shows. */
  moveLabel: (name: string) => `Move to, ${name}`,
  /** *Try again* on a move that failed: its accessible name, which starts with the words it shows. */
  retryLabel: (name: string) => `Try again ${name}`,
  topLevel: 'No folder (top level)',
  newer:
    'Your folders were changed by a newer version of Xomoni, so this page can’t show or change them. Reload the page to see them.',
  loadNetwork:
    'Cloud couldn’t read your folders from Telegram, so every file is listed below. Check your internet connection and try again.',
  loadFlood: (seconds: number) =>
    `Telegram asks to wait ${waitText(seconds)} before Cloud reads your folders. Until then, every file is listed below.`,
  loadRefused: 'Telegram refused Cloud’s folder file, so every file is listed below. Try again later.',
  retry: 'Try again',
  /** The live region inside a folder. */
  listed: (count: number, name: string, end: boolean) =>
    `${counted(count, 'file')} in ${name}.${end ? ' That’s all.' : ''}`,
} as const;

/** The dialogs that make, rename and delete a folder (#702). */
export const FOLDER_DIALOG = {
  createTitle: 'New folder',
  renameTitle: (name: string) => `Rename ${name}`,
  name: 'Name',
  create: 'Create',
  creating: 'Creating…',
  rename: 'Rename',
  renaming: 'Renaming…',
  cancel: 'Cancel',
  retry: 'Try again',
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteText: (count: number) =>
    count === 0
      ? 'The folder is empty. Deleting it deletes no file.'
      : `Its ${counted(count, 'file')} stay${count === 1 ? 's' : ''} in your Saved Messages and go${count === 1 ? 'es' : ''} back to the top level of Cloud. Deleting a folder never deletes a file.`,
  delete: 'Delete folder',
  deleting: 'Deleting…',
} as const;

/** Why a change to the folders was refused (#702), with nothing written. */
export function folderProblemText(problem: FolderChangeProblem | 'full'): string {
  switch (problem) {
    case 'empty':
      return 'The folder needs a name.';
    case 'too-long':
      return `A folder’s name can have up to ${String(FOLDER_NAME_MAX)} characters.`;
    case 'taken':
      return 'A folder of that name already exists.';
    case 'gone':
      return 'That folder is gone: it was deleted, perhaps on another device.';
    case 'too-many':
      return `You have ${String(FOLDERS_MAX)} folders, the most Cloud keeps. Delete one to make another.`;
    case 'full':
      return 'Cloud’s folder file is full. Delete a folder, or move files out of folders, to make room.';
  }
}

/** Why a change to the folders failed (#702): Telegram's reason, and what the person can do. */
export function folderFailureText(problem: FolderIndexProblem): string {
  switch (problem.kind) {
    case 'network':
      return 'Telegram couldn’t be reached. Check your internet connection and try again.';
    case 'flood':
      return `Telegram asks to wait ${waitText(problem.waitSeconds)} before Cloud changes your folders. Try again after that.`;
    case 'refused':
      return 'Telegram refused Cloud’s folder file.';
  }
}

/** A change under way, as the live region says it. */
export function folderWorkingText(ask: FolderAsk): string {
  switch (ask.kind) {
    case 'create':
      return `Making the folder ${ask.name}…`;
    case 'rename':
      return `Renaming ${ask.was} to ${ask.name}…`;
    case 'delete':
      return `Deleting the folder ${ask.name}…`;
    case 'move':
      return ask.to ? `Moving ${ask.file.name} to ${ask.to.name}…` : `Moving ${ask.file.name} to the top level…`;
  }
}

/** A change kept, as the live region says it. */
export function folderDoneText(ask: FolderAsk): string {
  switch (ask.kind) {
    case 'create':
      return `Folder ${ask.name} made.`;
    case 'rename':
      return `Folder ${ask.was} renamed ${ask.name}.`;
    case 'delete':
      return `Folder ${ask.name} deleted. Its files are back at the top level.`;
    case 'move':
      return ask.to ? `${ask.file.name} moved to ${ask.to.name}.` : `${ask.file.name} moved to the top level.`;
  }
}

/** A change that didn't happen, before its reason: what stayed as it was. */
export function folderNotDoneText(ask: FolderAsk): string {
  switch (ask.kind) {
    case 'create':
      return `The folder ${ask.name} wasn’t made.`;
    case 'rename':
      return `${ask.was} wasn’t renamed.`;
    case 'delete':
      return `${ask.name} wasn’t deleted.`;
    case 'move':
      return `${ask.file.name} wasn’t moved.`;
  }
}
