// @vitest-environment happy-dom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, setLocation } from '@test/fakes/navigation';
import { PhoneMenu, WIDE_SCREEN } from './phone-menu';

// The session as this browser's cookie has it, driven by each test: undefined until read, null for a visitor.
const session = vi.hoisted(() => ({ email: null as string | null | undefined, name: '' }));
vi.mock('@/shared/supabase/browser-session', () => ({
  watchSessionEmail: (onChange: (email: string | null, name?: string) => void) => {
    if (session.email !== undefined) onChange(session.email, session.name);
    return () => undefined;
  },
}));

/** A `matchMedia` whose answer to the header's width the test sets, with listeners it can fire, as a screen turning. */
function stubScreen() {
  type Listener = () => void;
  let wide = false;
  const listeners = new Set<Listener>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === WIDE_SCREEN && wide;
    },
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  }));
  return {
    turn(next: boolean) {
      wide = next;
      act(() => listeners.forEach((l) => l()));
    },
  };
}

beforeEach(() => {
  resetNavigation();
  session.email = null;
  session.name = '';
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.style.overflow = '';
});

function renderMenu(onOpenChange = vi.fn()) {
  render(
    <>
      <PhoneMenu logo={<span>Logo</span>} onOpenChange={onOpenChange} />
      <main>
        <a href="/elsewhere">Page</a>
      </main>
    </>,
  );
  return onOpenChange;
}

const menuButton = () => screen.getByRole('button', { name: 'Menu' });
const drawer = () => screen.getByRole('dialog', { name: 'Menu' });
const open = async () => {
  await userEvent.click(menuButton());
  return drawer();
};
const links = (element: HTMLElement) =>
  within(element)
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);

describe('PhoneMenu, the phone’s drawer (#687)', () => {
  it('is a closed button at first, naming the dialog it opens only once it does', () => {
    renderMenu();
    expect(menuButton()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton()).not.toHaveAttribute('aria-controls');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens a modal dialog with focus on Close, tells the header, and stops the page behind from scrolling', async () => {
    const onOpenChange = renderMenu();
    const dialog = await open();

    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
    expect(menuButton()).toHaveAttribute('aria-controls', dialog.id);
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(document.documentElement.style.overflow).toBe('hidden');

    await userEvent.click(screen.getByRole('button', { name: 'Close menu' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(document.documentElement.style.overflow).toBe('');
    expect(menuButton()).toHaveFocus();
  });

  it('shows a visitor the services, the menu’s links, then Create your account and Sign in at the thumb', async () => {
    renderMenu();
    const dialog = await open();

    expect(links(dialog)).toEqual([
      ['Discovery', '/services/discovery'],
      ['Brand book', '/services/brand-book'],
      ['Footprint', '/services/footprint'],
      ['Planning', '/services/planning'],
      ['How it works', '/#how'],
      ['Pricing', '/pricing'],
      ['Resources', '/resources'],
      ['Create your account', '/signup'],
      ['Sign in', '/login'],
    ]);
    expect(within(dialog).getByRole('list', { name: 'Services' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Create your account' })).toHaveAttribute(
      'data-appearance',
      'primary',
    );
    expect(within(dialog).getByRole('link', { name: 'Sign in' })).toHaveAttribute('data-appearance', 'secondary');
    // GitHub, Install and Privacy left the menu for the footer; a visitor has nothing to sign out of.
    for (const name of ['GitHub', 'Install', 'Privacy', 'Dashboard'])
      expect(within(dialog).queryByRole('link', { name })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('Signed in as');
  });

  it('shows a signed-in person who they are, Sign out, and Dashboard at the thumb, never an account to make', async () => {
    session.email = 'sam@example.com';
    session.name = 'Sam';
    renderMenu();
    const dialog = await open();

    expect(dialog).toHaveTextContent('Signed in as Sam');
    expect(dialog).toHaveTextContent('sam@example.com');
    const signOut = within(dialog).getByRole('button', { name: 'Sign out' });
    expect(signOut).toHaveAttribute('type', 'submit');
    expect(signOut.closest('form')).toHaveAttribute('action', '/auth/signout');
    expect(signOut.closest('form')).toHaveAttribute('method', 'post');
    // Home, decided on the server: Your journey while the brand book is on (#736).
    expect(within(dialog).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/auth/landing?from=sign-in',
    );
    for (const name of ['Create your account', 'Sign in'])
      expect(within(dialog).queryByRole('link', { name })).not.toBeInTheDocument();
  });

  it('offers no action while the session is still read', async () => {
    session.email = undefined;
    renderMenu();
    const dialog = await open();
    for (const name of ['Create your account', 'Sign in', 'Dashboard'])
      expect(within(dialog).queryByRole('link', { name })).not.toBeInTheDocument();
  });

  it('marks the page the person is on with the sun dot: a service’s row, or Pricing', async () => {
    setLocation('/services/footprint');
    const { unmount } = render(<PhoneMenu logo={null} onOpenChange={() => undefined} />);
    let dialog = await open();
    expect(within(dialog).getByRole('link', { name: 'Footprint' })).toHaveAttribute('aria-current', 'page');
    expect(within(dialog).getByRole('link', { name: 'Planning' })).not.toHaveAttribute('aria-current');
    unmount();

    setLocation('/pricing');
    render(<PhoneMenu logo={null} onOpenChange={() => undefined} />);
    dialog = await open();
    expect(within(dialog).getByRole('link', { name: 'Pricing' })).toHaveAttribute('aria-current', 'page');
    expect(within(dialog).getByRole('link', { name: 'How it works' })).not.toHaveAttribute('aria-current');
  });

  it('keeps Tab inside: on from the last to Close, and back from Close to the last', async () => {
    renderMenu();
    const dialog = await open();
    const close = screen.getByRole('button', { name: 'Close menu' });
    const last = within(dialog).getByRole('link', { name: 'Sign in' });

    await userEvent.tab({ shift: true });
    expect(last).toHaveFocus();
    await userEvent.tab();
    expect(close).toHaveFocus();
    await userEvent.tab();
    expect(within(dialog).getByRole('link', { name: 'Discovery' })).toHaveFocus();
  });

  it('closes with Escape and with a tap on the scrim, focus back on Menu each time', async () => {
    renderMenu();
    await open();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();

    await open();
    await userEvent.click(screen.getByTestId('menu-scrim'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();

    // Pressing Menu again closes it too.
    await open();
    await userEvent.click(menuButton());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes as a link is followed', async () => {
    const onOpenChange = renderMenu();
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('link', { name: 'Footprint' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('closes once the screen is wide enough for the header’s links, and only then (#345)', async () => {
    const screenSize = stubScreen();
    const onOpenChange = renderMenu();
    await open();

    screenSize.turn(false);
    expect(drawer()).toBeInTheDocument();
    screenSize.turn(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    // Back to a phone's width, it stays closed until opened again.
    screenSize.turn(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
