'use client';
// Who the theme belongs to (#640, ADR-0064): the signed-in person's choice applies while they are signed in, and the
// site is light for everyone else.
import { useServerInsertedHTML } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { THEME_SCRIPT } from '@/shared/config/theme';
import { watchSessionEmail } from '@/shared/supabase/browser-session';
import { setThemeAccount } from './theme';

/**
 * The theme on every page, from the root layout. Renders nothing of its own.
 *
 * On the server it puts the head script (`THEME_SCRIPT`) into the page's HTML, once, through `useServerInsertedHTML`,
 * as Griffel's styles are: it lands in `<head>` and runs before the first paint. It stays outside React's tree on
 * purpose. React creates a `<script>` it renders in the browser, as on a page it draws again after a 404, through
 * `innerHTML` and then sets its text, both sinks the site's Trusted Types refuse (ADR-0014). Parser-inserted from the
 * HTML, the script is allowed by the CSP's `'unsafe-inline'` and is no Trusted Types sink. It is the site's own
 * constant, written as the element's text (React writes a script's string child as it is), never raw HTML.
 *
 * In the browser it follows this browser's sign-in: once Supabase's session names a signed-in person it marks the
 * browser signed in, for the head script to apply their choice before the next page's first paint, and draws this page
 * in it; once they sign out, their session ends, or a code from the authenticator app is still owed, it removes the
 * mark and draws the page light.
 */
export function ThemeSession(): null {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script>{THEME_SCRIPT}</script>;
  });
  useEffect(
    () => watchSessionEmail((email, _name, account = '') => setThemeAccount(email === null ? null : account)),
    [],
  );
  return null;
}
