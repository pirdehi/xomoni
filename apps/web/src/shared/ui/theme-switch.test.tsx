// @vitest-environment happy-dom
import { FluentProvider } from '@fluentui/react-components';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_IN_COOKIE, themeStorageKey } from '../config/theme';
import { siteLight } from './fluent-provider';
import { setThemeAccount } from './theme';
import { THEME_LABELS, ThemeSwitch } from './theme-switch';

function stubSystem(dark: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: dark, addEventListener() {}, removeEventListener() {} }));
}

const ADA = '4b7c1f3e-0000-4000-8000-000000000001';
const KEY = themeStorageKey(ADA);

/** Signs Ada in as the browser would: Supabase's session cookie, then the page marking it. */
function signIn() {
  document.cookie = 'sb-test-auth-token=base64-session; Path=/';
  setThemeAccount(ADA);
}

function signOut() {
  document.cookie = 'sb-test-auth-token=; Path=/; Max-Age=0';
  setThemeAccount(null);
}

function renderSwitch(label?: string) {
  return render(
    <FluentProvider theme={siteLight}>
      <ThemeSwitch label={label} />
    </FluentProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  stubSystem(false);
  signIn();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-theme-preference');
});
afterEach(() => {
  signOut();
  vi.unstubAllGlobals();
});

describe('the theme switch (#640, for a signed-in person)', () => {
  it('is a radio group named Theme, with Light chosen until the person chooses, even on a dark system', () => {
    stubSystem(true);
    renderSwitch();
    const group = screen.getByRole('radiogroup', { name: 'Theme' });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['light', 'dark', 'system']);
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Dark' })).not.toBeChecked();
  });

  it('shows Light chosen when the stored value is unknown', () => {
    stubSystem(true);
    window.localStorage.setItem(KEY, 'neon');
    renderSwitch();
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  it('shows the stored choice', () => {
    stubSystem(false);
    window.localStorage.setItem(KEY, 'system');
    renderSwitch();
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
  });

  it('draws the page dark and keeps the choice when Dark is clicked', async () => {
    stubSystem(false);
    renderSwitch();
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(window.localStorage.getItem(KEY)).toBe('dark');
  });

  it('moves and chooses with the arrow keys, as a radio group does', async () => {
    stubSystem(true);
    renderSwitch();
    await userEvent.tab();
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
    // System on a dark system: dark.
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement).toHaveAttribute('data-theme-preference', 'system');
  });

  it('changes nothing for someone signed out: nothing is stored and the page stays light (#640)', async () => {
    signOut();
    expect(document.cookie).not.toMatch(new RegExp(`${SIGNED_IN_COOKIE}=[^;]`));
    renderSwitch();
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(window.localStorage.length).toBe(0);
  });

  it('shows Light again once the person signs out, and their choice again once they sign back in', () => {
    window.localStorage.setItem(KEY, 'dark');
    signIn();
    renderSwitch();
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    act(() => signOut());
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    act(() => signIn());
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('takes another name for its group', () => {
    stubSystem(false);
    renderSwitch('Site theme');
    expect(screen.getByRole('radiogroup', { name: 'Site theme' })).toBeInTheDocument();
  });

  it('names each choice plainly', () => {
    expect(THEME_LABELS).toEqual({ light: 'Light', dark: 'Dark', system: 'System' });
  });
});
