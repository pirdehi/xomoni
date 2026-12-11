import { describe, expect, it, vi } from 'vitest';

type Factor = { status: string };
type Listener = (
  event: string,
  session: {
    access_token?: string;
    user: { id?: string; email?: string; user_metadata?: Record<string, unknown>; factors?: Factor[] | null };
  } | null,
) => void;
const auth = vi.hoisted(() => ({
  onAuthStateChange: vi.fn<(listener: Listener) => { data: { subscription: { unsubscribe: () => void } } }>(),
}));
vi.mock('./browser', () => ({ createBrowserSupabase: () => ({ auth }) }));

const { watchSessionEmail } = await import('./browser-session');

/** Starts watching; returns the session events to send and what `onChange` was told. */
function watch() {
  const unsubscribe = vi.fn();
  let listener: Listener = () => undefined;
  auth.onAuthStateChange.mockImplementation((l) => {
    listener = l;
    return { data: { subscription: { unsubscribe } } };
  });
  const seen: [string | null, string][] = [];
  const stop = watchSessionEmail((email, name) => seen.push([email, name ?? '']));
  return { send: (...args: Parameters<Listener>) => listener(...args), seen, stop, unsubscribe };
}

/** A token with `payload` as Supabase signs it: base64url, no padding. The signature is never read here. */
const token = (payload: unknown) =>
  `eyJhbGciOiJFUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.c2ln`;

const verified: Factor = { status: 'verified' };
const unverified: Factor = { status: 'unverified' };

describe('watchSessionEmail', () => {
  it('passes on the email of the session, null once signed out, and stops when asked', () => {
    const { send, seen, stop, unsubscribe } = watch();

    send('INITIAL_SESSION', { user: { email: 'ada@example.com', user_metadata: { full_name: ' Ada Lovelace ' } } });
    send('SIGNED_OUT', null);
    send('SIGNED_IN', { user: {} });
    send('TOKEN_REFRESHED', { user: { email: 'g@example.com', user_metadata: { full_name: '', name: 'Grace' } } });
    stop();

    expect(seen).toEqual([
      ['ada@example.com', 'Ada Lovelace'],
      [null, ''],
      ['', ''],
      ['g@example.com', 'Grace'],
    ]);
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('counts a sign-in that still owes the code as signed out, and names the person once the code is verified (#610)', () => {
    const { send, seen } = watch();
    const user = { email: 'ada@example.com', user_metadata: { full_name: 'Ada' }, factors: [verified] };

    // The password is right: the session is aal1, and the account has an authenticator app.
    send('SIGNED_IN', { access_token: token({ aal: 'aal1', email: user.email }), user });
    // A refreshed token stays at aal1 until the code: still no one shown.
    send('TOKEN_REFRESHED', { access_token: token({ aal: 'aal1' }), user });
    send('MFA_CHALLENGE_VERIFIED', { access_token: token({ aal: 'aal2' }), user });

    expect(seen).toEqual([
      [null, ''],
      [null, ''],
      ['ada@example.com', 'Ada'],
    ]);
  });

  it('signs in at aal1 an account without an app, or whose only app is still being added', () => {
    const { send, seen } = watch();
    const aal1 = token({ aal: 'aal1' });

    send('SIGNED_IN', { access_token: aal1, user: { email: 'a@example.com', factors: [] } });
    send('SIGNED_IN', { access_token: aal1, user: { email: 'b@example.com', factors: [unverified] } });
    send('SIGNED_IN', { access_token: aal1, user: { email: 'c@example.com', factors: null } });

    expect(seen).toEqual([
      ['a@example.com', ''],
      ['b@example.com', ''],
      ['c@example.com', ''],
    ]);
  });

  it('reads a token it cannot decode, or one without the claim, as aal1: an account with an app shows no one', () => {
    const { send, seen } = watch();
    const user = { email: 'ada@example.com', factors: [unverified, verified] };

    for (const access_token of [
      'not-a-token',
      'a.@@@.c',
      `a.${Buffer.from('{"aal":').toString('base64url')}.c`,
      token(null),
      token({ sub: 'someone' }),
      token({ aal: 'AAL2' }),
      undefined,
    ]) {
      send('SIGNED_IN', { ...(access_token !== undefined && { access_token }), user });
    }

    expect(seen).toEqual(Array.from({ length: 7 }, () => [null, '']));
  });

  it('reads the claim from a base64url token whose payload holds text beyond ASCII', () => {
    const { send, seen } = watch();
    // A name whose bytes give base64url's own characters, `-` and `_`, and a length that needs padding it lacks.
    const name = 'Zoë ستاره ~~~ ???';
    const access_token = token({ aal: 'aal2', user_metadata: { full_name: name } });
    expect(access_token.split('.')[1]).toMatch(/-.*_|_.*-/);
    expect((access_token.split('.')[1] ?? '').length % 4).not.toBe(0);

    send('SIGNED_IN', { access_token, user: { email: 'z@example.com', user_metadata: { name }, factors: [verified] } });

    expect(seen).toEqual([['z@example.com', name]]);
  });

  it('passes on the account id with the email, and none once signed out or while a code is owed (#640)', () => {
    const unsubscribe = vi.fn();
    let listener: Listener = () => undefined;
    auth.onAuthStateChange.mockImplementation((l) => {
      listener = l;
      return { data: { subscription: { unsubscribe } } };
    });
    const accounts: string[] = [];
    watchSessionEmail((_email, _name, account) => accounts.push(account ?? 'missing'));
    const id = '4b7c1f3e-0000-4000-8000-000000000001';
    const user = { id, email: 'ada@example.com' };

    listener('SIGNED_IN', { user });
    listener('SIGNED_IN', { access_token: token({ aal: 'aal1' }), user: { ...user, factors: [verified] } });
    listener('SIGNED_IN', { user: { email: 'no-id@example.com' } });
    listener('SIGNED_OUT', null);

    expect(accounts).toEqual([id, '', '', '']);
  });
});
