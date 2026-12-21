// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JOURNEY_SEEN_COOKIE, parsePosition } from '../domain/journey-map';
import { JOURNEY_SEEN_MAX_AGE, JOURNEY_SEEN_PATH, journeySeenCookie, rememberJourney } from './journey-seen';

const T2 = { at: 3, done: [0, 1, 2], progress: null } as const;

afterEach(() => {
  document.cookie = `${JOURNEY_SEEN_COOKIE}=; Path=${JOURNEY_SEEN_PATH}; Max-Age=0`;
});

describe('where the traveller was last seen (#736)', () => {
  it('is a first-party cookie for the brand pages only, kept a year, Lax, and Secure on https', () => {
    const line = journeySeenCookie(T2, true);
    expect(line).toBe(
      `${JOURNEY_SEEN_COOKIE}=v1_3_0-1-2_n; Path=/journey; Max-Age=${String(JOURNEY_SEEN_MAX_AGE)}; SameSite=Lax; Secure`,
    );
    expect(journeySeenCookie(T2, false)).not.toContain('Secure');
  });

  it('holds the position only, which the server reads back the same', () => {
    const value = journeySeenCookie(T2, true).split(';')[0]?.split('=')[1];
    expect(parsePosition(value)).toEqual(T2);
  });

  it('is written to the browser’s cookies', () => {
    const target = { cookie: '' };
    rememberJourney(T2, target, true);
    expect(target.cookie).toContain(`${JOURNEY_SEEN_COOKIE}=v1_3_0-1-2_n`);
  });

  it('changes nothing and throws nothing when the browser refuses cookies', () => {
    const refusing = {
      get cookie(): string {
        return '';
      },
      set cookie(_value: string) {
        throw new Error('The operation is insecure.');
      },
    };
    expect(() => rememberJourney(T2, refusing, true)).not.toThrow();
  });

  it('writes to the document by default', () => {
    // The cookie's path is /journey, which the test page isn't on, so the write itself is what is checked.
    const set = vi.spyOn(document, 'cookie', 'set');
    rememberJourney(T2);
    expect(set).toHaveBeenCalledWith(expect.stringContaining(`${JOURNEY_SEEN_COOKIE}=v1_3_0-1-2_n; Path=/journey`));
    set.mockRestore();
  });
});
