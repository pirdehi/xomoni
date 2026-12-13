'use server';
// My Cloud's Server Actions (ADR-0067 §4, §5): keeping, opening and forgetting the person's Telegram session under the
// server's lock. The browser locks the session with the person's passphrase first; these actions only ever see that
// envelope, never the session or the passphrase, and never talk to Telegram. Each checks the session again; keeping
// and opening also check the brand book's switch and that My Cloud is set up. Their work is in `vault.ts`; they are
// here because a page may call the server only through this file.
import {
  type ForgetMyCloudSessionResult,
  type OpenMyCloudSessionResult,
  type SaveMyCloudSessionResult,
  forgetMyCloudSessionWork,
  openMyCloudSessionWork,
  saveMyCloudSessionWork,
} from './vault';

export type { ForgetMyCloudSessionResult, OpenMyCloudSessionResult, SaveMyCloudSessionResult } from './vault';

/**
 * Keeps `envelope` (the string `SessionLock.lock` made) for the signed-in person, replacing any earlier one. `invalid`
 * for anything but exactly one envelope, checked before it is parsed; `unavailable` while My Cloud isn't set up.
 */
export async function saveMyCloudSession(envelope: string): Promise<SaveMyCloudSessionResult> {
  return saveMyCloudSessionWork(envelope);
}

/**
 * Hands the signed-in person their stored envelope, counting one unlock: `none` with nothing stored (no unlock
 * counted), `rate-limited` after 10 in an hour, `unreadable` when the server's lock no longer opens it (connect again).
 */
export async function openMyCloudSession(): Promise<OpenMyCloudSessionResult> {
  return openMyCloudSessionWork();
}

/** Deletes the signed-in person's stored session; works even while My Cloud isn't available. */
export async function forgetMyCloudSession(): Promise<ForgetMyCloudSessionResult> {
  return forgetMyCloudSessionWork();
}
