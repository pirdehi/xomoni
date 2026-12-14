// Saving where the browser keeps no folder of its own (#700, ADR-0067 §7): Safari, Firefox and phones. The bytes are
// gathered in memory, at most `DEVICE_DOWNLOAD_MAX`, then handed to the browser as a normal download under the file's
// safe name. The download never opens as a page: the file has no type, and the link only downloads.
import type { DeviceDownload } from '../application/ports';
import { DEVICE_DOWNLOAD_MAX, SaveError } from '../domain/saving';

/** How long the download's object URL stays after the click, for the browser to read it (Safari reads it late). */
export const DOWNLOAD_URL_LIFETIME_MS = 60_000;

/** How many bytes are gathered as chunks before they are folded into a `Blob`, which the browser may keep on disk. */
const FOLD_BYTES = 8 * 1024 * 1024;

/** What `browserDeviceDownload` uses. Each defaults to the browser's own; tests replace them. */
export interface DeviceDownloadOptions {
  /** The page the download link is put in for its click. */
  document?: () => Document;
  createObjectURL?: (file: File) => string;
  revokeObjectURL?: (url: string) => void;
  /** Runs `release` after `ms`. Default: `setTimeout`. */
  later?: (release: () => void, ms: number) => void;
}

function cancelled(): DOMException {
  return new DOMException('The download was cancelled.', 'AbortError');
}

/**
 * The browser's own download (`DeviceDownload`). `download` gathers the chunks, checking the cancel between them, and
 * stops with `SaveError` `too-large` once they pass `DEVICE_DOWNLOAD_MAX` (the listed size is checked before, by
 * `openCloudFile`; this holds even when Telegram sends more). Then it clicks a hidden `<a download>` to an object URL of
 * a `File` named `name` with no type, removes the link at once and the URL after `DOWNLOAD_URL_LIFETIME_MS`, and
 * returns the file, so the page can show it too. A failure of the chunks (Telegram's `SaveError`, `AbortError`) passes
 * on unchanged and starts no download.
 */
export function browserDeviceDownload(options: DeviceDownloadOptions = {}): DeviceDownload {
  const page = options.document ?? (() => document);
  const createObjectURL = options.createObjectURL ?? ((file: File) => URL.createObjectURL(file));
  const revokeObjectURL = options.revokeObjectURL ?? ((url: string) => URL.revokeObjectURL(url));
  const later = options.later ?? ((release: () => void, ms: number) => void setTimeout(release, ms));

  return {
    async download(name, chunks, signal) {
      // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
      const aborted = () => signal.aborted;
      if (aborted()) throw cancelled();
      const folded: Blob[] = [];
      let parts: Uint8Array<ArrayBuffer>[] = [];
      let partBytes = 0;
      let size = 0;
      for await (const chunk of chunks) {
        if (aborted()) throw cancelled();
        size += chunk.byteLength;
        if (size > DEVICE_DOWNLOAD_MAX) throw new SaveError({ kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX });
        // A copy: the chunk's memory may be the sender's to reuse, and these are kept until the end.
        parts.push(new Uint8Array(chunk));
        partBytes += chunk.byteLength;
        if (partBytes >= FOLD_BYTES) {
          folded.push(new Blob(parts));
          parts = [];
          partBytes = 0;
        }
      }
      if (aborted()) throw cancelled();
      const file = new File([...folded, ...parts], name);
      const url = createObjectURL(file);
      const link = page().createElement('a');
      link.href = url;
      link.download = name;
      link.hidden = true;
      page().body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        later(() => revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
      }
      return file;
    },
  };
}
