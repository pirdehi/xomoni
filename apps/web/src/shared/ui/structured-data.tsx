import { SOFTWARE_APPLICATION, jsonLdText } from '@/shared/config/structured-data';

/**
 * Xomoni's `SoftwareApplication` JSON-LD (#513), for the root layout's `<head>`. It is written as the script's text,
 * never as raw HTML (`jsonLdText` escapes every `<`).
 *
 * It belongs in the root layout, not in the home page: React can make a `<script>` in the browser only through
 * `innerHTML`, which the site's Trusted Types policy refuses (ADR-0014), so a script in a page would break the page
 * after a navigation inside the site. The root layout is rendered on the server and only hydrated in the browser,
 * never made again, so this script never reaches a sink. It describes the product, not a page, so every page carries
 * it; the home page is the address it names.
 */
export function SoftwareApplicationJsonLd() {
  return <script type="application/ld+json">{jsonLdText(SOFTWARE_APPLICATION)}</script>;
}
