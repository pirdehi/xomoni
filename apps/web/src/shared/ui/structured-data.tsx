'use client';

import { useState } from 'react';
import { SOFTWARE_APPLICATION, jsonLdText } from '@/shared/config/structured-data';

/** The script's id: how the browser's copy of the component knows the server wrote the script into the page. */
export const JSON_LD_ID = 'xomoni-software-application';

/** On the server, always; in the browser, whether the page's HTML as the server sent it holds the script. */
function writtenByServer(): boolean {
  return typeof document === 'undefined' || document.getElementById(JSON_LD_ID) !== null;
}

/**
 * Xomoni's `SoftwareApplication` JSON-LD (#513), for the home page. It is the script's text, never raw HTML
 * (`jsonLdText` escapes every `<`).
 *
 * The browser never makes this script, it only keeps the server's. React can make a `<script>` in the browser only
 * through `innerHTML`, which the site's Trusted Types policy refuses (ADR-0014), so a script made there would break
 * the page. So the component renders the script on the server and while hydrating the server's copy, and nothing when
 * the browser draws the page itself, after a navigation inside the site or on a page whose HTML came without it.
 * Search engines and link previews read the server's HTML, which always has it.
 */
export function SoftwareApplicationJsonLd() {
  const [written] = useState(writtenByServer);
  if (!written) return null;
  return (
    <script id={JSON_LD_ID} type="application/ld+json">
      {jsonLdText(SOFTWARE_APPLICATION)}
    </script>
  );
}
