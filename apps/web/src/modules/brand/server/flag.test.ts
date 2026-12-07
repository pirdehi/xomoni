import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BRAND_NOT_FOUND_PATH,
  E2E_BRAND_BOOK_COOKIE,
  brandBookActive,
  brandBookForSuperadminsOnly,
  brandBookGate,
  brandBookMode,
  brandBookOn,
  brandBookOnFor,
  raterLinksOpen,
} from './flag';

vi.mock('next/headers', () => ({ cookies: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ viewerIsSuperadmin: vi.fn() }));

const ON = { BRAND_BOOK: 'on' };
const PREVIEW = { BRAND_BOOK: 'preview' };
const TESTING = { BRAND_BOOK: 'on', XOMONI_E2E_BRAND_FLAG: '1' };
const LOCAL = 'http://localhost:3000';

/** The request's cookies, as `cookies()` gives them. */
function withCookie(value: string | undefined) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (name === E2E_BRAND_BOOK_COOKIE && value !== undefined ? { name, value } : undefined),
  } as unknown as Awaited<ReturnType<typeof cookies>>);
}

const request = (path: string, cookie?: string) =>
  new NextRequest(
    `https://xomoni.test${path}`,
    cookie ? { headers: { cookie: `${E2E_BRAND_BOOK_COOKIE}=${cookie}` } } : {},
  );

describe('the BRAND_BOOK switch (#541)', () => {
  beforeEach(() => vi.unstubAllEnvs());

  it('is on only for exactly `on`', () => {
    expect(brandBookOn(ON)).toBe(true);
    for (const value of [undefined, '', '1', 'true', 'ON', ' on'])
      expect(brandBookOn({ BRAND_BOOK: value })).toBe(false);
  });

  it('reads the server’s environment by default', () => {
    vi.stubEnv('BRAND_BOOK', 'on');
    expect(brandBookOn()).toBe(true);
    vi.stubEnv('BRAND_BOOK', '');
    expect(brandBookOn()).toBe(false);
  });

  it('lets the tests’ cookie turn it off only in a local end-to-end build', () => {
    expect(brandBookOnFor('off', TESTING, LOCAL)).toBe(false);
    expect(brandBookOnFor('off', TESTING, 'http://127.0.0.1:3100')).toBe(false);
    expect(brandBookOnFor(undefined, TESTING, LOCAL)).toBe(true);
    expect(brandBookOnFor('on', TESTING, LOCAL)).toBe(true);
    // A deployed site, or a build without the tests' setting, ignores the cookie.
    expect(brandBookOnFor('off', TESTING, 'https://xomoni.com')).toBe(true);
    expect(brandBookOnFor('off', ON, LOCAL)).toBe(true);
  });

  it('can’t be turned on by the cookie', () => {
    expect(brandBookOnFor('on', { XOMONI_E2E_BRAND_FLAG: '1' }, LOCAL)).toBe(false);
  });

  it('is read per request from the request’s cookies', async () => {
    vi.stubEnv('BRAND_BOOK', 'on');
    withCookie(undefined);
    expect(await brandBookActive()).toBe(true);
    vi.stubEnv('BRAND_BOOK', 'off');
    expect(await brandBookActive()).toBe(false);
  });
});

describe('raterLinksOpen, the rater page’s switch (#619)', () => {
  it('is open while the brand book is on, and in preview, where only a super-admin can make a link', async () => {
    withCookie(undefined);
    expect(await raterLinksOpen(ON)).toBe(true);
    expect(await raterLinksOpen(PREVIEW)).toBe(true);
  });

  it('is shut while the brand book is off, whatever its value', async () => {
    withCookie(undefined);
    for (const value of [undefined, '', 'ON', 'true']) expect(await raterLinksOpen({ BRAND_BOOK: value })).toBe(false);
  });

  it('is shut by the end-to-end tests’ cookie in a local test build, and never opened by it', async () => {
    withCookie('off');
    expect(await raterLinksOpen(TESTING)).toBe(false);
    withCookie('on');
    expect(await raterLinksOpen({ XOMONI_E2E_BRAND_FLAG: '1' })).toBe(false);
  });

  it('reads the server’s environment by default', async () => {
    withCookie(undefined);
    vi.stubEnv('BRAND_BOOK', 'preview');
    expect(await raterLinksOpen()).toBe(true);
    vi.stubEnv('BRAND_BOOK', 'off');
    expect(await raterLinksOpen()).toBe(false);
  });
});

