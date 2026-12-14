// Sending one file from the person's computer to their Saved Messages (#701, ADR-0069 §8). Pure over its port: the
// open connection (`TelegramCloud.uploadFile`). The file is checked against Telegram's rules before a byte is sent
// (`uploadProblem`: an empty file, or one over the account's limit), goes under the name `uploadName` gives it, and
// every way it can end is named: sent, refused, failed with Telegram's or the browser's reason, or cancelled. The
// queue of files, the account's Premium flag and the folders a drop holds are the page's (`client/`, `ui/`).
import type { CloudFile } from '../domain/files';
import { UploadError, type UploadFailure, type UploadProblem, uploadName, uploadProblem } from '../domain/upload';
import { isAbortError } from './open-file';
import type { TelegramCloud } from './ports';

/** Why a file is refused before a byte is sent: Telegram keeps no empty file, nor one over the account's limit. */
export type UploadRefusal = NonNullable<UploadProblem>;

/** What sending a file came to. */
export type UploadOutcome =
  /** In Saved Messages: the new file, as the list shows it. */
  | { kind: 'sent'; file: CloudFile }
  /** Refused before a byte was sent. */
  | { kind: 'refused'; refusal: UploadRefusal }
  /** Didn't finish: Telegram's reason, or the browser couldn't read the file. Nothing is left in Saved Messages. */
  | { kind: 'failed'; failure: UploadFailure }
  /** The person cancelled it: nothing is left in Saved Messages. */
  | { kind: 'cancelled' };

/** How a file is sent: the account's limit, and how the send is cancelled and followed. */
export interface UploadFileOptions {
  /** Whether the account has Telegram Premium, whose limit is larger (`uploadMaxBytes`). */
  premium: boolean;
  /** Aborts the send. */
  signal: AbortSignal;
  /** The bytes sent so far. */
  onProgress?: (sentBytes: number) => void;
}

/** True once `signal` has aborted; read through a call, as it changes while the file is sent. */
function aborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

/**
 * Sends `file`, chosen as `name`, to Saved Messages under `uploadName(name)`. An empty file, or one over the account's
 * limit, is refused before anything is sent. Every other end is named: `UploadError`'s failure, `cancelled` once
 * `signal` aborts (an `AbortError`), and `network` for any other error, as nothing else says what happened.
 */
export async function uploadCloudFile(
  cloud: Pick<TelegramCloud, 'uploadFile'>,
  file: Blob,
  name: string,
  options: UploadFileOptions,
): Promise<UploadOutcome> {
  const refusal = uploadProblem(file.size, options.premium);
  if (refusal) return { kind: 'refused', refusal };
  const { signal, onProgress } = options;
  if (aborted(signal)) return { kind: 'cancelled' };
  try {
    const sent = await cloud.uploadFile(file, uploadName(name), { signal, onProgress });
    return { kind: 'sent', file: sent };
  } catch (error) {
    if (isAbortError(error) || aborted(signal)) return { kind: 'cancelled' };
    if (error instanceof UploadError) return { kind: 'failed', failure: error.failure };
    return { kind: 'failed', failure: { kind: 'network' } };
  }
}
