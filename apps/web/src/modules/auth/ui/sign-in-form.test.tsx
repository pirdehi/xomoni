// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, router, setLocation } from '@test/fakes/navigation';
import { TEST_TOKEN, resetTurnstile, turnstile } from '@test/fakes/turnstile';
import { browserAuth } from '../client/auth';
import { AUTH_ERROR_MESSAGES } from '../domain/auth-error';
import type * as Navigation from './navigation';
import { replacePage } from './navigation';
import { SignInForm } from './sign-in-form';

vi.mock('../client/auth', () => ({
  browserAuth: { signIn: vi.fn(), resendConfirmation: vi.fn() },
}));
vi.mock('./navigation', async (actual) => ({
  ...(await actual<typeof Navigation>()),
  replacePage: vi.fn(),
}));

const signIn = vi.mocked(browserAuth.signIn);
const resend = vi.mocked(browserAuth.resendConfirmation);

async function fillAndSubmit(email = 'me@example.com', password = 'correct horse battery') {
  await userEvent.type(screen.getByLabelText('Email'), email);
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('SignInForm', () => {
  beforeEach(() => {
    resetNavigation();
    resetTurnstile();
    signIn.mockReset();
    resend.mockReset();
    vi.mocked(replacePage).mockReset();
  });

  it('signs in with the captcha token and goes where the person was headed', async () => {
    setLocation('/login', 'next=/account');
    signIn.mockResolvedValue({ ok: true, next: '/account' });
    render(<SignInForm />);

    await fillAndSubmit();

    expect(signIn).toHaveBeenCalledWith({
      email: 'me@example.com',
      password: 'correct horse battery',
      next: '/account',
      captchaToken: TEST_TOKEN,
    });
    // Loaded anew, not through the client router, which may hold the page as a signed-out visitor's prefetch (#630).
    expect(replacePage).toHaveBeenCalledWith('/account');
    expect(router.replace).not.toHaveBeenCalled();
    // Tokens are single-use: the form asks for a new one after every submit.
    expect(turnstile.resets).toBe(1);
  });

  it('loads the page it was headed for anew in the window over a page too, past what the router kept (#630)', async () => {
    setLocation('/login', 'next=/brand/calendar');
    signIn.mockResolvedValue({ ok: true, next: '/brand/calendar' });
    render(<SignInForm inPlace />);

    await fillAndSubmit();

    expect(replacePage).toHaveBeenCalledWith('/brand/calendar');
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('loads the landing anew when the sign-in asked for no page, for the server to decide home (#565)', async () => {
    setLocation('/login');
    signIn.mockResolvedValue({ ok: true, next: '/auth/landing?from=sign-in' });
    render(<SignInForm />);

    await fillAndSubmit();

    expect(signIn).toHaveBeenCalledWith(expect.objectContaining({ next: null }));
    expect(replacePage).toHaveBeenCalledWith('/auth/landing?from=sign-in');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('loads the code page anew from a page of its own, where the client router would open it over this one (#608)', async () => {
    setLocation('/login', 'next=/account');
    signIn.mockResolvedValue({ ok: true, next: '/login/two-factor?next=%2Faccount' });
    render(<SignInForm />);

    await fillAndSubmit();

    expect(replacePage).toHaveBeenCalledWith('/login/two-factor?next=%2Faccount');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('in the window over a page, goes to the code through the client router, so its window takes this one’s place (#608)', async () => {
    setLocation('/login', 'next=/account');
    signIn.mockResolvedValue({ ok: true, next: '/login/two-factor?next=%2Faccount' });
    render(<SignInForm inPlace />);

    await fillAndSubmit();

    expect(router.replace).toHaveBeenCalledWith('/login/two-factor?next=%2Faccount');
    expect(router.refresh).toHaveBeenCalled();
    expect(replacePage).not.toHaveBeenCalled();
  });

  it('keeps the button off until the security check passes', () => {
    turnstile.outcome = 'silent';
    render(<SignInForm />);

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Running a quick security check');
  });

  it('shows the reason a sign-in failed, without navigating', async () => {
    signIn.mockResolvedValue({ ok: false, code: 'invalid_credentials' });
    render(<SignInForm />);

    await fillAndSubmit();

    expect(await screen.findByText(AUTH_ERROR_MESSAGES.invalid_credentials)).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    expect(replacePage).not.toHaveBeenCalled();
  });

  it('offers to resend the confirmation link when the email is not confirmed', async () => {
    signIn.mockResolvedValue({ ok: false, code: 'email_not_confirmed' });
    resend.mockResolvedValue({ ok: true, email: 'me@example.com' });
    render(<SignInForm />);

    await fillAndSubmit();
    await userEvent.click(await screen.findByRole('button', { name: 'Send the confirmation link again' }));

    expect(resend).toHaveBeenCalledWith({ email: 'me@example.com', captchaToken: TEST_TOKEN });
    expect(await screen.findByText('We sent a new confirmation link to me@example.com.')).toBeInTheDocument();
  });
});
