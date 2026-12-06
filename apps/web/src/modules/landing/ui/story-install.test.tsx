// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INSTALL_PAGE_URL, INSTALL_URL } from '@/shared/config/site';
import type * as StoreListingsConfig from '@/shared/config/store-listings';
import type { StoreListings } from '@/shared/config/store-listings';
import { StoryInstall, whereFrom } from './story-install';

// The site's configured listings, as each test sets them: none, as in the code until the stores list Xomoni (#304).
const configured = vi.hoisted(() => {
  const state: { listings: StoreListings } = { listings: { chrome: null, edge: null } };
  return state;
});
vi.mock('@/shared/config/store-listings', async (importOriginal) => {
  const actual = await importOriginal<typeof StoreListingsConfig>();
  return {
    ...actual,
    get STORE_LISTINGS() {
      return configured.listings;
    },
  };
});

const CHROME_STORE = 'https://chromewebstore.google.com/detail/xomoni/abcdefghijklmnopabcdefghijklmnop';
const EDGE_STORE = 'https://microsoftedge.microsoft.com/addons/detail/xomoni/abcdefghijklmnopabcdefghijklmnop';
const EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const define = (name: string, value: unknown) =>
  Object.defineProperty(window.navigator, name, { value, configurable: true });

beforeEach(() => {
  configured.listings = { chrome: null, edge: null };
});
afterEach(() => {
  for (const name of ['userAgent', 'share']) Reflect.deleteProperty(window.navigator, name);
});

describe('whereFrom', () => {
  it('says the Chrome Web Store listing is coming while no store lists Xomoni', () => {
    expect(whereFrom([])).toBe('For Chrome, Edge and Brave on desktop. Chrome Web Store listing coming soon.');
  });

  it('names the one store that lists it', () => {
    expect(whereFrom(['the Chrome Web Store'])).toBe(
      'For Chrome, Edge and Brave on desktop, from the Chrome Web Store.',
    );
    expect(whereFrom(['the Chrome Web Store'])).not.toContain('coming soon');
  });

  it('names both stores, joined by or', () => {
    expect(whereFrom(['the Chrome Web Store', 'Edge Add-ons'])).toBe(
      'For Chrome, Edge and Brave on desktop, from the Chrome Web Store or Edge Add-ons.',
    );
  });
});

describe('StoryInstall, the footprint chapter’s install button (#304, #243)', () => {
  it('leads to /install with today’s words while no store lists Xomoni', () => {
    render(<StoryInstall />);

    const install = screen.getByRole('link', { name: 'Get the extension' });
    expect(install).toHaveAttribute('href', INSTALL_URL);
    expect(install).toHaveAttribute('data-appearance', 'primary');
    expect(install).toHaveAttribute('data-size', 'large');
    expect(screen.getByText(whereFrom([]))).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^(Add to Chrome|Get it for Edge)$/ })).not.toBeInTheDocument();
  });

  it('offers the Chrome Web Store alone when only it lists Xomoni, and says so', () => {
    configured.listings = { chrome: CHROME_STORE, edge: null };
    render(<StoryInstall />);

    expect(screen.getByRole('link', { name: 'Add to Chrome' })).toHaveAttribute('href', CHROME_STORE);
    expect(screen.getByText('For Chrome, Edge and Brave on desktop, from the Chrome Web Store.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Get the extension' })).not.toBeInTheDocument();
  });

  it('offers Edge’s own store in Edge once both list Xomoni, and names both', () => {
    configured.listings = { chrome: CHROME_STORE, edge: EDGE_STORE };
    define('userAgent', EDGE_UA);
    render(<StoryInstall />);

    expect(screen.getByRole('link', { name: 'Get it for Edge' })).toHaveAttribute('href', EDGE_STORE);
    expect(
      screen.getByText('For Chrome, Edge and Brave on desktop, from the Chrome Web Store or Edge Add-ons.'),
    ).toBeInTheDocument();
  });

  it('on a phone, offers to send the install guide to the computer instead of installing', async () => {
    define('userAgent', IPHONE);
    const share = vi.fn(() => Promise.resolve());
    define('share', share);
    render(<StoryInstall />);

    expect(screen.queryByRole('link', { name: 'Get the extension' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send to my computer' }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: INSTALL_PAGE_URL }));
    // Where Xomoni comes from is still said under it.
    expect(screen.getByText(whereFrom([]))).toBeInTheDocument();
  });
});
