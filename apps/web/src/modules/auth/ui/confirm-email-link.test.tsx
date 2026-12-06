// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, router, setLocation } from '@test/fakes/navigation';
import { browserAuth } from '../client/auth';
import { AUTH_ERROR_MESSAGES } from '../domain/auth-error';
import { ConfirmEmailLink } from './confirm-email-link';
import type * as Navigation from './navigation';
import { replacePage } from './navigation';

vi.mock('../client/auth', () => ({
  browserAuth: { confirmEmailLink: vi.fn() },
}));
vi.mock('./navigation', async (actual) => ({
  ...(await actual<typeof Navigation>()),
  replacePage: vi.fn(),
}));

const confirmLink = vi.mocked(browserAuth.confirmEmailLink);

const TOKEN_HASH = 'pkce_0123456789abcdef0123456789abcdef0123456789abcdef01234567';

describe('ConfirmEmailLink', () => {
  beforeEach(() => {
    resetNavigation();
    confirmLink.mockReset();
    vi.mocked(replacePage).mockReset();
  });

  it('does not use up the one-time link just by opening the page', () => {
    setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=signup&next=/dashboard`);
    render(<ConfirmEmailLink action="Confirm and continue" />);

    // Mail scanners open links on their own; only a click may verify.
    expect(confirmLink).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('verifies the link on click, then follows it', async () => {
    setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=signup&next=/dashboard`);
    confirmLink.mockResolvedValue({ ok: true, next: '/dashboard' });
    render(<ConfirmEmailLink action="Confirm and continue" />);

    await userEvent.click(screen.getByRole('button', { name: 'Confirm and continue' }));

    expect(confirmLink).toHaveBeenCalledOnce();
    expect(confirmLink).toHaveBeenCalledWith({ token_hash: TOKEN_HASH, type: 'signup', next: '/dashboard' });
    expect(replacePage).toHaveBeenCalledWith('/dashboard');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each(['/auth/landing', '/auth/landing?next=%2Fconnect'])(
    'loads the landing %s anew after a sign-up’s confirmation, for the server to decide (#544)',
    async (landing) => {
      setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=email&next=/dashboard`);
      confirmLink.mockResolvedValue({ ok: true, next: landing });
      render(<ConfirmEmailLink action="Confirm and continue" />);

      await userEvent.click(screen.getByRole('button', { name: 'Confirm and continue' }));

      expect(replacePage).toHaveBeenCalledWith(landing);
      expect(router.replace).not.toHaveBeenCalled();
    },
  );

  it.each(['/reset-password', '/login/two-factor?next=%2Freset-password', '/account?email=changed'])(
    'loads any other page, such as %s, anew too: nothing of the link’s page stays behind it (#608)',
    async (next) => {
      setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=recovery`);
      confirmLink.mockResolvedValue({ ok: true, next });
      render(<ConfirmEmailLink action="Continue" />);

      await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

      expect(replacePage).toHaveBeenCalledWith(next);
      expect(router.replace).not.toHaveBeenCalled();
      expect(router.refresh).not.toHaveBeenCalled();
    },
  );

  it('passes missing parameters on as null, for the use case to reject', async () => {
    setLocation('/auth/confirm');
    confirmLink.mockResolvedValue({ ok: false, code: 'link_invalid_or_expired' });
    render(<ConfirmEmailLink action="Confirm and continue" />);

    await userEvent.click(screen.getByRole('button', { name: 'Confirm and continue' }));

    expect(confirmLink).toHaveBeenCalledWith({ token_hash: null, type: null, next: null });
  });

  it('is one button, worded as it is told, and nothing else until something goes wrong', () => {
    setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=email_change`);
    render(<ConfirmEmailLink action="Confirm" />);

    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains a used or expired link and does not let the person retry it', async () => {
    setLocation('/auth/confirm', `token_hash=${TOKEN_HASH}&type=recovery`);
    confirmLink.mockResolvedValue({ ok: false, code: 'link_invalid_or_expired' });
    render(<ConfirmEmailLink action="Continue" />);

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(AUTH_ERROR_MESSAGES.link_invalid_or_expired);
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
