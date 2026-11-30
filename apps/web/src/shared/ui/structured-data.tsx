'use client';

import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { SOFTWARE_APPLICATION, jsonLdText } from '@/shared/config/structured-data';

/** Nothing to subscribe to: whether the script shows changes only through React's own rendering. */
const subscribe = () => () => {};

/**
 * Xomoni's `SoftwareApplication` JSON-LD (#513), for the home page. It is the script's text, never raw HTML
 * (`jsonLdText` escapes every `<`).
 *
 * The browser never makes this script, it only keeps the server's. React can make a `<script>` in the browser only
 * through `innerHTML`, which the site's Trusted Types policy refuses (ADR-0014), so a script made there would break
 * the page. So the script renders on the server and while hydrating the server's copy (React reads the store's
 * server snapshot only then), and stays once that is done. Whenever the browser draws the component itself, after a
 * navigation inside the site, on a page whose HTML came without it, or when React redraws a page it couldn't hydrate,
 * it renders nothing. Search engines and link previews read the server's HTML, which always has it.
 */
export function SoftwareApplicationJsonLd() {
  // Whether this instance has shown the server's script: true only after hydrating it.
  const kept = useRef(false);
  const show = useSyncExternalStore(
    subscribe,
    () => kept.current,
    () => true,
  );
  // Before React compares the store again after hydration, so the hydrated script stays.
  useLayoutEffect(() => {
    kept.current = show;
  }, [show]);
  if (!show) return null;
  return <script type="application/ld+json">{jsonLdText(SOFTWARE_APPLICATION)}</script>;
}