describe('brandBookGate, the proxy’s check', () => {
  it('lets a brand page through while the brand book is on', () => {
    expect(brandBookGate(request('/brand/start'), ON, LOCAL)).toBeNull();
  });

  it('answers every brand page with the site’s 404 while it is off, uncached', () => {
    for (const path of ['/brand', '/brand/start', '/brand/tests', '/brand/tests/x/results']) {
      const response = brandBookGate(request(path), {}, LOCAL);
      expect(response, path).not.toBeNull();
      expect(new URL(response?.headers.get('x-middleware-rewrite') ?? '').pathname).toBe(BRAND_NOT_FOUND_PATH);
      expect(response?.headers.get('Cache-Control')).toBe('private, no-store');
    }
  });

  it('answers 404 for the tests’ cookie in a local end-to-end build', () => {
    expect(brandBookGate(request('/brand/tests', 'off'), TESTING, LOCAL)).not.toBeNull();
    expect(brandBookGate(request('/brand/tests', 'off'), TESTING, 'https://xomoni.com')).toBeNull();
  });

  it('leaves every other page alone', () => {
    for (const path of ['/dashboard', '/brands', '/account'])
      expect(brandBookGate(request(path), {}, LOCAL)).toBeNull();
  });
});

describe('the preview, for super-admins only (#564)', () => {
  beforeEach(() => withCookie(undefined));

  it('is a state of its own: exactly `on` or `preview`, and off for anything else', () => {
    expect(brandBookMode(ON)).toBe('on');
    expect(brandBookMode(PREVIEW)).toBe('preview');
    for (const value of [undefined, '', 'off', 'Preview', 'PREVIEW', ' preview', 'preview ', 'previews', 'true'])
      expect(brandBookMode({ BRAND_BOOK: value }), String(value)).toBe('off');
  });

  it('is not on for everyone: the home page and every page that is the same for all stay as while it is off', () => {
    expect(brandBookOn(PREVIEW)).toBe(false);
    expect(brandBookOnFor(undefined, PREVIEW, LOCAL)).toBe(false);
  });

  it('is on for a request only when the signed-in person is a super-admin', async () => {
    const yes = vi.fn().mockResolvedValue(true);
    const no = vi.fn().mockResolvedValue(false);
    expect(await brandBookActive(yes, PREVIEW)).toBe(true);
    expect(await brandBookActive(no, PREVIEW)).toBe(false);
    expect(yes).toHaveBeenCalledOnce();
  });

  it('is closed when the check fails', async () => {
    expect(await brandBookActive(() => Promise.reject(new Error('down')), PREVIEW)).toBe(false);
  });

  it('asks nobody who is a super-admin while it is on for everyone, or off', async () => {
    const check = vi.fn().mockResolvedValue(true);
    expect(await brandBookActive(check, ON)).toBe(true);
    expect(await brandBookActive(check, {})).toBe(false);
    expect(await brandBookActive(check, { BRAND_BOOK: 'Preview' })).toBe(false);
    expect(check).not.toHaveBeenCalled();
  });

  it('lets a brand page past the first gate in preview, for the session’s check to decide', () => {
    expect(brandBookGate(request('/brand/start'), PREVIEW, LOCAL)).toBeNull();
    expect(brandBookForSuperadminsOnly(request('/brand/start'), PREVIEW)).toBe(true);
    expect(brandBookForSuperadminsOnly(request('/brand'), PREVIEW)).toBe(true);
  });

  it('keeps every other page, and every other state, out of the super-admins-only check', () => {
    for (const path of ['/dashboard', '/brands', '/account', '/'])
      expect(brandBookForSuperadminsOnly(request(path), PREVIEW), path).toBe(false);
    expect(brandBookForSuperadminsOnly(request('/brand/start'), ON)).toBe(false);
    expect(brandBookForSuperadminsOnly(request('/brand/start'), {})).toBe(false);
  });
});
