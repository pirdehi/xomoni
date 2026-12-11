// @vitest-environment happy-dom
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '@test/fakes/navigation';
import { ACCOUNT_PATHS, HeaderAccount } from './header-account';

// The header's account corner with the session watcher it really uses (`watchSessionEmail`), fed the sessions this
// browser's Supabase client reports while a sign-in owes the code from the account's authenticator app (#610).

type Session = { access_token: string; user: { email: string; factors: { status: string }[] } };
type Listener = (event: string, session: Session | null) => void;
// The listener the header's watcher gave this browser's Supabase client, which each test calls with an auth event.
const client = vi.hoisted(() => {
  const state: { listener: Listener } = { listener: () => undefined };
  return state;
});
vi.mock('@/shared/supabase/browser', () => ({
  createBrowserSupabase: () => ({
    auth: {
      onAuthStateChange: (listener: Listener) => {
        client.listener = listener;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
  }),
}));

beforeEach(() => resetNavigation());

/** A token whose payload has `aal`, as Supabase writes it (base64url); the header never checks its signature. */
function token(aal: 'aal1' | 'aal2'): string {
  const json = new TextEncoder().encode(JSON.stringify({ aal, sub: 'u1' }));
  const payload = btoa(String.fromCharCode(...json))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `eyJhbGciOiJFUzI1NiJ9.${payload}.c2ln`;
}

const send = (event: string, session: Session | null) => act(() => client.listener(event, session));
const withApp = { email: 'ada@example.com', factors: [{ status: 'verified' }] };

describe('HeaderAccount while a sign-in owes its code (#610)', () => {
  it('shows Sign in, and nothing of the person, until the code is verified; then their menu', () => {
    render(<HeaderAccount />);

    send('SIGNED_IN', { access_token: token('aal1'), user: withApp });

    const signIn = screen.getByRole('link', { name: 'Sign in' });
    // `/login` leads to the code: the proxy sends a session that owes one to the code page.
    expect(signIn).toHaveAttribute('href', ACCOUNT_PATHS.signIn);
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('ada@example.com');

    send('MFA_CHALLENGE_VERIFIED', { access_token: token('aal2'), user: withApp });

    expect(screen.getByRole('button', { name: 'Account menu for ada@example.com, A' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', ACCOUNT_PATHS.dashboard);
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('goes back to Sign in when the half sign-in ends, and shows an account without an app after its password', () => {
    render(<HeaderAccount />);

    send('INITIAL_SESSION', { access_token: token('aal1'), user: withApp });
    send('SIGNED_OUT', null);
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();

    send('SIGNED_IN', { access_token: token('aal1'), user: { email: 'bo@example.com', factors: [] } });
    expect(screen.getByRole('button', { name: 'Account menu for bo@example.com, B' })).toBeInTheDocument();
  });
});
