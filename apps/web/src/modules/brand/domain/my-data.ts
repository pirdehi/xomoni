// A person's own brand data (#547, ADR-0050, decision 7): downloading all of it as one JSON file and deleting all of
// it. Pure: the word that confirms a deletion, the file's name and shape, the download's limit, and what each outcome
// says. The database does the work, with the person's own session (`brand_export_my_data()`,
// `brand_delete_my_data()`), so nobody's data but the caller's is ever read or deleted.

/** The word a person types, exactly, to confirm deleting their brand data. */
export const BRAND_DELETE_WORD = 'delete';

/** Whether `typed`, from the confirmation's field, is exactly {@link BRAND_DELETE_WORD}: no other case, no spaces. */
export function isDeleteConfirmed(typed: unknown): boolean {
  return typed === BRAND_DELETE_WORD;
}

/** The export's `format`, as `brand_export_my_data()` writes it. */
export const BRAND_EXPORT_FORMAT = 'xomoni-brand-export';

/** The only version of the export there is so far. */
export const BRAND_EXPORT_VERSION = 1;

/** The export as the database writes it: its format and version, then each part of the brand data. */
export interface BrandExport {
  /** Always {@link BRAND_EXPORT_FORMAT}. */
  format: typeof BRAND_EXPORT_FORMAT;
  /** Always {@link BRAND_EXPORT_VERSION} for now. */
  version: number;
  /** The profile, tests, interview, analyses, books, coach, events and AI usage, as the database wrote them. */
  [part: string]: unknown;
}

/** Whether `value` is an export of the format and version this site knows; anything else is never handed to anyone. */
export function isBrandExport(value: unknown): value is BrandExport {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const body = value as Record<string, unknown>;
  return body.format === BRAND_EXPORT_FORMAT && body.version === BRAND_EXPORT_VERSION;
}

/** `xomoni-brand-data-YYYY-MM-DD.json`, with the day `at` falls on in UTC, the server's clock. */
export function brandExportFileName(at: Date): string {
  return `xomoni-brand-data-${at.toISOString().slice(0, 10)}.json`;
}

const FILE_NAME = /^xomoni-brand-data-\d{4}-\d{2}-\d{2}\.json$/;

/**
 * The file's name from a download's `Content-Disposition` header, when it is one {@link brandExportFileName} makes;
 * null for anything else, so a header can't name a file of another kind or path.
 */
export function fileNameFromDisposition(header: string | null): string | null {
  const name = /filename="([^"]+)"/.exec(header ?? '')?.[1];
  return name && FILE_NAME.test(name) ? name : null;
}

/**
 * How often a person may download their brand data: at most `max` times in any `minutes` minutes. The export reads
 * every row they have, so the limit keeps a stuck button or a script from running it again and again.
 */
export const BRAND_EXPORT_LIMIT = { max: 5, minutes: 10 } as const;

/** Why a download didn't happen. */
export type ExportProblem = 'signed_out' | 'too_many' | 'unavailable' | 'network';

/** Why a deletion didn't happen. */
export type DeleteProblem = 'not_confirmed' | 'unavailable' | 'network';

/** What the account page says when a download didn't happen. */
export const EXPORT_MESSAGES: Record<ExportProblem, string> = {
  signed_out: 'Your session has ended. Sign in again to download your brand data.',
  too_many: `You downloaded your brand data ${String(BRAND_EXPORT_LIMIT.max)} times in the last ${String(BRAND_EXPORT_LIMIT.minutes)} minutes. Try again in a few minutes.`,
  unavailable: 'We couldn’t prepare your brand data just now. Try again in a moment.',
  network: 'We couldn’t reach Xomoni. Check your connection and try again.',
};

/** What the account page says when a deletion didn't happen. */
export const DELETE_MESSAGES: Record<DeleteProblem, string> = {
  not_confirmed: `Type ${BRAND_DELETE_WORD} to confirm. Nothing was deleted.`,
  unavailable: 'We couldn’t delete your brand data just now. Nothing was deleted. Try again in a moment.',
  network:
    'We couldn’t reach Xomoni. Check your connection, then reload this page to see whether your brand data is still there.',
};
