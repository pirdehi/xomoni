// The person's own brand data (#547, ADR-0050): whether they have any, downloading it and deleting it. The store works
// with the person's own session, so it reads and deletes only the caller's rows; nothing here takes another person's
// id from a request. The export's limit is checked before the database is asked.
import {
  type DeleteProblem,
  type ExportProblem,
  brandExportFileName,
  isBrandExport,
  isDeleteConfirmed,
} from '../domain/my-data';

/** The database's side of a person's brand data, always as the signed-in person (Row Level Security, ADR-0050). */
export interface BrandDataStore {
  /** Whether `userId` has a brand profile, the row every brand journey starts with; null when it couldn't be read. */
  hasBrandData(userId: string): Promise<boolean | null>;
  /** All of the caller's brand data as the database writes it (`brand_export_my_data()`), or null when it failed. */
  exportMyData(): Promise<unknown>;
  /** Deletes all of the caller's brand data in one transaction (`brand_delete_my_data()`); false when it failed. */
  deleteMyData(): Promise<boolean>;
}

/** A rate limit's answer to one attempt: go ahead, or wait this long first. */
export type Allowance = { allowed: true } | { allowed: false; retryAfterMs: number };

/**
 * Whether the account page shows the brand data card: only when the person has brand data. When that can't be read,
 * no: the card never claims data it couldn't see, and the page still loads.
 */
export async function showsBrandDataCard(
  store: Pick<BrandDataStore, 'hasBrandData'>,
  userId: string,
): Promise<boolean> {
  return (await store.hasBrandData(userId)) === true;
}

/** A download: the file's name and its JSON, or why there is none (with how long to wait, for `too_many`). */
export type ExportOutcome =
  | { ok: true; fileName: string; json: string }
  | { ok: false; problem: 'too_many'; retryAfterMs: number }
  | { ok: false; problem: Extract<ExportProblem, 'unavailable'> };

/**
 * Exports the signed-in person's brand data as a file: at most as often as `allow` lets `userId`, which is asked
 * first, so a refused download never reaches the database. An answer that isn't the export this site knows is
 * `unavailable`, never passed on.
 */
export async function exportBrandData(
  deps: { store: Pick<BrandDataStore, 'exportMyData'>; allow: (userId: string) => Allowance; now: () => Date },
  userId: string,
): Promise<ExportOutcome> {
  const allowance = deps.allow(userId);
  if (!allowance.allowed) return { ok: false, problem: 'too_many', retryAfterMs: allowance.retryAfterMs };
  const data = await deps.store.exportMyData();
  if (!isBrandExport(data)) return { ok: false, problem: 'unavailable' };
  return { ok: true, fileName: brandExportFileName(deps.now()), json: `${JSON.stringify(data, null, 2)}\n` };
}

/** A deletion: done, or why not. */
export type DeleteOutcome =
  { ok: true } | { ok: false; problem: Extract<DeleteProblem, 'not_confirmed' | 'unavailable'> };

/**
 * Deletes the signed-in person's brand data, only when `typed` is the confirming word exactly; otherwise the database
 * isn't asked at all.
 */
export async function deleteBrandData(
  store: Pick<BrandDataStore, 'deleteMyData'>,
  typed: unknown,
): Promise<DeleteOutcome> {
  if (!isDeleteConfirmed(typed)) return { ok: false, problem: 'not_confirmed' };
  return (await store.deleteMyData()) ? { ok: true } : { ok: false, problem: 'unavailable' };
}
