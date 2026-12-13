import 'server-only';
// The work of My Cloud's Server Actions (ADR-0067 §4, §5), with what they need from the request injected so tests run
// without Next.js: the brand book's switch and the signed-in person (the brand module's own checks, ADR-0067 §13),
// My Cloud's settings, and the store on the person's own Supabase session. `actions.ts` only calls these. Nothing here
// logs an envelope or a sealed value: a failure logs the action and the adapter's error, which carries neither.
import { notFound } from 'next/navigation';
import { brandDeps } from '@/modules/brand/server/access';
import { createServerSupabase } from '@/shared/supabase/server';
import type { SessionStore } from '../application/ports';
import { forgetSession, openSession, saveSession } from '../application/session-vault';
import type { MyCloudConnection, SealKeys } from '../domain/settings';
import { createSealer } from '../infrastructure/seal';
import { supabaseSessionStore } from '../infrastructure/supabase-sessions';
import { currentMyCloudConnection, currentSealKeys } from './config';

/** What `saveMyCloudSession` answers. */
export type SaveMyCloudSessionResult =
  { ok: true } | { ok: false; error: 'unauthenticated' | 'unavailable' | 'invalid' | 'failed' };

/** What `openMyCloudSession` answers: the person's locked envelope, for the browser to open with the passphrase. */
export type OpenMyCloudSessionResult =
  | { ok: true; envelope: string }
  | { ok: false; error: 'unauthenticated' | 'unavailable' | 'none' | 'rate-limited' | 'unreadable' | 'failed' };

/** What `forgetMyCloudSession` answers. */
export type ForgetMyCloudSessionResult = { ok: true } | { ok: false; error: 'unauthenticated' | 'failed' };

/** What the actions need from the request; tests replace them. */
export interface MyCloudDeps {
  /** Whether the brand book is on for this request (the brand module's switch, `BRAND_BOOK`). */
  readonly active: () => Promise<boolean>;
  /** The signed-in person, or null (signed out, or a session that still owes a code from an authenticator app). */
  readonly viewer: () => Promise<{ id: string } | null>;
  /** How the page reaches Telegram (`config.ts`). */
  readonly connection: () => MyCloudConnection;
  /** The server's lock keys, or null (`config.ts`). */
  readonly sealKeys: () => SealKeys | null;
  /** The sealed rows, as the signed-in person. */
  readonly store: () => Promise<SessionStore>;
  /** Where a failure is logged. */
  readonly logError: (message: string, detail?: string) => void;
}

/** The request's own: the brand module's switch and session check, the environment, and the person's Supabase session. */
export const myCloudDeps: MyCloudDeps = {
  active: brandDeps.active,
  viewer: brandDeps.currentViewer,
  /** Read for each call, so a changed variable needs no restart in development. */
  connection: () => currentMyCloudConnection(),
  /** Read for each call, as `connection`. */
  sealKeys: () => currentSealKeys(),
  /** The store on the request's Supabase session. */
  store: async () => supabaseSessionStore(await createServerSupabase()),
  /** The server's log: the action and the adapter's error, never a sealed value. */
  logError: (message, detail) => {
    console.error(message, detail);
  },
};

type Gate = { ok: true; userId: string; keys: SealKeys } | { ok: false; error: 'unauthenticated' | 'unavailable' };

/**
 * The checks before keeping or opening a session, in the brand pages' order: the site's 404 while the brand book is
 * off for this request; then signed in (`unauthenticated` otherwise); then My Cloud configured, with a seal key
 * (`unavailable` otherwise).
 */
async function gate(deps: MyCloudDeps): Promise<Gate> {
  if (!(await deps.active())) notFound();
  const viewer = await deps.viewer();
  if (!viewer) return { ok: false, error: 'unauthenticated' };
  const keys = deps.connection().mode === 'unavailable' ? null : deps.sealKeys();
  if (!keys) return { ok: false, error: 'unavailable' };
  return { ok: true, userId: viewer.id, keys };
}

/** Keeps the person's locked envelope under the server's lock, in place of any earlier one. */
export async function saveMyCloudSessionWork(
  envelope: unknown,
  deps: MyCloudDeps = myCloudDeps,
): Promise<SaveMyCloudSessionResult> {
  const access = await gate(deps);
  if (!access.ok) return access;
  const outcome = await saveSession(
    { sealer: createSealer(access.keys), store: await deps.store() },
    access.userId,
    envelope,
  );
  if (outcome.ok) return { ok: true };
  if (outcome.error === 'failed') deps.logError('my-cloud: save failed', outcome.detail);
  return { ok: false, error: outcome.error };
}

/** Opens the person's stored envelope, within the unlock limit; the browser then opens it with the passphrase. */
export async function openMyCloudSessionWork(deps: MyCloudDeps = myCloudDeps): Promise<OpenMyCloudSessionResult> {
  const access = await gate(deps);
  if (!access.ok) return access;
  const outcome = await openSession({ sealer: createSealer(access.keys), store: await deps.store() }, access.userId);
  if (outcome.ok) return { ok: true, envelope: outcome.envelope };
  if (outcome.error === 'failed') deps.logError('my-cloud: open failed', outcome.detail);
  return { ok: false, error: outcome.error };
}

/**
 * Deletes the person's stored session. Only signed in is checked: neither the brand book's switch nor My Cloud's
 * settings, so a person can always remove what Xomoni keeps, as *Delete my brand data* can.
 */
export async function forgetMyCloudSessionWork(deps: MyCloudDeps = myCloudDeps): Promise<ForgetMyCloudSessionResult> {
  if (!(await deps.viewer())) return { ok: false, error: 'unauthenticated' };
  const outcome = await forgetSession(await deps.store());
  if (outcome.ok) return { ok: true };
  deps.logError('my-cloud: forget failed', outcome.detail);
  return { ok: false, error: 'failed' };
}
