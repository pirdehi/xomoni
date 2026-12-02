// Downloading the person's brand data in their browser (#547): the account page asks the site's own route
// (`GET /api/brand/export`, same origin, with the session cookie) and saves what it answers as a file, so a failure is
// said on the page instead of opening an error in the tab. The file is made on this computer from the answer; nothing
// is sent anywhere else.
import { type ExportProblem, brandExportFileName, fileNameFromDisposition } from '../domain/my-data';

/** The site's download route. */
export const BRAND_EXPORT_URL = '/api/brand/export';

/** A download in the browser: the file and its name, or why there is none. */
export type DownloadOutcome = { ok: true; file: Blob; fileName: string } | { ok: false; problem: ExportProblem };

/** The route's status, as the account page tells it. */
function problemOf(status: number): ExportProblem {
  if (status === 401) return 'signed_out';
  if (status === 429) return 'too_many';
  return 'unavailable';
}

/**
 * Asks the site for the signed-in person's brand data. The file's name is the one the route gives, when it is one the
 * site makes, else today's on this computer's clock.
 */
export async function fetchBrandExport(fetcher: typeof fetch = fetch): Promise<DownloadOutcome> {
  let response: Response;
  try {
    response = await fetcher(BRAND_EXPORT_URL, { credentials: 'same-origin', cache: 'no-store' });
  } catch {
    return { ok: false, problem: 'network' };
  }
  if (!response.ok) return { ok: false, problem: problemOf(response.status) };
  try {
    const file = await response.blob();
    const fileName =
      fileNameFromDisposition(response.headers.get('content-disposition')) ?? brandExportFileName(new Date());
    return { ok: true, file, fileName };
  } catch {
    return { ok: false, problem: 'network' };
  }
}

/**
 * Saves `file` as `fileName` through the browser's own download, from an object URL that is let go right after. Works
 * under the site's Content-Security-Policy and Trusted Types: no script and no HTML is made.
 */
export function saveFile(file: Blob, fileName: string, doc: Document = document): void {
  const url = URL.createObjectURL(file);
  const link = doc.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.hidden = true;
  doc.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Some browsers read the URL just after the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
