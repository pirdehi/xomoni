// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetNavigation, router, setLocation } from '@test/fakes/navigation';
import { AuthModal } from './auth-modal';
import { authWindowTitleId } from './auth-window';

/** A stand-in for the window: its title, by which the dialog names itself, and something to focus. */
function Window() {
  return (
    <div>
      <h2 id={authWindowTitleId('dialog')}>Sign in to Xomoni</h2>
      <button type="button">Continue with Google</button>
    </div>
  );
}

// Found, not got: a dialog takes a moment to open on a busy machine.
const dialog = () => screen.findByRole('dialog', { name: 'Sign in to Xomoni' });

describe('AuthModal, the sign-in window over a page (#605, ADR-0059)', () => {
  beforeEach(() => {
    resetNavigation();
    setLocation('/login');
  });

  it.each(['/login', '/signup', '/forgot-password', '/login/two-factor'])(
    'is a modal dialog named by the window’s title at %s',
    async (path) => {
      setLocation(path);
      render(
        <AuthModal>
          <Window />
        </AuthModal>,
      );

      const surface = await dialog();
      expect(surface).toHaveAttribute('aria-modal', 'true');
      expect(surface).toHaveAttribute('data-auth-modal');
      expect(within(surface).getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
    },
  );

  it.each(['/', '/reset-password', '/auth/confirm', '/journey', '/product/login'])(
    'is not there at %s, where the slot only remembers the window',
    (path) => {
      setLocation(path);
      render(
        <AuthModal>
          <Window />
        </AuthModal>,
      );

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByText('Sign in to Xomoni')).toBeNull();
    },
  );

  it('goes back to the page underneath by its Close button, which comes after the window', async () => {
    render(
      <AuthModal>
        <Window />
      </AuthModal>,
    );

    const close = within(await dialog()).getByRole('button', { name: 'Close' });
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    expect(google.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(close);

    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('goes back on Escape', async () => {
    render(
      <AuthModal>
        <Window />
      </AuthModal>,
    );
    await dialog();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  });

  it('goes back on a click beside the window', async () => {
    render(
      <AuthModal>
        <Window />
      </AuthModal>,
    );
    await dialog();

    await userEvent.click(document.querySelector<HTMLElement>('.fui-DialogSurface__backdrop')!);

    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('leaves the document while Next.js keeps its route hidden, and is back when the route is shown again', async () => {
    const route = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <AuthModal>
          <Window />
        </AuthModal>
      </Activity>
    );
    const { rerender } = render(route('visible'));
    await dialog();

    // Not only out of sight: a hidden window's title and paint would be found, by their ids, before the next window's.
    rerender(route('hidden'));
    await waitFor(() => expect(document.getElementById(authWindowTitleId('dialog'))).toBeNull());
    expect(document.querySelector('[data-auth-modal]')).toBeNull();

    rerender(route('visible'));
    expect(await dialog()).toBeInTheDocument();
  });

  it('returns focus to what opened it when it goes', async () => {
    const opener = document.createElement('a');
    opener.href = '/login';
    opener.textContent = 'Sign in';
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(
      <AuthModal>
        <Window />
      </AuthModal>,
    );
    await dialog();

    unmount();

    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('hands focus back to the page’s own link after one window took another’s place (#606)', async () => {
    const opener = document.createElement('a');
    opener.href = '/login';
    opener.textContent = 'Sign in';
    document.body.append(opener);
    opener.focus();
    const first = render(
      <AuthModal>
        <Window />
      </AuthModal>,
    );
    // The way to the other window is pressed inside the first: it has the focus as the second opens.
    within(await dialog())
      .getByRole('button', { name: 'Continue with Google' })
      .focus();
    setLocation('/forgot-password');
    const second = render(
      <AuthModal>
        <Window />
      </AuthModal>,
    );

    // The first goes while the second is open: focus stays in the second.
    first.unmount();
    expect(document.activeElement).not.toBe(opener);

    second.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
