import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  DARK_SYSTEM_QUERY,
  DEFAULT_THEME_PREFERENCE,
  SIGNED_IN_COOKIE,
  THEME_PREFERENCES,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
  isAccountId,
  parseThemePreference,
  resolveTheme,
  signedInAccount,
  themeStorageKey,
} from './theme';

const ADA = '4b7c1f3e-0000-4000-8000-000000000001';
const GRACE = '4b7c1f3e-0000-4000-8000-000000000002';
/** Supabase's session cookie as the browser keeps it, whole or in chunks. */
const SESSION = 'sb-abcdefgh-auth-token=base64-eyJhY2Nlc3NfdG9rZW4iOiJ4In0';
const SESSION_CHUNKED = 'sb-abcdefgh-auth-token.0=base64-eyJh; sb-abcdefgh-auth-token.1=Y2Nlc3M';
const signedIn = (account = ADA, session = SESSION) => `theme=x; ${session}; ${SIGNED_IN_COOKIE}=${account}; other=1`;

/**
 * Runs the head script against a fake page: its cookies (or a throw), what storage holds for each key (or a throw),
 * and the system's mode (or a throw).
 */
function runScript(cookie: string | Error, stored: Record<string, string> | Error, system: boolean | Error) {
  const attributes = new Map<string, string>();
  const window = {
    localStorage: {
      getItem(key: string) {
        if (stored instanceof Error) throw stored;
        return stored[key] ?? null;
      },
    },
    matchMedia(query: string) {
      if (system instanceof Error) throw system;
      return { matches: query === '(prefers-color-scheme: dark)' && system };
    },
  };
  const document = {
    get cookie() {
      if (cookie instanceof Error) throw cookie;
      return cookie;
    },
    documentElement: { setAttribute: (name: string, value: string) => attributes.set(name, value) },
  };
  runInNewContext(THEME_SCRIPT, { window, document });
  return { theme: attributes.get('data-theme'), preference: attributes.get('data-theme-preference') };
}

const LIGHT = { preference: 'light', theme: 'light' };

describe('the theme choice (#640, ADR-0065)', () => {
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

  it('keeps each account’s choice under a key of its own', () => {
    expect(themeStorageKey(ADA)).toBe(`xomoni-theme:${ADA}`);
    expect(themeStorageKey(ADA)).not.toBe(themeStorageKey(GRACE));
  });
});

describe('who is signed in, for the theme', () => {
  it('is the marker’s account while Supabase’s session cookie is there, whole or in chunks', () => {
    expect(signedInAccount(signedIn())).toBe(ADA);
    expect(signedInAccount(signedIn(GRACE, SESSION_CHUNKED))).toBe(GRACE);
    expect(signedInAccount(`${SIGNED_IN_COOKIE}=${ADA}; ${SESSION}`)).toBe(ADA);
  });

  it('is no one without the marker, even with a session cookie: a session owing a code, or not yet marked', () => {
    expect(signedInAccount(SESSION)).toBeNull();
    expect(signedInAccount('')).toBeNull();
  });

  it('is no one when the marker outlives the session cookie, as when the session ended', () => {
    expect(signedInAccount(`${SIGNED_IN_COOKIE}=${ADA}`)).toBeNull();
    expect(signedInAccount(`${SIGNED_IN_COOKIE}=${ADA}; sb-abcdefgh-auth-token=`)).toBeNull();
    // Supabase's PKCE verifier is not a session.
    expect(signedInAccount(`${SIGNED_IN_COOKIE}=${ADA}; sb-abcdefgh-auth-token-code-verifier=x`)).toBeNull();
  });

  it.each([
    ['an empty marker', `${SIGNED_IN_COOKIE}=`],
    ['a marker with anything but a UUID’s characters', `${SIGNED_IN_COOKIE}=../../x`],
    ['a marker holding markup', `${SIGNED_IN_COOKIE}=<script>`],
    ['a look-alike cookie', `not-${SIGNED_IN_COOKIE}=${ADA}`],
    ['an over-long marker', `${SIGNED_IN_COOKIE}=${'a'.repeat(65)}`],
  ])('is no one with %s', (_name, marker) => {
    expect(signedInAccount(`${SESSION}; ${marker}`)).toBeNull();
  });

  it('accepts only a UUID’s characters as an account id', () => {
    expect(isAccountId(ADA)).toBe(true);
    for (const value of ['', 'ADA', 'a b', `${ADA};x=1`, null, undefined, 7]) expect(isAccountId(value)).toBe(false);
  });
});

