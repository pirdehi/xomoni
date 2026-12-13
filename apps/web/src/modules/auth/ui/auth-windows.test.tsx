// @vitest-environment happy-dom
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, setLocation } from '@test/fakes/navigation';
import { resetTurnstile } from '@test/fakes/turnstile';
import { browserAuth } from '../client/auth';
import { menuFoldKey, readMenuFold } from '@/modules/dashboard/ui/menu-folds';
import { ForgotPasswordWindow, SignInWindow, SignUpWindow, TwoFactorWindow } from './auth-windows';

vi.mock('../client/auth', () => ({
  browserAuth: {
    signIn: vi.fn(),
    signUp: vi.fn(),
    resendConfirmation: vi.fn(),
    startGoogleSignIn: vi.fn(),
    requestPasswordReset: vi.fn(),
  },
}));

const startGoogle = vi.mocked(browserAuth.startGoogleSignIn);

const win = (container: HTMLElement) => within(container.querySelector<HTMLElement>('[data-auth-window]')!);

/** Whether `first` comes before `second` in the page. */
const before = (first: HTMLElement, second: HTMLElement) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the sign-in windows (#605, ADR-0059)', () => {
  beforeEach(() => {
    resetNavigation();
    resetTurnstile();
    startGoogle.mockReset();
    setLocation('/login');
  });

  describe('SignInWindow', () => {
    it('resets the dashboard sidebar’s folds, so the next sign-in finds My brand open and My Channels closed (#694)', () => {
      window.sessionStorage.setItem(menuFoldKey('channels'), '1');
      window.sessionStorage.setItem(menuFoldKey('brand'), '0');
      render(<SignInWindow modal />);
      expect(readMenuFold('channels')).toBe(false);
      expect(readMenuFold('brand')).toBe(true);
    });

    it('offers Google first, then email and password, then the way to an account', async () => {
      const { container } = render(<SignInWindow />);
      const w = win(container);

      const google = await w.findByRole('button', { name: 'Continue with Google' });
      const or = w.getByRole('separator');
      const email = w.getByLabelText('Email');
      const submit = w.getByRole('button', { name: 'Sign in' });
      const signUp = w.getByRole('link', { name: 'Create an account' });
      expect(or).toHaveTextContent('or');
      expect(before(google, or)).toBe(true);
      expect(before(or, email)).toBe(true);
      expect(before(email, submit)).toBe(true);
      expect(before(submit, signUp)).toBe(true);
      expect(w.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
      expect(w.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password');
      expect(w.getByText(/This is your Xomoni account, not your X account/)).toBeInTheDocument();
    });

    it('loads Forgot password? as a page from a page of its own, and changes the window in place in the dialog (#606)', () => {
      const page = render(<SignInWindow />);
      expect(win(page.container).getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('data-nav', 'reload');
      page.unmount();

      const dialog = render(<SignInWindow modal />);
      const forgot = win(dialog.container).getByRole('link', { name: 'Forgot password?' });
      expect(forgot).toHaveAttribute('href', '/forgot-password');
      expect(forgot).toHaveAttribute('data-nav', 'replace');
    });

    it('starts Google’s sign-in with the page to come back to', async () => {
      setLocation('/login', 'next=/account');
      startGoogle.mockResolvedValue({ ok: false, code: 'unknown' });
      const { container } = render(<SignInWindow />);

      await userEvent.click(await win(container).findByRole('button', { name: 'Continue with Google' }));

      expect(startGoogle).toHaveBeenCalledWith('/account');
    });

    it('is the page’s h1 on a page of its own, where the sign-up is another page, loaded anew', () => {
      setLocation('/login', 'next=/welcome');
      const { container } = render(<SignInWindow />);
      const w = win(container);

      expect(w.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeInTheDocument();
      const signUp = w.getByRole('link', { name: 'Create an account' });
      expect(signUp).toHaveAttribute('href', '/signup?next=%2Fwelcome');
      expect(signUp).toHaveAttribute('data-nav', 'reload');
    });

    it('is an h2 in the dialog, where the sign-up takes its place', () => {
      setLocation('/login', 'next=/welcome');
      const { container } = render(<SignInWindow modal />);
      const w = win(container);

      expect(w.getByRole('heading', { level: 2, name: 'Sign in to Xomoni' })).toBeInTheDocument();
      expect(container.querySelector('h1')).toBeNull();
      const signUp = w.getByRole('link', { name: 'Create an account' });
      expect(signUp).toHaveAttribute('href', '/signup?next=%2Fwelcome');
      expect(signUp).toHaveAttribute('data-nav', 'replace');
    });

    it('shows first the error a sign-in with Google came back with', () => {
      setLocation('/login', 'error=Sign-in+was+cancelled.');
      const { container } = render(<SignInWindow />);
      const w = win(container);

      const alert = w.getByRole('alert');
      expect(alert).toHaveTextContent('Sign-in was cancelled.');
      expect(before(alert, w.getByRole('button', { name: 'Continue with Google' }))).toBe(true);
    });
  });

  describe('SignUpWindow', () => {
    beforeEach(() => setLocation('/signup'));

    it('resets the dashboard sidebar’s folds too (#694)', () => {
      window.sessionStorage.setItem(menuFoldKey('x'), '1');
      render(<SignUpWindow />);
      expect(readMenuFold('x')).toBe(false);
    });

    it('offers Google first, then a name, an email and a password, then the way to sign in', async () => {
      const { container } = render(<SignUpWindow />);
      const w = win(container);

      const google = await w.findByRole('button', { name: 'Sign up with Google' });
      const or = w.getByRole('separator');
      const name = w.getByLabelText('Name (optional)');
      const submit = w.getByRole('button', { name: 'Create account' });
      const signIn = w.getByRole('link', { name: 'Sign in' });
      expect(before(google, or)).toBe(true);
      expect(before(or, name)).toBe(true);
      expect(before(name, w.getByLabelText('Email'))).toBe(true);
      expect(before(w.getByLabelText('Password'), submit)).toBe(true);
      expect(before(submit, signIn)).toBe(true);
      expect(w.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password');
      expect(w.getByRole('list', { name: 'Password requirements' })).toBeInTheDocument();
      expect(w.getByText(/The extension also works without one/)).toBeInTheDocument();
    });

    it('starts Google’s sign-in from the sign-up too: the same button makes the account', async () => {
      setLocation('/signup', 'next=/brand/start');
      startGoogle.mockResolvedValue({ ok: false, code: 'unknown' });
      const { container } = render(<SignUpWindow modal />);

      await userEvent.click(await win(container).findByRole('button', { name: 'Sign up with Google' }));

      expect(startGoogle).toHaveBeenCalledWith('/brand/start');
    });

    it('is the page’s h1 on a page of its own, and an h2 in the dialog, where the sign-in takes its place', () => {
      setLocation('/signup', 'next=/brand/start');
      const page = render(<SignUpWindow />);
      expect(win(page.container).getByRole('heading', { level: 1, name: 'Create your Xomoni account' })).toBeVisible();
      expect(win(page.container).getByRole('link', { name: 'Sign in' })).toHaveAttribute('data-nav', 'reload');
      page.unmount();

      const dialog = render(<SignUpWindow modal />);
      expect(
        win(dialog.container).getByRole('heading', { level: 2, name: 'Create your Xomoni account' }),
      ).toBeVisible();
      const signIn = win(dialog.container).getByRole('link', { name: 'Sign in' });
      expect(signIn).toHaveAttribute('href', '/login?next=%2Fbrand%2Fstart');
      expect(signIn).toHaveAttribute('data-nav', 'replace');
    });
  });

  describe('ForgotPasswordWindow (#606)', () => {
    beforeEach(() => setLocation('/forgot-password'));

    it('asks for an email, then offers the way back to the sign-in; there is no Google here, and no password', async () => {
      const { container } = render(<ForgotPasswordWindow />);
      const w = win(container);

      expect(w.getByText('Lost the key?')).toBeInTheDocument();
      expect(w.getByText(/we’ll send you a link to choose a new password/)).toBeInTheDocument();
      const email = w.getByLabelText('Email');
      const submit = await w.findByRole('button', { name: 'Send reset link' });
      const signIn = w.getByRole('link', { name: 'Sign in' });
      expect(before(email, submit)).toBe(true);
      expect(before(submit, signIn)).toBe(true);
      expect(w.queryByRole('button', { name: /Google/ })).toBeNull();
      expect(w.queryByLabelText('Password')).toBeNull();
      expect(container.querySelector('[data-door-vignette]')).not.toBeNull();
    });

    it('is the page’s h1 on a page of its own, where the sign-in is another page, loaded anew', () => {
      const { container } = render(<ForgotPasswordWindow />);
      const w = win(container);

      expect(w.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument();
      const signIn = w.getByRole('link', { name: 'Sign in' });
      expect(signIn).toHaveAttribute('href', '/login');
      expect(signIn).toHaveAttribute('data-nav', 'reload');
    });

    it('is an h2 in the dialog, where the sign-in takes its place', () => {
      const { container } = render(<ForgotPasswordWindow modal />);
      const w = win(container);

      expect(w.getByRole('heading', { level: 2, name: 'Reset your password' })).toBeInTheDocument();
      expect(container.querySelector('h1')).toBeNull();
      expect(container.querySelector('[data-auth-window]')).toHaveAttribute('data-auth-window', 'dialog');
      expect(w.getByRole('link', { name: 'Sign in' })).toHaveAttribute('data-nav', 'replace');
    });
  });

  describe('TwoFactorWindow (#608)', () => {
    it('asks for the code: one more step, what to do, then the form the route gives it', () => {
      const { container } = render(
        <TwoFactorWindow>
          <button type="submit">Verify</button>
        </TwoFactorWindow>,
      );
      const w = win(container);

      expect(w.getByText('One more step')).toBeInTheDocument();
      expect(w.getByText('Enter the code from your authenticator app to finish signing in.')).toBeInTheDocument();
      expect(w.getByRole('button', { name: 'Verify' })).toBeInTheDocument();
      expect(container.querySelector('[data-door-vignette]')).not.toBeNull();
    });

    it('opened directly, stands over the painting: the page’s h1, with a note for a browser with JavaScript off', () => {
      const { container } = render(
        <TwoFactorWindow>
          <span>Form</span>
        </TwoFactorWindow>,
      );

      expect(container.querySelector('[data-auth-window]')).toHaveAttribute('data-auth-window', 'painting');
      expect(win(container).getByRole('heading', { level: 1, name: 'Two-step verification' })).toBeInTheDocument();
      expect(container.querySelector('noscript')).not.toBeNull();
    });

    it('in the dialog over a page, takes the sign-in window’s place: an h2, and no note, as the script is running', () => {
      const { container } = render(
        <TwoFactorWindow place="dialog">
          <span>Form</span>
        </TwoFactorWindow>,
      );

      expect(win(container).getByRole('heading', { level: 2, name: 'Two-step verification' })).toBeInTheDocument();
      expect(container.querySelector('h1')).toBeNull();
      expect(container.querySelector('noscript')).toBeNull();
    });
  });
});
