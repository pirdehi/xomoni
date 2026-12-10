import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_PREFERENCES,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
  parseThemePreference,
  resolveTheme,
} from './theme';

/** Runs the head script against a fake page: what storage holds (or throws), and the system's mode (or a throw). */
function runScript(stored: string | null | Error, system: boolean | Error) {
  const attributes = new Map<string, string>();
  const window = {
    localStorage: {
      getItem(key: string) {
        if (stored instanceof Error) throw stored;
        return key === THEME_STORAGE_KEY ? stored : null;
      },
    },
    matchMedia(query: string) {
      if (system instanceof Error) throw system;
      return { matches: query === '(prefers-color-scheme: dark)' && system };
    },
  };
  const document = { documentElement: { setAttribute: (name: string, value: string) => attributes.set(name, value) } };
  runInNewContext(THEME_SCRIPT, { window, document });
  return { theme: attributes.get('data-theme'), preference: attributes.get('data-theme-preference') };
}

describe('the theme choice (#640, ADR-0064)', () => {
  it('opens light: the default choice is Light', () => {
    expect(DEFAULT_THEME_PREFERENCE).toBe('light');
    expect(THEME_PREFERENCES).toEqual(['light', 'dark', 'system']);
  });

  it('reads each known choice as itself', () => {
    for (const choice of THEME_PREFERENCES) expect(parseThemePreference(choice)).toBe(choice);
  });

  it.each([null, undefined, '', 'DARK', 'Dark', 'auto', 'blue', ' dark', 1, {}, ['dark']])(
    'reads a missing or unknown value (%j) as Light, never as the system’s mode',
    (value) => {
      expect(parseThemePreference(value)).toBe('light');
    },
  );

  it('draws Light and Dark as chosen, whatever the system prefers', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('draws System in the system’s mode', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });
});

describe('the head script', () => {
  const stored = [null, 'light', 'dark', 'system', 'DARK', 'nonsense', ''] as const;
  for (const value of stored) {
    for (const system of [true, false]) {
      it(`agrees with parse and resolve for ${JSON.stringify(value)} on a ${system ? 'dark' : 'light'} system`, () => {
        const preference = parseThemePreference(value);
        expect(runScript(value, system)).toEqual({ preference, theme: resolveTheme(preference, system) });
      });
    }
  }

  it('draws light on a dark system when nothing is stored', () => {
    expect(runScript(null, true)).toEqual({ preference: 'light', theme: 'light' });
  });

  it('falls back to Light when storage can’t be read, as in some private windows', () => {
    expect(runScript(new Error('SecurityError'), true)).toEqual({ preference: 'light', theme: 'light' });
  });

  it('draws System light when the system’s mode can’t be read', () => {
    expect(runScript('system', new Error('no matchMedia'))).toEqual({ preference: 'system', theme: 'light' });
  });

  it('is self-contained ES5: no arrow functions, let, const or template strings to trip an old browser', () => {
    expect(THEME_SCRIPT).not.toMatch(/=>|\blet\b|\bconst\b|`/);
    expect(THEME_SCRIPT).toContain(JSON.stringify(THEME_STORAGE_KEY));
  });

  it('can be written as a script element’s text as it is: nothing in it ends the element or opens a comment', () => {
    expect(THEME_SCRIPT).not.toMatch(/<\/script|<!--/i);
  });
});
