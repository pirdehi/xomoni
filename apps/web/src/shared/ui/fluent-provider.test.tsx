// @vitest-environment happy-dom
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  type FluentProviderProps,
  useFluent,
} from '@fluentui/react-components';
import { act, render, screen, waitFor } from '@testing-library/react';
import type * as FluentModule from '@fluentui/react-components';
import { SKY_DARK, SKY_NIGHT } from '@xomoni/sky-material';
import { createElement, isValidElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, serverInsertedHTML } from '@test/fakes/navigation';
import { DARK_THEME_CSS, SiteFluentProvider, siteDark, siteLight } from './fluent-provider';
import { setThemeAccount, setThemePreference } from './theme';

/** Every theme the site's provider gives Fluent's, in order: Fluent's own provider, recording its `theme`. */
const providedThemes = vi.hoisted(() => [] as unknown[]);
vi.mock('@fluentui/react-components', async (importOriginal) => {
  const fluent = await importOriginal<typeof FluentModule>();
  function RecordingProvider(props: FluentProviderProps) {
    providedThemes.push(props.theme);
    return createElement(fluent.FluentProvider, props);
  }
  return { ...fluent, FluentProvider: RecordingProvider };
});

/** A `matchMedia` whose dark-mode answer the test sets, with listeners it can fire. */
function stubSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return dark;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
  return {
    listeners,
    change(next: boolean) {
      dark = next;
      listeners.forEach((l) => l());
    },
  };
}

/** Reads whether it is inside Fluent's provider. */
function Probe() {
  const { targetDocument } = useFluent();
  return <span>{targetDocument ? 'inside Fluent' : 'outside'}</span>;
}

beforeEach(() => {
  resetNavigation();
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-theme-preference');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Fluent UI on xomoni.com (ADR-0019)', () => {
  it('uses Sky material’s themes on Onest, self-hosted (ADR-0064)', () => {
    // Since #645 the primary action is night and dark is Sky's night ground; Xomoni's blue and Geist are gone.
    expect(siteLight.colorBrandBackground).toBe(SKY_NIGHT.base);
    expect(siteDark.colorNeutralBackground1).toBe(SKY_DARK.surface);
    expect(siteLight.fontFamilyBase).toMatch(/^var\(--font-sky-ui\)/);
    expect(siteLight.fontFamilyBase).not.toMatch(/geist/i);
  });

  it('puts the dark theme’s variables under a page drawn dark, outranking the light ones (#640)', () => {
    expect(DARK_THEME_CSS).toMatch(/^html\[data-theme="dark"\] \.xomoni-theme\.xomoni-theme \{/);
    expect(DARK_THEME_CSS).toContain(`--colorNeutralBackground1: ${SKY_DARK.surface};`);
    // A dark system alone never draws the site dark.
    expect(DARK_THEME_CSS).not.toContain('prefers-color-scheme');
  });

  it('wraps the page in the provider, out of the layout, with the dark-mode rules in the page', () => {
    stubSystem(false);
    const { container } = render(
      <SiteFluentProvider>
        <Probe />
      </SiteFluentProvider>,
    );
    expect(screen.getByText('inside Fluent')).toBeInTheDocument();
    expect(container.querySelector('style')?.textContent).toBe(DARK_THEME_CSS);
    const root = container.querySelector('.xomoni-theme');
    expect(root).toHaveStyle({ display: 'contents' });
  });
});

describe('server rendering', () => {
  it('inserts Griffel’s styles into the page once, not on every streamed chunk', () => {
    stubSystem(false);
    render(
      <SiteFluentProvider>
        <Probe />
      </SiteFluentProvider>,
    );
    const [first] = serverInsertedHTML();
    expect(isValidElement(first)).toBe(true);
    // Later chunks of the same render insert nothing more.
    expect(serverInsertedHTML().every((html) => html === null)).toBe(true);
  });
});

describe('dialogs (#315)', () => {
  /**
   * A page with a dialog over it that uses nothing else of Fluent's focus manager. The dialog goes without closing
   * first, as when a link in it leads to another page.
   */
  function Page({ dialog }: { dialog: boolean }) {
    return (
      <main>
        <h1>Install Xomoni</h1>
        {dialog && (
          <Dialog open>
            <DialogSurface>
              <DialogBody>
                <DialogTitle>Xomoni isn’t in this browser</DialogTitle>
                <DialogContent>
                  <a href="/install">Install Xomoni</a>
                </DialogContent>
              </DialogBody>
            </DialogSurface>
          </Dialog>
        )}
      </main>
    );
  }

  it('shows the page again once a dialog that hid it is gone', async () => {
    stubSystem(false);
    const { rerender } = render(
      <SiteFluentProvider>
        <Page dialog />
      </SiteFluentProvider>,
    );
    const heading = screen.getByRole('heading', { level: 1, hidden: true });
    // A quarter second after it opens, Fluent hides the page behind the dialog from assistive technology.
    await waitFor(() => expect(heading.closest('[aria-hidden="true"]')).not.toBeNull());

    rerender(
      <SiteFluentProvider>
        <Page dialog={false} />
      </SiteFluentProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Install Xomoni' })).toBe(heading);
    expect(heading.closest('[aria-hidden="true"], [inert]')).toBeNull();
  });
});

describe('the theme (#640, ADR-0065)', () => {
  const ADA = '4b7c1f3e-0000-4000-8000-000000000001';

  function Background() {
    return <span>page</span>;
  }

  /** The theme the site's provider last gave Fluent's. */
  const drawn = () => providedThemes.at(-1);

  it('draws light on a dark system when the person hasn’t chosen', () => {
    stubSystem(true);
    render(
      <SiteFluentProvider>
        <Background />
      </SiteFluentProvider>,
    );
    expect(drawn()).toBe(siteLight);
  });

  it('draws light for a visitor whose browser holds a signed-in person’s Dark', () => {
    stubSystem(true);
    window.localStorage.setItem(`xomoni-theme:${ADA}`, 'dark');
    render(
      <SiteFluentProvider>
        <Background />
      </SiteFluentProvider>,
    );
    act(() => setThemeAccount(null));
    expect(drawn()).toBe(siteLight);
  });

  it('draws dark once the signed-in person chooses Dark, and light when they choose Light or sign out', () => {
    stubSystem(false);
    document.cookie = 'sb-test-auth-token=base64-session; Path=/';
    act(() => setThemeAccount(ADA));
    render(
      <SiteFluentProvider>
        <Background />
      </SiteFluentProvider>,
    );
    act(() => {
      setThemePreference('dark');
    });
    expect(drawn()).toBe(siteDark);
    act(() => {
      setThemePreference('light');
    });
    expect(drawn()).toBe(siteLight);
    act(() => {
      setThemePreference('dark');
    });
    expect(drawn()).toBe(siteDark);
    document.cookie = 'sb-test-auth-token=; Path=/; Max-Age=0';
    act(() => setThemeAccount(null));
    expect(drawn()).toBe(siteLight);
  });

  it('draws dark when the head script drew the page dark', () => {
    stubSystem(false);
    document.documentElement.setAttribute('data-theme', 'dark');
    render(
      <SiteFluentProvider>
        <Background />
      </SiteFluentProvider>,
    );
    expect(drawn()).toBe(siteDark);
  });
});
