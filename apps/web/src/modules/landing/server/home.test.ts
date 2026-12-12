import { beforeEach, describe, expect, it, vi } from 'vitest';
import { homeDescription } from '../domain/home';
import { homeMetadata, homePageProps } from './home';

describe('the home page’s server side (#548)', () => {
  beforeEach(() => vi.unstubAllEnvs());

  it('shows the brand book when BRAND_BOOK is on', () => {
    expect(homePageProps({ BRAND_BOOK: 'on' })).toEqual({ brandBook: true, fiveTests: false });
  });

  it('keeps it off when BRAND_BOOK is off, unset, empty or anything but exactly `on`', () => {
    for (const env of [{ BRAND_BOOK: 'off' }, {}, { BRAND_BOOK: '' }, { BRAND_BOOK: 'ON' }, { BRAND_BOOK: '1' }])
      expect(homePageProps(env)).toEqual({ brandBook: false, fiveTests: false });
  });

  it('reads the server’s environment by default', () => {
    vi.stubEnv('BRAND_BOOK', 'on');
    expect(homePageProps().brandBook).toBe(true);
    vi.stubEnv('BRAND_BOOK', 'off');
    expect(homePageProps().brandBook).toBe(false);
    vi.stubEnv('BRAND_BOOK', undefined);
    expect(homePageProps().brandBook).toBe(false);
  });

  it('never lets the end-to-end tests’ cookie switch matter: the home page reads no request', () => {
    expect(homePageProps({ BRAND_BOOK: 'on', XOMONI_E2E_BRAND_FLAG: '1' })).toEqual({
      brandBook: true,
      fiveTests: false,
    });
  });

  it('counts the five tests only while BRAND_TESTS_V2 is exactly `on` (#680): a sample or off, the four', () => {
    expect(homePageProps({ BRAND_BOOK: 'on', BRAND_TESTS_V2: 'on' })).toEqual({ brandBook: true, fiveTests: true });
    for (const value of ['sample', 'off', '', 'ON', undefined])
      expect(homePageProps({ BRAND_BOOK: 'on', BRAND_TESTS_V2: value }).fiveTests).toBe(false);
    // A preview deployment, where an unset switch is the sample, still counts four.
    expect(homePageProps({ BRAND_BOOK: 'on', VERCEL_ENV: 'preview' }).fiveTests).toBe(false);
    vi.stubEnv('BRAND_TESTS_V2', 'on');
    expect(homePageProps().fiveTests).toBe(true);
  });

  it('describes the page for the switch, and leaves the title to the site’s default', () => {
    expect(homeMetadata({ brandBook: true, fiveTests: false }).description).toBe(homeDescription(true));
    expect(homeMetadata({ brandBook: false, fiveTests: false }).description).toBe(homeDescription(false));
    expect(homeMetadata({ brandBook: true, fiveTests: true }).description).toBe(homeDescription(true, true));
    expect(homeMetadata({ brandBook: true, fiveTests: false })).not.toHaveProperty('title');
  });

  it('names the home page’s own address and its own share card, with the description in Open Graph too (#513)', () => {
    for (const brandBook of [true, false]) {
      const metadata = homeMetadata({ brandBook, fiveTests: false });
      expect(metadata.alternates?.canonical).toBe('https://xomoni.com');
      expect(metadata.openGraph).toMatchObject({
        url: 'https://xomoni.com',
        title: 'Xomoni — Your Brand Management System',
        description: homeDescription(brandBook),
        siteName: 'Xomoni',
      });
      // The route's own `opengraph-image.tsx` fills in the card: naming one here would replace it.
      expect(metadata.openGraph).not.toHaveProperty('images');
      expect(metadata.robots).toBeUndefined();
    }
  });
});
