// The server's side of the two locks (ADR-0069 §4): keeping, opening and forgetting a person's locked Telegram
// session. The browser sends an envelope it locked with the person's passphrase; this seals it again with the server's
// key and stores it, opens it again for its owner within the unlock limit, and deletes it. Nothing here can read the
// session itself: it only ever holds the envelope, and it never logs it or the sealed value. Pure use cases over the
// `Sealer` and `SessionStore` ports, so they are tested without Next.js or Supabase.
import { ENVELOPE_MAX_LENGTH, parseEnvelope, serializeEnvelope } from '../domain/envelope';
import type { Sealer, SessionStore } from './ports';

/** What keeping an envelope gave: `invalid` for anything that isn't exactly one, `failed` when it couldn't be stored. */
export type SaveSessionOutcome = { ok: true } | { ok: false; error: 'invalid' | 'failed'; detail?: string };

/**
 * What opening the stored envelope gave: `none` with no row (no unlock counted), `rate-limited` past
 * `UNLOCKS_PER_HOUR`, `unreadable` when the server's lock or the envelope inside it doesn't open for this account (key
 * gone, tampered, another account's), `failed` when the database couldn't be asked.
 */
export type OpenSessionOutcome =
  | { ok: true; envelope: string }
  | { ok: false; error: 'none' | 'rate-limited' | 'unreadable' | 'failed'; detail?: string };

/** What forgetting gave: `failed` only when the database couldn't delete the row. No row is not an error. */
export type ForgetSessionOutcome = { ok: true } | { ok: false; error: 'failed'; detail?: string };

/** The ports the server's lock needs for one request, as the signed-in person. */
export interface VaultDeps {
  readonly sealer: Sealer;
  readonly store: SessionStore;
}

/** A thrown value's message, for the server's log only: adapters put no sealed value or envelope in theirs. */
const detailOf = (error: unknown): string => (error instanceof Error ? error.message : 'unknown error');

/**
 * Keeps `envelope` for `userId`: refuses anything but a string of at most `ENVELOPE_MAX_LENGTH` characters that
 * `parseEnvelope` reads, before parsing it; seals its canonical form with the current key; and saves it in place of
 * any earlier row.
 */
export async function saveSession(deps: VaultDeps, userId: string, envelope: unknown): Promise<SaveSessionOutcome> {
  if (typeof envelope !== 'string' || envelope.length > ENVELOPE_MAX_LENGTH) return { ok: false, error: 'invalid' };
  const parsed = parseEnvelope(envelope);
  if (!parsed) return { ok: false, error: 'invalid' };
  try {
    const { sealed, keyVersion } = deps.sealer.seal(serializeEnvelope(parsed), userId);
    await deps.store.put({ sealed, keyVersion });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: 'failed', detail: detailOf(error) };
  }
}

/**
 * Opens `userId`'s stored envelope, in this order: the row (none: `none`, and no unlock is counted), one unlock from
 * the limit (`rate-limited`), then the server's lock and the envelope's shape (`unreadable`).
 */
export async function openSession(deps: VaultDeps, userId: string): Promise<OpenSessionOutcome> {
  try {
    const row = await deps.store.get();
    if (!row) return { ok: false, error: 'none' };
    if (!(await deps.store.takeUnlock())) return { ok: false, error: 'rate-limited' };
    const envelope = deps.sealer.open(row.sealed, row.keyVersion, userId);
    if (envelope === null || !parseEnvelope(envelope)) return { ok: false, error: 'unreadable' };
    return { ok: true, envelope };
  } catch (error) {
    return { ok: false, error: 'failed', detail: detailOf(error) };
  }
}

/** Deletes the signed-in person's row. Needs no key: a person can always remove what Xomoni keeps. */
export async function forgetSession(store: SessionStore): Promise<ForgetSessionOutcome> {
  try {
    await store.remove();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: 'failed', detail: detailOf(error) };
  }
}
