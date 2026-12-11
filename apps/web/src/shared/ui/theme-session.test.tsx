// @vitest-environment happy-dom
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_IN_COOKIE, THEME_SCRIPT, themeStorageKey } from '../config/theme';

type OnChange = (email: string | null, name?: string, account?: string) => void;
const session = vi.hoisted(() => ({ onChange: null as OnChange | null, stop: vi.fn() }));
vi.mock('@/shared/supabase/browser-session', () => ({
  watchSessionEmail: (onChange: OnChange) => {
    session.onChange = onChange;
    return session.stop;
  },
}));

const inserted = vi.hoisted(() => ({ callbacks: [] as (() => unknown)[] }));
vi.mock('next/navigation', () => ({
  useServerInsertedHTML: (callback: () => unknown) => inserted.callbacks.push(callback),
}));

const { ThemeSession } = await import('./theme-session');

const ADA = '4b7c1f3e-0000-4000-8000-000000000001';
/** The marker cookie; `name=` when gone, as happy-dom keeps an expired cookie empty where a browser drops it. */
const marker = () =>
  document.cookie.split('; ').find((cookie) => cookie.startsWith(`${SIGNED_IN_COOKIE}=`)) ?? `${SIGNED_IN_COOKIE}=`;
const tell: OnChange = (...args) => session.onChange?.(...args);

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  window.localStorage.setItem(themeStorageKey(ADA), 'dark');
  document.cookie = 'sb-test-auth-token=base64-session; Path=/';
  document.documentElement.removeAttribute('data-theme');
});
afterEach(() => {
  for (const name of ['sb-test-auth-token', SIGNED_IN_COOKIE]) document.cookie = `${name}=; Path=/; Max-Age=0`;
  window.localStorage.clear();
  vi.unstubAllGlobals();
  session.stop.mockReset();
});

describe('ThemeSession (#640, ADR-0064)', () => {
  it('renders nothing', () => {
    const { container } = render(<ThemeSession />);
    expect(container).toBeEmptyDOMElement();
  });

  it('marks the browser signed in once Supabase names the person, and draws their choice', () => {
    render(<ThemeSession />);
    tell('ada@example.com', 'Ada', ADA);
    expect(marker()).toBe(`${SIGNED_IN_COOKIE}=${ADA}`);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('removes the mark and draws light once the person signs out', () => {
    render(<ThemeSession />);
    tell('ada@example.com', 'Ada', ADA);
    tell(null, '', '');
    expect(marker()).toBe(`${SIGNED_IN_COOKIE}=`);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });

  it('marks no one while a code from the authenticator app is still owed', () => {
    render(<ThemeSession />);
    // `watchSessionEmail` reports such a session as signed out.
    tell(null, '', '');
    expect(marker()).toBe(`${SIGNED_IN_COOKIE}=`);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });

  it('marks no one for a session that names no account id', () => {
    render(<ThemeSession />);
    tell('ada@example.com', 'Ada');
    expect(marker()).toBe(`${SIGNED_IN_COOKIE}=`);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });

  it('puts the head script into the server’s HTML once, as the script’s own text', () => {
    inserted.callbacks.length = 0;
    render(<ThemeSession />);
    const callback = inserted.callbacks.at(-1);
    expect(callback).toBeDefined();
    const first = callback?.() as { type: string; props: { children: unknown } } | null;
    expect(first?.type).toBe('script');
    expect(first?.props.children).toBe(THEME_SCRIPT);
    // Next.js asks again at every flush of the stream: the script is written only once.
    expect(callback?.()).toBeNull();
  });

  it('stops listening when the page goes', () => {
    const { unmount } = render(<ThemeSession />);
    unmount();
    expect(session.stop).toHaveBeenCalledOnce();
  });
});
