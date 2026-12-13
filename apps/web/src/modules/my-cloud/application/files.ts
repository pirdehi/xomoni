// Reading the files in Saved Messages for My Cloud's list (#699, ADR-0067 §2): one page at a time, through the open
// connection, in the browser. Nothing read here is sent to Xomoni's server or kept in the browser's storage.
import { type FilesCursor, type FilesPage, ListFilesError, type ListFilesFailure } from '../domain/files';
import type { TelegramCloud } from './ports';

/** What reading a page of files came to: the page, or why it couldn't be read. */
export type ReadFilesOutcome = { ok: true; page: FilesPage } | { ok: false; failure: ListFilesFailure };

/**
 * The most calls one read makes while Telegram's answers hold no file (a history of text messages): the list asks
 * again after that, so a long run of messages without files never holds the page in one endless read.
 */
export const EMPTY_PAGES_PER_READ = 10;

/**
 * The next page of files from `cursor` (null for the newest). A page without files that isn't the last is read past,
 * up to `EMPTY_PAGES_PER_READ` calls, so the person sees files or the end rather than an empty page. A failure that
 * isn't a `ListFilesError` reads as `network`: Telegram couldn't be reached or answered with an error.
 */
export async function readFilesPage(cloud: TelegramCloud, cursor: FilesCursor): Promise<ReadFilesOutcome> {
  let from = cursor;
  try {
    for (let call = 1; ; call += 1) {
      const page = await cloud.listFiles(from);
      if (page.files.length > 0 || page.next === null || page.next === from || call >= EMPTY_PAGES_PER_READ) {
        return { ok: true, page };
      }
      from = page.next;
    }
  } catch (error) {
    return { ok: false, failure: error instanceof ListFilesError ? error.failure : { kind: 'network' } };
  }
}
