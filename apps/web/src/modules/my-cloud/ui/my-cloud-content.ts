// My Cloud's words (#698, ADR-0069), in one place so the page and its tests say the same. Plain and exact: what Xomoni
// keeps (only the session, locked twice), what it never keeps (files, names, messages), where a password goes, and
// that Xomoni isn't Telegram (the Telegram API's terms). No promise of a date, and no made-up data.
import { PASSPHRASE_MAX, PASSPHRASE_MIN, type PassphraseProblem } from '../domain/envelope';
import { UNLOCKS_PER_HOUR } from '../domain/limits';
import type { FileKind } from '../domain/files';
import type { MyCloudNotice, SaveProblem, UnlockFormProblem } from '../client/my-cloud-machine';

/** The page's title: Xomoni's own name for the place, never Telegram's (the Telegram API's terms, 2.3). */
export const MY_CLOUD_TITLE = 'My Cloud';

/** The line the Telegram API's terms ask for, on every step that talks to Telegram. */
export const NOT_AFFILIATED = 'My Cloud uses the Telegram API. Xomoni isn’t affiliated with Telegram.';

/** When the server has no Telegram app or seal key yet. */
export const UNAVAILABLE = {
  heading: 'Not available yet',
  text: 'My Cloud isn’t available yet. Once it is, it will show your Telegram Saved Messages here.',
} as const;

/** The introduction, before anything is kept. */
export const INTRO = {
  heading: 'Your Telegram Saved Messages, here',
  lead: 'My Cloud shows the files you keep in your Telegram Saved Messages, your own free cloud on Telegram, here in Xomoni.',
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
  heading: 'Choose a My Cloud passphrase',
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
  unauthenticated: 'Your Xomoni sign-in has ended. Sign in again, then connect My Cloud.',
  unavailable: 'My Cloud isn’t available right now, so nothing was saved. Try again later.',
  passphrase: `Choose a passphrase of ${String(PASSPHRASE_MIN)} to ${String(PASSPHRASE_MAX)} characters.`,
  failed: 'My Cloud couldn’t save your connection. Check your internet connection and try again.',
};

/** The unlock step, for a session kept on Xomoni's server but not open in this page. */
export const UNLOCK = {
  heading: 'Unlock My Cloud',
  text: 'Your Telegram connection is saved, locked with your passphrase. Type it to open My Cloud in this browser.',
  label: 'Passphrase',
  empty: 'Type your passphrase.',
  submit: 'Unlock',
  busy: 'Unlocking…',
  unlocking: 'Unlocking My Cloud…',
  forgot: 'Forgot your passphrase?',
  forgotNote: 'Connect again with a QR code and choose a new passphrase: the new connection replaces the saved one.',
} as const;

/** Why the kept session didn't open (the ones the unlock form shows; `none` and `ended` go back to the start). */
export const UNLOCK_PROBLEMS: Readonly<Record<UnlockFormProblem, string>> = {
  'wrong-passphrase': 'That passphrase doesn’t open it. Check it and try again.',
  'rate-limited': `My Cloud was unlocked ${String(UNLOCKS_PER_HOUR)} times in the last hour, the most it allows. Try again later.`,
  network: 'Telegram can’t be reached right now. Check your internet connection and try again.',
  unauthenticated: 'Your Xomoni sign-in has ended. Sign in again, then unlock My Cloud.',
  unavailable: 'My Cloud isn’t available right now. Try again later.',
  failed: 'My Cloud couldn’t open your connection. Try again.',
  'load-failed':
    'My Cloud couldn’t load its connection to Telegram. Check your internet connection and try again, or reload the page.',
};

/** What the start says after something happened. */
export const NOTICES: Readonly<Record<MyCloudNotice, string>> = {
  ended:
    'Your Telegram connection ended, so Xomoni deleted its locked copy. Your files are still in Telegram. Connect again to use My Cloud.',
  disconnected:
    'Disconnected. Telegram ended Xomoni’s session, and Xomoni deleted its locked copy. Your files stay in your Saved Messages.',
  'disconnected-here':
    'Xomoni deleted its locked copy, but couldn’t reach Telegram to end the session. To end it, open Telegram › Settings › Devices and end Xomoni’s session.',
  'sign-in-failed': 'Signing in to Telegram didn’t finish. Try connecting again.',
  'load-failed':
    'My Cloud couldn’t load its connection to Telegram. Check your internet connection and try again, or reload the page.',
  locked: 'My Cloud is locked in this browser. Your passphrase opens it again.',
};

/** The connected step. */
export const CONNECTED = {
  heading: 'Connected',
  text: 'My Cloud is connected to your Telegram Saved Messages in this browser.',
  lock: 'Lock',
  lockNote: 'Lock closes the connection in this browser. Your passphrase opens it again.',
  disconnect: 'Disconnect',
  disconnecting: 'Disconnecting…',
  status: 'My Cloud is connected.',
} as const;

/** The dialog that confirms *Disconnect*. */
export const DISCONNECT_DIALOG = {
  title: 'Disconnect My Cloud?',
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
 * How long Telegram asked My Cloud to wait, as people say it: seconds under a minute, else minutes under two hours,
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
  text: 'The files in your Telegram Saved Messages, newest first. My Cloud reads them straight from Telegram; Xomoni never receives them.',
  loading: 'Reading your files from Telegram…',
  loadingMore: 'Reading more files…',
  more: 'Show more',
  end: 'That’s all your files.',
  empty: 'No files in your Saved Messages yet',
  emptyNote: 'Files you send to your Saved Messages in Telegram show here.',
  network: 'My Cloud couldn’t read your files from Telegram. Check your internet connection and try again.',
  flood: (seconds: number) => `Telegram asks to wait ${waitText(seconds)} before My Cloud reads your files again.`,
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
