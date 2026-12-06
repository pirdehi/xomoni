// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, setLocation } from '@test/fakes/navigation';
import { ConfirmEmailWindow, confirmCopy } from './confirm-email-window';

vi.mock('../client/auth', () => ({
  browserAuth: { confirmEmailLink: vi.fn() },
}));

const TOKEN_HASH = 'pkce_0123456789abcdef0123456789abcdef0123456789abcdef01234567';

const win = (container: HTMLElement) => within(container.querySelector<HTMLElement>('[data-auth-window]')!);

describe('ConfirmEmailWindow, the window behind an emailed link (#606, #608)', () => {
  beforeEach(() => resetNavigation());

  it.each([
    ['signup', 'Almost there', 'Confirm your email address', 'One more click and your Xomoni account is ready.'],
    ['email', 'Almost there', 'Confirm your email address', 'One more click and your Xomoni account is ready.'],
    ['recovery', 'A new key', 'Reset your password', 'Continue to choose a new password for your Xomoni account.'],
    ['email_change', 'A new address', 'Confirm the email change', 'Confirm this address for your Xomoni account.'],
  ])('words a %s link for what it does, in the sign-in window', (type, eyebrow, title, description) => {
    setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=${type}`);
    const { container } = render(<ConfirmEmailWindow type={type} />);
    const w = win(container);

    expect(w.getByText(eyebrow)).toBeInTheDocument();
    expect(w.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(w.getByText(description)).toBeInTheDocument();
    expect(w.getByRole('button', { name: confirmCopy(type).action })).toBeEnabled();
    expect(container.querySelector('[data-door-vignette]')).not.toBeNull();
  });

  it('stands over the hero’s painting, the only place an emailed link opens: its title the page’s h1', () => {
    setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=signup`);
    const { container } = render(<ConfirmEmailWindow type="signup" />);

    expect(container.querySelector('[data-auth-window]')).toHaveAttribute('data-auth-window', 'painting');
    expect(screen.getByRole('heading', { level: 1 })).toHaveAttribute('id', 'auth-painting-title');
  });

  it.each(['magiclink', '__proto__', 'toString', 'constructor', '', null])(
    'uses the account confirmation’s wording for the type %j, which it does not know',
    (type) => {
      setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}`);
      render(<ConfirmEmailWindow type={type} />);

      expect(screen.getByRole('heading', { level: 1, name: 'Confirm your email address' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Confirm and continue' })).toBeInTheDocument();
    },
  );

  it('points to sign-in and password reset when the link does not work, each loaded as a page of its own', () => {
    setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=signup`);
    render(<ConfirmEmailWindow type="signup" />);

    expect(screen.getByText(/Link not working\?/)).toBeInTheDocument();
    // Followed by the client router, either would open as a window over this page (ADR-0059).
    const signIn = screen.getByRole('link', { name: 'Sign in' });
    expect(signIn).toHaveAttribute('href', '/login');
    expect(signIn).toHaveAttribute('data-nav', 'reload');
    const reset = screen.getByRole('link', { name: 'reset your password' });
    expect(reset).toHaveAttribute('href', '/forgot-password');
    expect(reset).toHaveAttribute('data-nav', 'reload');
  });
});

describe('confirmCopy', () => {
  it('gives each kind of link its own button', () => {
    expect(confirmCopy('signup').action).toBe('Confirm and continue');
    expect(confirmCopy('email').action).toBe('Confirm and continue');
    expect(confirmCopy('recovery').action).toBe('Continue');
    expect(confirmCopy('email_change').action).toBe('Confirm');
  });

  it('never reads a visitor’s text as anything but one of its own kinds', () => {
    for (const type of ['__proto__', 'hasOwnProperty', 'valueOf'])
      expect(confirmCopy(type).action).toBe('Confirm and continue');
  });
});
