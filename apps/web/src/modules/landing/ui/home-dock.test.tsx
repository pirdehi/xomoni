// @vitest-environment happy-dom
import { act, render, within } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { homeActions } from './actions';
import { HomeDock } from './home-dock';
import css from './home-story.module.css';
import { isBrandPath } from '@/modules/brand/domain/routes';

/** Whether a link leads into the brand book's pages, at the site's top level since #765 (`/cloud`, `/start`, …). */
const leadsToBrandPage = (href: string | null) => isBrandPath((href ?? '').split(/[?#]/)[0] ?? '');

const ACTION = homeActions(true).primary;

/** An IntersectionObserver the test drives: what each observer watches, and a way to say what is on screen. */
function fakeObserver() {
  const observers: Array<{ callback: IntersectionObserverCallback; targets: Element[]; disconnected: boolean }> = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly entry: (typeof observers)[number];
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, targets: [], disconnected: false };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.push(target);
      }
      unobserve() {}
      disconnect() {
        this.entry.disconnected = true;
      }
      takeRecords() {
        return [];
      }
    },
  );
  return {
    observers,
    /** Tells every observer that `target` came on screen or went off it. */
    report: (target: Element, isIntersecting: boolean) =>
      act(() => {
        for (const o of observers)
          o.callback([{ target, isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
      }),
  };
}

/** The page around the dock: the hero's two calls to action, the last section's, and the footer. */
function withPage() {
  document.body.innerHTML = `
    <a href="/signup" data-dock-hide>Get your brand book</a>
    <a href="#how" data-dock-hide>See how it works</a>
    <div data-dock-hide><a href="/signup">Get your brand book</a></div>
    <footer>Footer</footer>
  `;
  const [heroPrimary, heroSecondary, closing] = document.querySelectorAll('[data-dock-hide]');
  return {
    heroPrimary: heroPrimary!,
    heroSecondary: heroSecondary!,
    closing: closing!,
    footer: document.querySelector('footer')!,
  };
}

const dock = () => document.querySelector<HTMLElement>(`.${css.dock!}`)!;
const expectHidden = () => {
  expect(dock()).not.toHaveAttribute('data-shown');
  expect(dock()).toHaveAttribute('aria-hidden', 'true');
  expect(dock()).toHaveAttribute('inert');
  expect(within(dock()).queryByRole('link', { name: ACTION.label })).not.toBeInTheDocument();
  // Still there for the page's layout, only out of reach.
  expect(dock().querySelector('a')).toHaveAttribute('href', ACTION.href);
};
const expectShown = () => {
  expect(dock()).toHaveAttribute('data-shown', '');
  expect(dock()).toHaveAttribute('aria-hidden', 'false');
  expect(dock()).not.toHaveAttribute('inert');
  expect(within(dock()).getByRole('link', { name: ACTION.label })).toHaveAttribute('href', ACTION.href);
};

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('HomeDock, the phone’s call to action at the bottom of the screen (the redesign of 2026-12-05)', () => {
  it('is hidden, inert and out of the accessibility tree until the browser has measured what is on screen', () => {
    fakeObserver();
    withPage();
    render(<HomeDock action={ACTION} />, { container: document.body.appendChild(document.createElement('div')) });
    expectHidden();
  });

  it('watches every element marked data-dock-hide and the footer', () => {
    const io = fakeObserver();
    const page = withPage();
    render(<HomeDock action={ACTION} />, { container: document.body.appendChild(document.createElement('div')) });

    expect(io.observers).toHaveLength(1);
    expect(io.observers[0]!.targets).toEqual([page.heroPrimary, page.heroSecondary, page.closing, page.footer]);
  });

  it('shows once none of them is on screen, and steps aside while any one is', () => {
    const io = fakeObserver();
    const page = withPage();
    render(<HomeDock action={ACTION} />, { container: document.body.appendChild(document.createElement('div')) });

    // The hero's buttons on screen at the top of the page.
    io.report(page.heroPrimary, true);
    io.report(page.heroSecondary, true);
    expectHidden();
    // One of them scrolled away: the other is still there.
    io.report(page.heroPrimary, false);
    expectHidden();
    // Both gone: the dock comes in.
    io.report(page.heroSecondary, false);
    expectShown();
    // The last section's call to action comes into view: the same button is never shown twice.
    io.report(page.closing, true);
    expectHidden();
    io.report(page.closing, false);
    expectShown();
    // Nor does it cover the footer's links.
    io.report(page.footer, true);
    expectHidden();
  });

  it('shows on the first measure when nothing it watches is on screen', () => {
    const io = fakeObserver();
    const page = withPage();
    render(<HomeDock action={ACTION} />, { container: document.body.appendChild(document.createElement('div')) });

    io.report(page.footer, false);
    expectShown();
  });

  it('stays hidden where the browser has no IntersectionObserver: the page’s own buttons are always there', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    Reflect.deleteProperty(window, 'IntersectionObserver');
    expect('IntersectionObserver' in window).toBe(false);
    withPage();
    render(<HomeDock action={ACTION} />, { container: document.body.appendChild(document.createElement('div')) });
    expectHidden();
  });

  it('stops watching once it is gone', () => {
    const io = fakeObserver();
    withPage();
    const { unmount } = render(<HomeDock action={ACTION} />, {
      container: document.body.appendChild(document.createElement('div')),
    });
    unmount();
    expect(io.observers[0]!.disconnected).toBe(true);
  });

  it('leads where the hero’s way in leads, in both states of the brand book', () => {
    for (const brandBook of [true, false]) {
      const io = fakeObserver();
      const page = withPage();
      const action = homeActions(brandBook).primary;
      const { unmount } = render(<HomeDock action={action} />, {
        container: document.body.appendChild(document.createElement('div')),
      });
      io.report(page.footer, false);
      expect(within(dock()).getByRole('link', { name: action.label })).toHaveAttribute('href', action.href);
      unmount();
      vi.unstubAllGlobals();
    }
    expect(leadsToBrandPage(homeActions(false).primary.href)).toBe(false);
  });

  it('renders hidden on the server and hydrates the same, with no mismatch', async () => {
    fakeObserver();
    const html = renderToString(<HomeDock action={ACTION} />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('inert');
    expect(html).not.toContain('data-shown');

    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <HomeDock action={ACTION} />, { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
  });
});
