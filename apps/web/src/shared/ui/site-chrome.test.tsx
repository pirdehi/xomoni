// @vitest-environment happy-dom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, setLocation } from '@test/fakes/navigation';
import { GITHUB_URL, ISSUES_URL, RELEASES_URL, SECURITY_URL } from '@/shared/config/site';
import { BillingPagesProvider } from './billing-pages';
import { Logo, SERVICE_MENU, SiteFooter, SiteHeader } from './site-chrome';

// A visitor by default: the session cookie names no one. A test can sign someone in, or leave the cookie unread.
const session = vi.hoisted(() => ({ email: null as string | null | undefined, name: '' }));
vi.mock('@/shared/supabase/browser-session', () => ({
  watchSessionEmail: (onChange: (email: string | null, name?: string) => void) => {
    if (session.email !== undefined) onChange(session.email, session.name);
    return () => undefined;
  },
}));

beforeEach(() => {
  resetNavigation();
  session.email = null;
  session.name = '';
});
afterEach(() => {
  Reflect.deleteProperty(window, 'scrollY');
});

/** Sets how far the page is scrolled, as the browser would, and tells the page. */
function scrollTo(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  act(() => {
    window.dispatchEvent(new Event('scroll'));
  });
}

const banner = () => screen.getByRole('banner');
const main = () => within(banner()).getByRole('navigation', { name: 'Main' });
/** The menu's links on a computer, in order: the list beside the logo. */
const menuLinks = () =>
  within(main())
    .getAllByRole('listitem')
    .map((item) => item.querySelector('a, button')!);
const HERO = { action: { label: 'Create your account', href: '/signup' } };

