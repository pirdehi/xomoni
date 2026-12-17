// @vitest-environment happy-dom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, setLocation } from '@test/fakes/navigation';
import { BrandBookSwitchProvider } from './brand-book-switch';
import { ACCOUNT_PATHS, Avatar, HeaderAccount, SunMark, initialsOf } from './header-account';

// The session as this browser's cookie has it, driven by each test.
const session = vi.hoisted(() => {
  const state: { emit: (email: string | null, name?: string) => void; stopped: number } = {
    emit: () => undefined,
    stopped: 0,
  };
  return state;
});
vi.mock('@/shared/supabase/browser-session', () => ({
  watchSessionEmail: (onChange: (email: string | null, name?: string) => void) => {
    session.emit = onChange;
    return () => {
      session.stopped++;
    };
  },
}));

beforeEach(() => {
  session.stopped = 0;
  resetNavigation();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const signedIn = (email: string, name?: string) => act(() => session.emit(email, name));

describe('HeaderAccount', () => {
  it('holds its place, showing neither Sign in nor a menu, until the session is read', () => {
    render(<HeaderAccount />);

    expect(screen.getByTestId('account-loading')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Create/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
  });

  it('offers a visitor to sign in, a quiet link, and to create an account (#687)', () => {
    render(<HeaderAccount />);
    act(() => session.emit(null));

    const signIn = screen.getByRole('link', { name: 'Sign in' });
    expect(signIn).toHaveAttribute('href', ACCOUNT_PATHS.signIn);
    expect(signIn).toHaveAttribute('data-appearance', 'quiet');
    // On a computer the whole words; on a phone the short ones, the bar's one button.
    expect(screen.getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', ACCOUNT_PATHS.signUp);
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', ACCOUNT_PATHS.signUp);
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
  });

  it('makes Create your account the paper button on the sky, and the primary one with the half sun on paper', () => {
    const { unmount } = render(<HeaderAccount look="sky" />);
    act(() => session.emit(null));
    const onSky = screen.getByRole('link', { name: 'Create your account' });
    expect(onSky).toHaveAttribute('data-appearance', 'on-sky');
    // No sun on the sky: the hero's own button is the one main action there.
    expect(onSky.querySelector('[data-sky-icon="sun-mark"]')).toBeNull();
    unmount();

    render(<HeaderAccount look="paper" />);
    act(() => session.emit(null));
    const primary = screen.getByRole('link', { name: 'Create your account' });
    expect(primary).toHaveAttribute('data-appearance', 'primary');
    expect(primary.querySelector('[data-sky-icon="sun-mark"]')).not.toBeNull();
    // The sun is decoration: the name is the words alone.
    expect(primary.querySelector('[aria-hidden="true"] [data-sky-icon="sun-mark"]')).not.toBeNull();
  });

  it('leads Create your account where it is told, such as the brand book’s sign-up', () => {
    render(<HeaderAccount signUpHref="/signup?next=%2Fbrand%2Fstart" />);
    act(() => session.emit(null));
    for (const name of ['Create your account', 'Create account'])
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/signup?next=%2Fbrand%2Fstart');
  });

  it('never offers a signed-in person an account, or Sign in (#686)', () => {
    render(<HeaderAccount look="sky" />);
    signedIn('ada@example.com');

    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Create/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Create (your )?account/);
    const dashboard = screen.getByRole('link', { name: 'Dashboard' });
    expect(dashboard).toHaveAttribute('href', ACCOUNT_PATHS.home);
    expect(dashboard).toHaveAttribute('data-appearance', 'on-sky');
  });

  it('makes Dashboard the secondary button on paper', () => {
    render(<HeaderAccount look="paper" />);
    signedIn('ada@example.com');
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('data-appearance', 'secondary');
  });

  it('shows the display name’s initials, as the dashboard does, and the email’s without a name (#239)', () => {
    render(<HeaderAccount />);
    signedIn('ux@example.com', 'Omid Pirdehi');
    // The initials it shows are in its name too, so speech input can say them (WCAG 2.5.3, #342).
    expect(screen.getByRole('button', { name: 'Account menu for ux@example.com, OP' })).toHaveTextContent('OP');
    expect(screen.getByRole('link', { name: 'Account settings for ux@example.com, OP' })).toHaveAttribute(
      'href',
      ACCOUNT_PATHS.account,
    );

    signedIn('zed@example.com');
    expect(screen.getByRole('button', { name: 'Account menu for zed@example.com, Z' })).toHaveTextContent('Z');
  });

  it('opens a menu that names them, with the dashboard, their brand book, the settings and Sign out', async () => {
    render(
      <BrandBookSwitchProvider on>
        <HeaderAccount />
      </BrandBookSwitchProvider>,
    );
    signedIn('sam@example.com', 'Sam');

    await userEvent.click(screen.getByRole('button', { name: 'Account menu for sam@example.com, S' }));
    const menu = await screen.findByRole('menu', { name: 'Your account' });
    const panel = menu.parentElement!;
    expect(panel).toHaveTextContent('Signed in as Sam');
    expect(panel).toHaveTextContent('sam@example.com');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => [item.textContent, item.getAttribute('href')]),
    ).toEqual([
      ['Dashboard', ACCOUNT_PATHS.home],
      ['Your brand book', ACCOUNT_PATHS.brandBook],
      ['Settings', ACCOUNT_PATHS.account],
      ['Sign out', null],
    ]);
    // Each icon is decoration beside its words.
    for (const item of within(menu).getAllByRole('menuitem'))
      expect(item.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('leaves Your brand book out while the brand book isn’t shown to everyone, so it never leads to a 404', async () => {
    render(<HeaderAccount />);
    signedIn('ada@example.com');

    await userEvent.click(screen.getByRole('button', { name: /Account menu/ }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: 'Your brand book' })).not.toBeInTheDocument();
    // Without a display name, the email names them, once.
    expect(menu.parentElement).toHaveTextContent('Signed in as ada@example.com');
    expect(menu.parentElement!.textContent.match(/ada@example\.com/g)).toHaveLength(1);
  });

  it('leaves the Dashboard button out on Your journey too, home with the brand book on (#736)', () => {
    setLocation('/brand');
    render(<HeaderAccount />);
    signedIn('ada@example.com');

    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
  });

  it('sends Dashboard home through the landing, as a plain link, never to the dashboard itself (#736)', () => {
    setLocation('/');
    render(<HeaderAccount />);
    signedIn('ada@example.com');

    const home = screen.getByRole('link', { name: 'Dashboard' });
    expect(home).toHaveAttribute('href', '/auth/landing?from=sign-in');
    expect(home).not.toHaveAttribute('href', ACCOUNT_PATHS.dashboard);
  });

  it('leaves the Dashboard button out on the dashboard itself', () => {
    setLocation('/dashboard');
    render(<HeaderAccount />);
    signedIn('ada@example.com');

    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Account menu/ })).toBeInTheDocument();
  });

  it('signs out by posting the form the server expects', async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(function (
      this: HTMLFormElement,
    ) {
      // Checked in place of a real navigation, which happy-dom doesn't do.
      expect(this.getAttribute('action')).toBe(ACCOUNT_PATHS.signOut);
      expect(this.getAttribute('method')).toBe('post');
    });
    render(<HeaderAccount />);
    signedIn('ada@example.com');

    await userEvent.click(screen.getByRole('button', { name: /Account menu/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));

    expect(submit).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('follows signing in and out in another tab, and stops listening when it goes', () => {
    const { unmount } = render(<HeaderAccount />);
    signedIn('ada@example.com');
    expect(screen.getByRole('button', { name: /Account menu/ })).toBeInTheDocument();

    act(() => session.emit(null));
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();

    unmount();
    expect(session.stopped).toBe(1);
  });

  it('still names the menu when the session has no email', () => {
    render(<HeaderAccount />);
    signedIn('');

    expect(screen.getByRole('button', { name: 'Account menu for your account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Account settings for your account' })).toBeInTheDocument();
  });
});

describe('the account corner’s parts', () => {
  it('takes the initials from the display name, else the email', () => {
    expect(initialsOf({ email: 'sam@example.com', name: 'Sam Lee' })).toBe('SL');
    expect(initialsOf({ email: 'zed@example.com', name: '' })).toBe('Z');
  });

  it('draws an avatar as decoration, with a person in place of missing initials', () => {
    const { container, unmount } = render(<Avatar initials="S" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container).toHaveTextContent('S');
    unmount();
    const empty = render(<Avatar initials="" />);
    expect(empty.container.querySelector('[data-sky-icon="user"]')).not.toBeNull();
  });

  it('draws the half sun as decoration, at the size asked', () => {
    const { container } = render(<SunMark size={14} />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('svg')).toHaveAttribute('width', '14');
  });
});
