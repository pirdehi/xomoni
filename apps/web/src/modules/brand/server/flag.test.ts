import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BRAND_NOT_FOUND_PATH,
  E2E_BRAND_BOOK_COOKIE,
  brandBookActive,
  brandBookGate,
  brandBookOn,
  brandBookOnFor,
} from './flag';

vi.mock('next/headers', () => ({ cookies: vi.fn() }));

const ON = { BRAND_BOOK: 'on' };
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