describe('Logo', () => {
  it('links home with the name as its text, the image being decorative', () => {
    render(<Logo />);

    const link = screen.getByRole('link', { name: 'Xomoni' });
    expect(link).toHaveAttribute('href', '/');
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

  it('can be drawn as decoration alone, with no link and nothing for a screen reader', () => {
    const { container } = render(<Logo decorative className="extra" />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstElementChild).toHaveClass('extra');
  });
});

describe('SiteHeader (#687)', () => {
  it('shows How it works, Services, Pricing and Resources, in that order, beside the logo', async () => {
    render(<SiteHeader />);
    await within(banner()).findByRole('link', { name: 'Sign in' });

    expect(within(banner()).getByRole('link', { name: 'Xomoni' })).toHaveAttribute('href', '/');
    expect(menuLinks().map((el) => [el.textContent, el.getAttribute('href')])).toEqual([
      ['How it works', '/#how'],
      ['Services', null],
      ['Pricing', '/pricing'],
      ['Resources', '/resources'],
    ]);
    expect(within(banner()).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-haspopup', 'menu');
  });

  it('has no GitHub, Install or Privacy in the header any more: they are in the footer', async () => {
    render(<SiteHeader />);
    await within(banner()).findByRole('link', { name: 'Sign in' });
    for (const name of ['GitHub', 'Install', 'Privacy', 'Install the extension'])
      expect(within(banner()).queryByRole('link', { name })).not.toBeInTheDocument();
    expect(banner()).not.toHaveTextContent(/GitHub|Install|Privacy/);
  });

  it('offers a visitor Sign in and Create your account', async () => {
    render(<SiteHeader />);
    expect(await within(banner()).findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(within(banner()).getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/signup');
    expect(within(banner()).queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
  });

  it('offers a signed-in person the Dashboard and their account, never Create your account or Sign in (#686)', async () => {
    session.email = 'ada@example.com';
    render(<SiteHeader hero={HERO} />);

    expect(await within(banner()).findByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/auth/landing?from=sign-in',
    );
    expect(within(banner()).getByRole('button', { name: 'Account menu for ada@example.com, A' })).toBeInTheDocument();
    for (const name of ['Create your account', 'Create account', 'Sign in'])
      expect(within(banner()).queryByRole('link', { name })).not.toBeInTheDocument();
    // Not in the phone's menu either.
    await userEvent.click(within(banner()).getByRole('button', { name: 'Menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Menu' });
    expect(drawer).not.toHaveTextContent(/Create (your )?account/);
  });

  it('offers nothing to sign in to or make while the session is read, so a signed-in person never sees it flash', () => {
    session.email = undefined;
    render(<SiteHeader hero={HERO} />);
    expect(within(banner()).getByTestId('account-loading')).toBeInTheDocument();
    for (const name of ['Create your account', 'Create account', 'Sign in', 'Dashboard'])
      expect(within(banner()).queryByRole('link', { name })).not.toBeInTheDocument();
  });

  it('never shows a visitor an account menu or anyone’s details', async () => {
    render(<SiteHeader />);
    await within(banner()).findByRole('link', { name: 'Sign in' });
    expect(within(banner()).queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
    expect(within(banner()).queryByRole('link', { name: /Account settings/ })).not.toBeInTheDocument();
    expect(banner()).not.toHaveTextContent('Signed in as');
  });

  it('marks the part of the menu the page is under with aria-current, and nothing on the home page', async () => {
    const at = async (path: string) => {
      setLocation(path);
      const view = render(<SiteHeader />);
      await within(banner()).findByRole('link', { name: 'Sign in' });
      const marked = menuLinks()
        .filter((el) => el.getAttribute('aria-current') === 'page')
        .map((el) => el.textContent);
      view.unmount();
      return marked;
    };
    expect(await at('/')).toEqual([]);
    expect(await at('/pricing')).toEqual(['Pricing']);
    expect(await at('/resources')).toEqual(['Resources']);
    expect(await at('/services/footprint')).toEqual(['Services']);
    expect(await at('/privacy')).toEqual([]);
  });

  it('opens Services with the keyboard: Discovery, Brand book, Footprint, Planning, each its name alone; Escape gives focus back', async () => {
    setLocation('/services/brand-book');
    render(<SiteHeader />);
    const button = within(banner()).getByRole('button', { name: 'Services' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    button.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('menu', { name: 'Services' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => [item.textContent, item.getAttribute('href')]),
    ).toEqual([
      ['Discovery', '/services/discovery'],
      ['Brand book', '/services/brand-book'],
      ['Footprint', '/services/footprint'],
      ['Planning', '/services/planning'],
    ]);
    // Each disc is decoration: the name alone is what a screen reader says. The page's own service is marked.
    for (const item of within(menu).getAllByRole('menuitem'))
      expect(item.querySelector('[aria-hidden="true"] svg')).not.toBeNull();
    expect(within(menu).getByRole('menuitem', { name: 'Brand book' })).toHaveAttribute('aria-current', 'page');
    expect(within(menu).getByRole('menuitem', { name: 'Discovery' })).toHaveFocus();
    expect(SERVICE_MENU.items.map((item) => item.label)).toEqual(['Discovery', 'Brand book', 'Footprint', 'Planning']);

    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(within(menu).getByRole('menuitem', { name: 'Planning' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it('keeps the menu off the pages of the signed-in app and the bare pages', () => {
    const { unmount } = render(<SiteHeader app />);
    expect(screen.queryByRole('button', { name: 'Services' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Menu' })).not.toBeInTheDocument();
    expect(within(main()).queryByRole('link', { name: 'Pricing' })).not.toBeInTheDocument();
    // The account corner stays.
    expect(within(main()).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    unmount();
    render(<SiteHeader bare />);
    expect(screen.queryByRole('button', { name: 'Services' })).not.toBeInTheDocument();
  });

  it('shows the logo alone on a page for someone with no account, such as a rater’s form (#619)', async () => {
    render(<SiteHeader bare />);

    expect(within(banner()).getByRole('link', { name: 'Xomoni' })).toHaveAttribute('href', '/');
    expect(within(banner()).getAllByRole('link')).toHaveLength(1);
    expect(within(banner()).queryByRole('navigation')).not.toBeInTheDocument();
    expect(within(banner()).queryByRole('button')).not.toBeInTheDocument();
    await waitFor(() => expect(within(banner()).queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument());
  });

  it('is the paper bar on a page without a painted hero, from the start', () => {
    render(<SiteHeader />);
    expect(banner()).toHaveAttribute('data-look', 'paper');
    expect(banner()).not.toHaveAttribute('data-over-hero');
  });

  it('keeps the page’s top in the flow before the sticky header, taking no room and hidden from screen readers (#617)', () => {
    const { container } = render(<SiteHeader app />);
    const top = container.querySelector('[data-page-top]');
    expect(top).toHaveAttribute('aria-hidden', 'true');
    expect(top?.nextElementSibling?.tagName).toBe('HEADER');
    expect(top?.textContent).toBe('');
  });

  it('skips to the page’s main content, past the menu', async () => {
    render(
      <>
        <SiteHeader />
        <main>Content</main>
      </>,
    );
    const skip = screen.getByRole('link', { name: 'Skip to the content' });
    // Before the header, so it is the first thing Tab reaches.
    expect(skip.compareDocumentPosition(banner()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(skip);
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');
  });

  it('leaves the skip link alone on a page with no main content', async () => {
    render(<SiteHeader />);
    await userEvent.click(screen.getByRole('link', { name: 'Skip to the content' }));
    expect(document.body).toBeInTheDocument();
  });

  it('rises above the page while the phone’s menu is open', async () => {
    render(<SiteHeader />);
    expect(banner()).not.toHaveAttribute('data-drawer-open');
    await userEvent.click(within(banner()).getByRole('button', { name: 'Menu' }));
    expect(banner()).toHaveAttribute('data-drawer-open', '');
    await userEvent.keyboard('{Escape}');
    expect(banner()).not.toHaveAttribute('data-drawer-open');
  });

  describe('over a painted hero (#571)', () => {
    it('stands on the sky at the top, then on the paper bar from 8 px of scroll, all the way down', () => {
      render(<SiteHeader hero={HERO} />);
      expect(banner()).toHaveAttribute('data-over-hero', '');
      expect(banner()).toHaveAttribute('data-look', 'clear');
      scrollTo(8);
      expect(banner()).toHaveAttribute('data-look', 'clear');
      scrollTo(9);
      expect(banner()).toHaveAttribute('data-look', 'paper');
      scrollTo(9000);
      expect(banner()).toHaveAttribute('data-look', 'paper');
      scrollTo(0);
      expect(banner()).toHaveAttribute('data-look', 'clear');
    });

    it('opens on the paper bar when the page opens scrolled, as a link to one of its sections does', () => {
      Object.defineProperty(window, 'scrollY', { value: 2400, configurable: true });
      render(<SiteHeader hero={HERO} />);
      expect(banner()).toHaveAttribute('data-look', 'paper');
    });

    it('makes Create your account the paper button on the sky, and the night one with the half sun on paper', async () => {
      render(<SiteHeader hero={HERO} />);
      const create = () => within(banner()).getByRole('link', { name: 'Create your account' });
      await within(banner()).findByRole('link', { name: 'Sign in' });
      expect(create()).toHaveAttribute('data-appearance', 'on-sky');
      expect(create().querySelector('[data-sky-icon="sun-mark"]')).toBeNull();
      scrollTo(120);
      expect(create()).toHaveAttribute('data-appearance', 'primary');
      expect(create().querySelector('[data-sky-icon="sun-mark"]')).not.toBeNull();
    });

    it('leads Create your account to the hero’s sign-up, such as the brand book’s, and never to another action', async () => {
      const { unmount } = render(
        <SiteHeader hero={{ action: { label: 'Get your brand book', href: '/signup?next=%2Fbrand%2Fstart' } }} />,
      );
      expect(await within(banner()).findByRole('link', { name: 'Create your account' })).toHaveAttribute(
        'href',
        '/signup?next=%2Fbrand%2Fstart',
      );
      unmount();
      // Footprint's way in is the extension, which isn't the header's to offer.
      render(<SiteHeader hero={{ action: { label: 'Install the extension', href: '/install' } }} />);
      expect(await within(banner()).findByRole('link', { name: 'Create your account' })).toHaveAttribute(
        'href',
        '/signup',
      );
      expect(within(banner()).queryByRole('link', { name: 'Install the extension' })).not.toBeInTheDocument();
    });
  });
});

describe('SiteFooter (#687)', () => {
  /** The footer's columns: each heading with its links' words and addresses. */
  const columns = () =>
    within(screen.getByRole('navigation', { name: 'Site' }))
      .getAllByRole('list')
      .map((list) => [
        list.getAttribute('aria-labelledby') &&
          document.getElementById(list.getAttribute('aria-labelledby')!)?.textContent,
        within(list)
          .getAllByRole('link')
          .map((link) => [link.textContent, link.getAttribute('href')]),
      ]);

  it('says what Xomoni is, and that it is affiliated with neither X nor LinkedIn', () => {
    render(<SiteFooter />);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Xomoni' })).toHaveAttribute('href', '/');
    expect(footer).toHaveTextContent('Your Brand Management System. Know your brand, then show it.');
    expect(footer).toHaveTextContent('© 2026 Xomoni');
    expect(footer).toHaveTextContent('Not affiliated with X Corp. or LinkedIn Corporation.');
  });

  it('links every page a visitor may look for, in four columns (#242)', () => {
    render(<SiteFooter />);
    expect(columns()).toEqual([
      [
        'Services',
        [
          ['Discovery', '/services/discovery'],
          ['Brand book', '/services/brand-book'],
          ['Footprint', '/services/footprint'],
          ['Planning', '/services/planning'],
        ],
      ],
      [
        'Xomoni',
        [
          ['How it works', '/#how'],
          ['Pricing', '/pricing'],
          ['Resources', '/resources'],
        ],
      ],
      [
        'Trust',
        [
          ['Privacy', '/privacy'],
          ['Terms', '/terms'],
          ['Risks', '/risks'],
          ['Security', SECURITY_URL],
        ],
      ],
      [
        'More',
        [
          ['Install the extension', '/install'],
          ['What’s new', RELEASES_URL],
          ['Algorithm digest', '/algorithm'],
          ['Support', ISSUES_URL],
          ['GitHub', GITHUB_URL],
        ],
      ],
    ]);
  });

  it('lists the terms of sale and the refund policy only while the server shows them (#420, #422)', () => {
    const { unmount } = render(
      <BillingPagesProvider on={false}>
        <SiteFooter />
      </BillingPagesProvider>,
    );
    const off = within(screen.getByRole('navigation', { name: 'Site' }));
    expect(off.queryByRole('link', { name: 'Terms of sale' })).not.toBeInTheDocument();
    expect(off.queryByRole('link', { name: 'Refund policy' })).not.toBeInTheDocument();
    unmount();

    render(
      <BillingPagesProvider on>
        <SiteFooter />
      </BillingPagesProvider>,
    );
    expect(columns()[2]).toEqual([
      'Trust',
      [
        ['Privacy', '/privacy'],
        ['Terms', '/terms'],
        ['Terms of sale', '/terms-of-sale'],
        ['Refund policy', '/refunds'],
        ['Risks', '/risks'],
        ['Security', SECURITY_URL],
      ],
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

  it('names each column by its own title, unique on a page that holds two footers, and adds no heading to the page', () => {
    render(
      <>
        <SiteFooter />
        <SiteFooter />
      </>,
    );
    const ids = Array.from(document.querySelectorAll('footer ul[aria-labelledby]')).map((list) =>
      list.getAttribute('aria-labelledby'),
    );
    expect(ids).toHaveLength(8);
    expect(new Set(ids).size).toBe(ids.length);
    expect(document.querySelectorAll('footer h1, footer h2, footer h3')).toHaveLength(0);
  });
});
