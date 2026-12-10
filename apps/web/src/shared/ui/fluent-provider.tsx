'use client';
// Fluent UI on xomoni.com (ADR-0019): Xomoni's shared themes, with Griffel's styles rendered on the server so pages
// arrive styled. The site opens light, and the person chooses Dark or System (#640, ADR-0064): the head script sets
// `<html data-theme>` before the first paint, the dark theme's variables in the page itself follow that attribute, so
// a chosen dark theme shows from the first paint too, and the provider then follows the choice as it changes.
import {
  FluentProvider,
  RendererProvider,
  SSRProvider,
  createDOMRenderer,
  renderToStyleElements,
  useModalAttributes,
} from '@fluentui/react-components';
import { themeVariables, xomoniDarkTheme, xomoniLightTheme } from '@xomoni/fluent-theme';
import { useServerInsertedHTML } from 'next/navigation';
import { type ReactNode, useRef, useState } from 'react';
import { useTheme } from './theme';

/** The site's font, loaded by `next/font` in the root layout, ahead of Xomoni's system font stack. */
const SITE_FONT = "var(--font-geist-sans), system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

/** Xomoni's light theme on the site's font. */
export const siteLight = xomoniLightTheme(SITE_FONT);

/** Xomoni's dark theme on the site's font. */
export const siteDark = xomoniDarkTheme(SITE_FONT);

/** The class on the provider's element that the dark theme's variables target. */
const ROOT_CLASS = 'xomoni-theme';

/**
 * The dark theme's variables for a page drawn dark (`<html data-theme="dark">`), written into the page, so the first
 * paint is dark before React runs. Doubled class: it outranks the light variables Fluent's provider sets on the same
 * element. A dark operating system alone doesn't match: the site opens light.
 */
export const DARK_THEME_CSS = `html[data-theme="dark"] .${ROOT_CLASS}.${ROOT_CLASS} { ${themeVariables(siteDark)} }`;

/**
 * Holds Fluent's focus manager, tabster, for as long as the site is open (#315). An open modal `Dialog` hides the
 * rest of the page from assistive technology with `aria-hidden`, and tabster shows it again a quarter second after
 * the dialog closes. Fluent discards tabster when the last component using it unmounts, forgetting what it hid: a
 * dialog left by a link inside it, onto a page that uses no other Fluent focus feature, would take tabster with it and
 * leave that page hidden from screen readers until a reload. The header's menus keep tabster on most pages; the site
 * doesn't rely on them.
 */
function ModalHost({ children }: { children: ReactNode }) {
  // Only its hold on tabster is wanted: the attributes it returns belong on a modal's own element.
  useModalAttributes();
  return children;
}

/**
 * Wraps the site in Fluent's provider. On the server it collects Griffel's styles and inserts them into the page
 * (`useServerInsertedHTML`), so nothing flashes unstyled; the provider's element takes no part in the layout
 * (`display: contents`). It draws in the theme the person chose, Light unless they chose otherwise (#640). It holds
 * Fluent's focus manager while the site is open, so the page behind a dialog never stays hidden from assistive
 * technology once the dialog is gone (#315).
 */
export function SiteFluentProvider({ children }: { children: ReactNode }) {
  const [renderer] = useState(() => createDOMRenderer());
  const inserted = useRef(false);
  const dark = useTheme() === 'dark';
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <>{renderToStyleElements(renderer)}</>;
  });
  return (
    <RendererProvider renderer={renderer}>
      <SSRProvider>
        <style>{DARK_THEME_CSS}</style>
        <FluentProvider
          theme={dark ? siteDark : siteLight}
          className={ROOT_CLASS}
          style={{ display: 'contents', backgroundColor: 'transparent' }}
        >
          <ModalHost>{children}</ModalHost>
        </FluentProvider>
      </SSRProvider>
    </RendererProvider>
  );
}
