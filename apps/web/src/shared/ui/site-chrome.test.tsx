// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GITHUB_URL, ISSUES_URL, RELEASES_URL, SECURITY_URL } from '@/shared/config/site';
import { BillingPagesProvider } from './billing-pages';
import { GithubMark, Logo, SERVICE_MENU, SiteFooter, SiteHeader } from './site-chrome';

// A visitor by default: the session cookie names no one. A test can sign someone in, or leave the cookie unread.
const session = vi.hoisted(() => ({ email: null as string | null | undefined }));
vi.mock('@/shared/supabase/browser-session', () => ({
  watchSessionEmail: (onChange: (email: string | null, name?: string) => void) => {
    if (session.email !== undefined) onChange(session.email, '');
    return () => undefined;
  },
}));

afterEach(() => {
  session.email = null;
});

/**
 * A `matchMedia` whose answer to the header's width (960 px and up) the test sets, with listeners it can fire, as a
 * screen turning; every other query, such as Fluent's reduced motion, doesn't match.
 */
function stubScreen(wide: boolean) {
  type Listener = (event: { matches: boolean }) => void;
  const listeners = new Set<Listener>();
  vi.stubGlobal('matchMedia', (query: string) =>
    query === '(min-width: 960px)'
      ? {
          get matches() {
            return wide;
          },
          addEventListener: (_: string, l: Listener) => listeners.add(l),
          removeEventListener: (_: string, l: Listener) => listeners.delete(l),
        }
      : { matches: false, addEventListener: () => undefined, removeEventListener: () => undefined },
  );
  return {
    turn(next: boolean) {
      wide = next;
      act(() => listeners.forEach((l) => l({ matches: next })));
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The phone's menu, in order: How it works, the services (#638), privacy, Install and GitHub. */
const PHONE_MENU = [
  ['How it works', '/#how'],
  ['Brand book', '/services/brand-book'],
  ['Footprint', '/services/footprint'],
  ['Planning', '/services/planning'],
  ['Privacy', '/#privacy'],
  ['Install', '/install'],
  ['GitHub', GITHUB_URL],
];

describe('Logo', () => {
  it('links home with the name as its text, the image being decorative', () => {
    render(<Logo />);

    const link = screen.getByRole('link', { name: 'Xomoni' });
    expect(link).toHaveAttribute('href', '/');
    // The logo image has an empty alt, so the link's accessible name is just the word.
    expect(within(link).getByRole('presentation')).toHaveAttribute('alt', '');
  });

  it('draws the letters after the mark as a picture, hidden from screen readers, so the name is read once', () => {
    render(<Logo />);

    const link = screen.getByRole('link', { name: 'Xomoni' });
    const letters = link.querySelector('[data-logo-letters]');
    expect(letters).toHaveAttribute('aria-hidden', 'true');
    expect(letters).toBeEmptyDOMElement();
    expect(link).toHaveTextContent(/^Xomoni$/);
  });
});

describe('GithubMark', () => {
  it('is hidden from screen readers and sized like an icon, one em square', () => {
    const { container } = render(<GithubMark className="mark" />);

    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('width', '1em');
    expect(svg).toHaveAttribute('height', '1em');
    expect(svg).toHaveClass('mark');
  });
});

describe('SiteHeader', () => {
  it('shows a visitor the default navigation and a sign-in link', async () => {
    render(<SiteHeader />);
    await screen.findByRole('link', { name: 'Sign in' });

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Xomoni' })).toHaveAttribute('href', '/');
    expect(within(banner).getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '/#how');
    // The brand book, the strategy and the footprint are the services' pages since #638, under one menu.
    expect(within(banner).queryByRole('link', { name: 'Brand book' })).not.toBeInTheDocument();
    expect(within(banner).queryByRole('link', { name: 'Content' })).not.toBeInTheDocument();
    expect(within(banner).queryByRole('link', { name: 'Footprint' })).not.toBeInTheDocument();
    expect(within(banner).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-haspopup', 'menu');
    expect(within(banner).getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/#privacy');
    // The home page's chapters since the redesign of 2026-12-05: Safety on X is folded in the footprint's chapter.
    expect(within(banner).queryByRole('link', { name: 'Safety' })).not.toBeInTheDocument();
    expect(within(banner).getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', GITHUB_URL);
    expect(within(banner).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    // Sign-in is the one call to action; the section links are quiet.
    expect(within(banner).getByRole('link', { name: 'Sign in' })).toHaveAttribute('data-appearance', 'primary');
    expect(within(banner).getByRole('link', { name: 'How it works' })).toHaveAttribute('data-appearance', 'subtle');
    expect(within(banner).getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    // Install is always one click away, without outshining Sign in (#242).
    expect(within(banner).getByRole('link', { name: 'Install' })).toHaveAttribute('href', '/install');
    expect(within(banner).getByRole('link', { name: 'Install' })).toHaveAttribute('data-appearance', 'secondary');
  });

  it('folds the links into a menu on a phone, opened and closed with the keyboard (#242)', async () => {
    render(<SiteHeader />);
    const button = screen.getByRole('button', { name: 'Menu' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => [item.textContent, item.getAttribute('href')]),
    ).toEqual(PHONE_MENU);
    // The services sit under their own heading.
    expect(within(menu).getByText('Services')).toBeInTheDocument();
    // It closes with Escape and gives focus back to the button; that focus moves into it is checked in a real
    // browser (e2e/install.spec.ts), as happy-dom doesn't run Fluent's focus management.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it('opens Services with the keyboard: only the three services, each its name alone, and Escape gives focus back (#638)', async () => {
    render(<SiteHeader />);
    const button = within(screen.getByRole('banner')).getByRole('button', { name: 'Services' });
    expect(button).not.toHaveAttribute('aria-expanded', 'true');
    button.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => [item.textContent, item.getAttribute('href')]),
    ).toEqual([
      ['Brand book', '/services/brand-book'],
      ['Footprint', '/services/footprint'],
      ['Planning', '/services/planning'],
    ]);
    // Each emblem is decorative: the name alone is what a screen reader says.
    for (const item of within(menu).getAllByRole('menuitem'))
      expect(item.querySelector('[aria-hidden="true"] svg')).not.toBeNull();
    expect(within(menu).queryByRole('menuitem', { name: 'All services' })).not.toBeInTheDocument();
    expect(SERVICE_MENU.items.map((item) => item.label)).toEqual(['Brand book', 'Footprint', 'Planning']);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
    // Space and the down arrow open it too, as a menu button does.
    await userEvent.keyboard(' ');
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    await userEvent.keyboard('{ArrowDown}');
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });

  it('keeps Services off the pages of the signed-in app and the bare pages', () => {
    const { unmount } = render(<SiteHeader app />);
    expect(screen.queryByRole('button', { name: 'Services' })).not.toBeInTheDocument();
    unmount();
    render(<SiteHeader bare />);
    expect(screen.queryByRole('button', { name: 'Services' })).not.toBeInTheDocument();
  });

  it('closes the menu once the screen is wide enough for the links, and only then (#345)', async () => {
    const screenSize = stubScreen(false);
    render(<SiteHeader />);
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    await screen.findByRole('menu');

    // Still a phone's width, such as a phone made taller: the menu stays.
    screenSize.turn(false);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    // A phone turned on its side, 844 px wide: the button is hidden, so the menu goes with it.
    screenSize.turn(true);
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    // Back to a phone's width, it stays closed until opened again.
    screenSize.turn(false);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });

  describe('over the home page’s hero (#571)', () => {
    const HERO = { action: { label: 'Get your brand book', href: '/signup?next=%2Fbrand%2Fstart' } };

    function withHero() {
      const hero = document.createElement('section');
      hero.setAttribute('data-hero', '');
      document.body.append(hero);
      return hero;
    }

    /** Sets how far the page is scrolled, as the browser would, and tells the page. */
    function scrollTo(y: number) {
      Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
      act(() => {
        window.dispatchEvent(new Event('scroll'));
      });
    }

    afterEach(() => {
      document.querySelector('[data-hero]')?.remove();
      Reflect.deleteProperty(window, 'scrollY');
    });

    it('keeps every link and its target, the phone’s menu, and adds the hero’s way in', async () => {
      withHero();
      render(<SiteHeader hero={HERO} />);
      await screen.findByRole('link', { name: 'Sign in' });

      const banner = screen.getByRole('banner');
      expect(within(banner).getByRole('button', { name: 'Services' })).toBeInTheDocument();
      for (const [name, href] of [
        ['Xomoni', '/'],
        ['How it works', '/#how'],
        ['Privacy', '/#privacy'],
        ['GitHub', GITHUB_URL],
        ['Install', '/install'],
        ['Sign in', '/login'],
        ['Get your brand book', HERO.action.href],
      ])
        expect(within(banner).getByRole('link', { name })).toHaveAttribute('href', href);
      expect(within(banner).getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
      expect(within(banner).getByRole('button', { name: 'Menu' })).toBeInTheDocument();
      // Install sits with the other links in the pill, so the hero's way in is the one call to action.
      expect(within(banner).getByRole('link', { name: 'Install' })).toHaveAttribute('data-appearance', 'subtle');
    });

    it('is clear at the top, and smoked glass once scrolled, all the way down: never the theme’s bar (#612)', () => {
      withHero();
      render(<SiteHeader hero={HERO} />);
      const banner = screen.getByRole('banner');

      expect(banner).toHaveAttribute('data-look', 'clear');
      scrollTo(120);
      expect(banner).toHaveAttribute('data-look', 'smoke');
      // Far past the hero, over the night of the page and its footer, it is still the smoked glass.
      scrollTo(9000);
      expect(banner).toHaveAttribute('data-look', 'smoke');
      scrollTo(0);
      expect(banner).toHaveAttribute('data-look', 'clear');
    });

    it('opens smoked when the page opens scrolled, as a link to one of its sections does', () => {
      withHero();
      Object.defineProperty(window, 'scrollY', { value: 2400, configurable: true });
      render(<SiteHeader hero={HERO} />);
      expect(screen.getByRole('banner')).toHaveAttribute('data-look', 'smoke');
    });

    it('changes the look of the logo, the pill, Sign in and the menu button with it, and not the way in', async () => {
      withHero();
      render(<SiteHeader hero={HERO} />);
      const banner = screen.getByRole('banner');
      const signIn = await within(banner).findByRole('link', { name: 'Sign in' });
      const parts = () =>
        [
          within(banner).getByRole('link', { name: 'Xomoni' }),
          within(banner).getByRole('link', { name: 'How it works' }).parentElement!,
          within(banner).getByRole('link', { name: 'How it works' }),
          signIn,
          within(banner).getByRole('button', { name: 'Menu' }),
          within(banner).getByRole('link', { name: HERO.action.label }),
        ].map((part) => part.className);

      const clear = parts();
      scrollTo(120);
      const smoke = parts();
      expect(smoke.slice(0, 5).map((look, i) => look === clear[i])).toEqual([false, false, false, false, false]);
      // The orange way in is the same on the sky and on the smoked glass.
      expect(smoke[5]).toBe(clear[5]);
    });

    it('opens the same phone menu, with every link', async () => {
      withHero();
      render(<SiteHeader hero={HERO} />);
      await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
      const menu = await screen.findByRole('menu');
      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((item) => [item.textContent, item.getAttribute('href')]),
      ).toEqual(PHONE_MENU);
    });

    it('offers a signed-in person the Dashboard, never the way in to make an account', async () => {
      session.email = 'ada@example.com';
      withHero();
      render(<SiteHeader hero={HERO} />);
      const banner = screen.getByRole('banner');
      expect(await within(banner).findByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
      expect(within(banner).queryByRole('link', { name: HERO.action.label })).not.toBeInTheDocument();
      expect(within(banner).queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    });

    it('holds the way in back while the session is read, so a signed-in person never sees it flash', () => {
      session.email = undefined;
      withHero();
      render(<SiteHeader hero={HERO} />);
      const banner = screen.getByRole('banner');
      expect(within(banner).getByTestId('account-loading')).toBeInTheDocument();
      expect(within(banner).queryByRole('link', { name: HERO.action.label })).not.toBeInTheDocument();
    });

    it('stays as on every other page without a hero: no look of its own and no extra call to action', () => {
      render(<SiteHeader />);
      const banner = screen.getByRole('banner');
      expect(banner).not.toHaveAttribute('data-look');
      expect(within(banner).queryByRole('link', { name: 'Get your brand book' })).not.toBeInTheDocument();
    });
  });

  it('keeps the page’s top in the flow before the sticky header, taking no room and hidden from screen readers (#617)', () => {
    const { container } = render(<SiteHeader app />);
    const top = container.querySelector('[data-page-top]');
    expect(top).not.toBeNull();
    expect(top).toHaveAttribute('aria-hidden', 'true');
    expect(top?.nextElementSibling?.tagName).toBe('HEADER');
    expect(top?.textContent).toBe('');
  });

  it('shows only the account corner on pages of the signed-in app', () => {
    render(<SiteHeader app />);

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).queryByRole('link', { name: 'How it works' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'GitHub' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Install' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'Menu' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('shows the logo alone on a page for someone with no account, such as a rater’s form (#619)', async () => {
    render(<SiteHeader bare />);

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Xomoni' })).toHaveAttribute('href', '/');
    expect(within(banner).getAllByRole('link')).toHaveLength(1);
    expect(within(banner).queryByRole('navigation')).not.toBeInTheDocument();
    expect(within(banner).queryByRole('button')).not.toBeInTheDocument();
    // No account corner, now or once a session would have been read.
    await waitFor(() => expect(within(banner).queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument());
    expect(within(banner).queryByRole('link', { name: 'Install' })).not.toBeInTheDocument();
  });
});

describe('SiteFooter', () => {
  it('credits the author, disclaims X, and links every page a visitor may look for (#242)', () => {
    render(<SiteFooter />);

    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent('Not affiliated with X Corp.');
    expect(footer).toHaveTextContent('MIT license');
    expect(within(footer).getByRole('link', { name: 'Omid Pirdehi' })).toHaveAttribute(
      'href',
      'https://github.com/pirdehi',
    );
    const nav = within(footer).getByRole('navigation', { name: 'Site' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Install', '/install'],
      ['What’s new', RELEASES_URL],
      ['Algorithm digest', '/algorithm'],
      ['Risks', '/risks'],
      ['Privacy', '/privacy'],
      ['Terms', '/terms'],
      ['Security', SECURITY_URL],
      ['Support', ISSUES_URL],
      ['GitHub', GITHUB_URL],
    ]);
  });

  it('has no theme control: the site is light for visitors, and the choice is the signed-in person’s, on their account page (#640)', () => {
    render(<SiteFooter />);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).queryByRole('radiogroup')).toBeNull();
    expect(within(footer).queryByRole('radio')).toBeNull();
    expect(within(footer).queryByText(/theme|dark/i)).toBeNull();
    expect(footer.querySelector('[data-theme-switch]')).toBeNull();
  });

  it('lists the plans, the terms of sale and the refund policy only while the server shows them (#420, #422)', () => {
    const { unmount } = render(
      <BillingPagesProvider on={false}>
        <SiteFooter />
      </BillingPagesProvider>,
    );
    const off = within(screen.getByRole('navigation', { name: 'Site' }));
    expect(off.queryByRole('link', { name: 'Terms of sale' })).not.toBeInTheDocument();
    expect(off.queryByRole('link', { name: 'Refunds' })).not.toBeInTheDocument();
    expect(off.queryByRole('link', { name: 'Plans' })).not.toBeInTheDocument();
    unmount();

    render(
      <BillingPagesProvider on>
        <SiteFooter />
      </BillingPagesProvider>,
    );
    const links = within(screen.getByRole('navigation', { name: 'Site' }))
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(links[1]).toEqual(['Plans', '/pricing']);
    expect(links.slice(5, 9)).toEqual([
      ['Privacy', '/privacy'],
      ['Terms', '/terms'],
      ['Terms of sale', '/terms-of-sale'],
      ['Refunds', '/refunds'],
    ]);
  });
});
