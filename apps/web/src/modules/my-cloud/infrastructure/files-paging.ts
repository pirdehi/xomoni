// How a page of files is cut from Saved Messages' history (#699), shared by the real Telegram adapter and the fake, so
// both page alike: the end-to-end tests then prove the paging the person gets. Pure, but for the history it is given.
import { FILES_PER_PAGE, type CloudFile, type FilesCursor, type FilesPage } from '../domain/files';

/** Messages asked of Saved Messages' history in one request: Telegram's own maximum. */
export const HISTORY_PAGE = 100;

/** History requests one `listFiles` call makes at most, so a history of text alone can't keep it reading. */
export const HISTORY_REQUESTS_PER_CALL = 5;

/**
 * One page of files, newest first, below message `cursor` (null: from the newest). `readHistory(offsetId)` gives up
 * to `HISTORY_PAGE` messages older than `offsetId` (0: the newest), newest first, and an empty list at the end;
 * `fileOf` gives a message's file, or null for a message that holds none. Reads at most `HISTORY_REQUESTS_PER_CALL`
 * requests and stops once `FILES_PER_PAGE` files are found. A file that doesn't fit is never dropped: `next` is then
 * the id of the last file returned, and the next call reads history again from there. So a page may hold fewer files
 * while `next` isn't null, and `next` is null only once the history is empty. Errors of `readHistory` pass through.
 */
export async function collectFiles<M extends { id: number }>(
  cursor: FilesCursor,
  readHistory: (offsetId: number) => Promise<readonly M[]>,
  fileOf: (message: M) => CloudFile | null,
): Promise<FilesPage> {
  const files: CloudFile[] = [];
  let offset = cursor ?? 0;
  for (let request = 0; request < HISTORY_REQUESTS_PER_CALL; request += 1) {
    const messages = await readHistory(offset);
    const last = messages[messages.length - 1];
    if (!last) return { files, next: null };
    for (const message of messages) {
      const file = fileOf(message);
      if (!file) continue;
      const lastFile = files[files.length - 1];
      if (files.length === FILES_PER_PAGE && lastFile) return { files, next: lastFile.id };
      files.push(file);
    }
    offset = last.id;
    if (files.length === FILES_PER_PAGE) break;
  }
  return { files, next: offset };
}
