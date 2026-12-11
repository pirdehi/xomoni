import type { Session } from '@supabase/supabase-js';
import { createBrowserSupabase } from './browser';

/**
 * Calls `onChange` with the signed-in person's email as this browser's session cookie has it, at once and again
 * whenever the browser signs in or out; null when signed out, empty when the session names no email. The second
 * argument is the display name from sign-up or Google (`full_name`, else `name`), empty when there is none, so every
 * avatar shows the same initial (#239). The third is the account's id, empty when the session names none or no one is
 * signed in: the theme keeps each account's choice under it (#640). Returns the function that stops listening.
 *
 * A session that still owes a code from the account's authenticator app (#173) counts as signed out (#610): the
 * password alone signs no one in, so the header offers Sign in, which leads to the code. The code raises the session to
 * `aal2` in this browser, and the next call names the person.
 *
 * For what the page shows, such as the header's account menu: it reads the cookie without asking Supabase, so it
 * is not a security check. Pages verify the viewer on the server.
 */
export function watchSessionEmail(
  onChange: (email: string | null, name?: string, account?: string) => void,
): () => void {
  const { data } = createBrowserSupabase().auth.onAuthStateChange((_event, session) => {
    if (!session || owesCode(session)) {
      onChange(null, '', '');
      return;
    }
    // Typed as always there, but a session from an older client may come without it: `Object` turns that into {}.
    const meta = Object(session.user.user_metadata) as Record<string, unknown>;
    const name = [meta.full_name, meta.name].find((v): v is string => typeof v === 'string' && v.trim() !== '');
    onChange(session.user.email ?? '', name?.trim() ?? '', typeof session.user.id === 'string' ? session.user.id : '');
  });
  return () => data.subscription.unsubscribe();
}

/**
 * Whether `session` still owes a code (#173, ADR-0036): its user has a verified authenticator app and its token is below
 * `aal2`, the server's rule (`secondFactorNeeded`). Read as Supabase's `mfa.getAuthenticatorAssuranceLevel()` reads it,
 * but from the session this event carries: that method waits for the client's lock, which may be held while listeners
 * run, and would answer for whatever session is current by then.
 */
function owesCode(session: Session): boolean {
  const { factors } = session.user;
  const hasApp = Array.isArray(factors) && factors.some((factor) => factor.status === 'verified');
  return hasApp && tokenLevel(session.access_token) !== 'aal2';
}

/** The `aal` claim of a JWT, its signature not checked; undefined when the token can't be read, which counts as `aal1`. */
function tokenLevel(token: string): unknown {
  try {
    const payload = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
    return (JSON.parse(new TextDecoder().decode(bytes)) as { aal?: unknown } | null)?.aal;
  } catch {
    return undefined;
  }
}
