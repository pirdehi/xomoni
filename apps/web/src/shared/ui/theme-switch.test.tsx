// @vitest-environment happy-dom
import { FluentProvider } from '@fluentui/react-components';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY } from '../config/theme';
import { siteLight } from './fluent-provider';
import { THEME_LABELS, ThemeSwitch } from './theme-switch';

function stubSystem(dark: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: dark, addEventListener() {}, removeEventListener() {} }));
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
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-theme-preference');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the theme switch (#640)', () => {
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
    window.localStorage.setItem(THEME_STORAGE_KEY, 'neon');
    renderSwitch();
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  it('shows the stored choice', () => {
    stubSystem(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');
    renderSwitch();
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
  });

  it('draws the page dark and keeps the choice when Dark is clicked', async () => {
    stubSystem(false);
    renderSwitch();
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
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

  it('takes another name for its group', () => {
    stubSystem(false);
    renderSwitch('Site theme');
    expect(screen.getByRole('radiogroup', { name: 'Site theme' })).toBeInTheDocument();
  });

  it('names each choice plainly', () => {
    expect(THEME_LABELS).toEqual({ light: 'Light', dark: 'Dark', system: 'System' });
  });
});
