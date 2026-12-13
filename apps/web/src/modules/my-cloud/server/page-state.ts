import 'server-only';
// What My Cloud's page (`/brand/cloud`, #698) needs from the server before it draws: the brand pages' checks, how the
// browser reaches Telegram (never the seal key), and whether the person has a locked session kept. Reading whether a
// row exists counts no unlock and opens nothing: the sealed value stays on the server until the person unlocks.
import { notFound } from 'next/navigation';
import { brandDeps } from '@/modules/brand/server/access';
import { createServerSupabase } from '@/shared/supabase/server';
import type { SessionStore } from '../application/ports';
import type { MyCloudConnection } from '../domain/settings';
import { supabaseSessionStore } from '../infrastructure/supabase-sessions';
import { currentMyCloudConnection } from './config';

/** My Cloud's page, where a signed-out visitor comes back to after signing in. */
export const MY_CLOUD_PATH = '/brand/cloud';

/** What the page draws from: the connection, the person, and whether a session is kept for them. */
export type MyCloudPageState =
  | { ok: true; connection: MyCloudConnection; userId: string; saved: boolean }
  /** The kept sessions couldn't be read; the page offers to reload. */
  | { ok: false };

/** What the page needs from the request; tests replace them. */
export interface MyCloudPageDeps {
  /** Whether the brand book is on for this request (`BRAND_BOOK`, ADR-0067 §13). */
  readonly active: () => Promise<boolean>;
  /** The signed-in person, or a redirect to sign in (and to the authenticator code first, when owed). */
  readonly requireViewer: (returnTo: string) => Promise<{ id: string }>;
  /** How the page reaches Telegram (`config.ts`). */
  readonly connection: () => MyCloudConnection;
  /** The sealed rows, as the signed-in person (owner-only Row Level Security). */
  readonly store: () => Promise<SessionStore>;
}

/** The request's own: the brand module's switch and session check, the environment, and the person's Supabase session. */
export const myCloudPageDeps: MyCloudPageDeps = {
  active: brandDeps.active,
  requireViewer: brandDeps.requireViewer,
  /** Read for each request, so a changed variable needs no restart in development. */
  connection: () => currentMyCloudConnection(),
  /** The store on the request's Supabase session. */
  store: async () => supabaseSessionStore(await createServerSupabase()),
};

/**
 * My Cloud's page state for this request: the site's 404 while the brand book is off; a signed-out visitor to sign in
 * and back; then the connection and, while My Cloud is available, whether the person keeps a session. While it
 * isn't, nothing is read.
 */
export async function myCloudPageState(deps: MyCloudPageDeps = myCloudPageDeps): Promise<MyCloudPageState> {
  if (!(await deps.active())) notFound();
  const viewer = await deps.requireViewer(MY_CLOUD_PATH);
  const connection = deps.connection();
  if (connection.mode === 'unavailable') return { ok: true, connection, userId: viewer.id, saved: false };
  try {
    const row = await (await deps.store()).get();
    return { ok: true, connection, userId: viewer.id, saved: row !== null };
  } catch {
    return { ok: false };
  }
}