describe('the head script', () => {
  const stored = [undefined, 'light', 'dark', 'system', 'DARK', 'nonsense', ''] as const;
  for (const value of stored) {
    for (const system of [true, false]) {
      it(`agrees with parse and resolve for a signed-in ${JSON.stringify(value)} on a ${system ? 'dark' : 'light'} system`, () => {
        const preference = parseThemePreference(value);
        const storage = value === undefined ? {} : { [themeStorageKey(ADA)]: value };
        expect(runScript(signedIn(), storage, system)).toEqual({ preference, theme: resolveTheme(preference, system) });
      });
    }
  }

  it('draws a signed-in person’s Dark before the first paint', () => {
    expect(runScript(signedIn(), { [themeStorageKey(ADA)]: 'dark' }, false)).toEqual({
      preference: 'dark',
      theme: 'dark',
    });
  });

  it('draws light for a visitor, whatever is stored and whatever the system prefers', () => {
    const storage = { [themeStorageKey(ADA)]: 'dark', 'xomoni-theme': 'dark' };
    expect(runScript('', storage, true)).toEqual(LIGHT);
    expect(runScript(SESSION, storage, true)).toEqual(LIGHT);
    expect(runScript(`${SIGNED_IN_COOKIE}=${ADA}`, storage, true)).toEqual(LIGHT);
  });

  it('reads only the signed-in account’s choice, never another account’s on the same browser', () => {
    expect(runScript(signedIn(GRACE), { [themeStorageKey(ADA)]: 'dark' }, true)).toEqual(LIGHT);
  });

  it('draws light when a marker is not an account id, without reading storage under it', () => {
    const storage = { 'xomoni-theme:': 'dark', 'xomoni-theme:../../x': 'dark' };
    expect(runScript(`${SESSION}; ${SIGNED_IN_COOKIE}=../../x`, storage, false)).toEqual(LIGHT);
    expect(runScript(`${SESSION}; ${SIGNED_IN_COOKIE}=`, storage, false)).toEqual(LIGHT);
  });

  it('falls back to light when storage or the cookies can’t be read, as in some private windows', () => {
    expect(runScript(signedIn(), new Error('SecurityError'), true)).toEqual(LIGHT);
    expect(runScript(new Error('SecurityError'), { [themeStorageKey(ADA)]: 'dark' }, true)).toEqual(LIGHT);
  });

  it('draws System light when the system’s mode can’t be read', () => {
    expect(runScript(signedIn(), { [themeStorageKey(ADA)]: 'system' }, new Error('no matchMedia'))).toEqual({
      preference: 'system',
      theme: 'light',
    });
  });

  it('is self-contained ES5: no arrow functions, let, const or template strings to trip an old browser', () => {
    expect(THEME_SCRIPT).not.toMatch(/=>|\blet\b|\bconst\b|`/);
    expect(THEME_SCRIPT).toContain(JSON.stringify('xomoni-theme:'));
  });

  it('can be written as a script element’s text as it is: nothing in it ends the element or opens a comment', () => {
    expect(THEME_SCRIPT).not.toMatch(/<\/script|<!--/i);
  });

  it('is one literal that names the same cookie, storage key and media query as the constants', () => {
    // Written out rather than built from them, so no value becomes code; these hold the two to each other.
    expect(THEME_SCRIPT).toContain(`${SIGNED_IN_COOKIE}=([0-9a-f-]{1,64})`);
    expect(THEME_SCRIPT).toContain('-auth-token(?:\\.0)?=');
    expect(THEME_SCRIPT).toContain(JSON.stringify(`${THEME_STORAGE_KEY}:`));
    expect(THEME_SCRIPT).toContain(JSON.stringify(DARK_SYSTEM_QUERY));
  });
});
