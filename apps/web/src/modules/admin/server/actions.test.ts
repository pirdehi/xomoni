import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN, ARCHETYPES_SESSION, GRACE_ID, fakeConsoleStore } from '@test/fakes/admin-console';
import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { revalidatePath } from 'next/cache';
import { ADMIN_PROBLEM_MESSAGES, ANSWERS_GONE, AdminError } from '../domain/problems';
import { requireSuperadmin } from './access';
import * as actions from './actions';
import { deleteUserAccount, setUserSuspended, showTestAnswers, signOutUserEverywhere } from './actions';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('./access', () => ({ requireSuperadmin: vi.fn() }));

function signedInAs(store = fakeConsoleStore()) {
  vi.mocked(requireSuperadmin).mockResolvedValue({ admin: ADMIN, store });
  return store;
}

beforeEach(() => {
  vi.mocked(requireSuperadmin).mockReset();
  vi.mocked(revalidatePath).mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('console actions (#516)', () => {
  it('signs an account out everywhere, says how many sessions ended, and refreshes the console', async () => {
    const store = signedInAs();
    expect(await signOutUserEverywhere(GRACE_ID)).toEqual({ done: 'Signed out everywhere: 3 sessions ended.' });
    expect(requireSuperadmin).toHaveBeenCalledWith(`/product/users/${GRACE_ID}`);
    expect(store.signOutUser).toHaveBeenCalledWith(GRACE_ID);
    expect(revalidatePath).toHaveBeenCalledWith('/product', 'layout');
  });

  it('suspends and restores an account', async () => {
    const store = signedInAs();
    expect(await setUserSuspended(GRACE_ID, true)).toEqual({ done: 'Suspended: the account can’t sign in.' });
    expect(await setUserSuspended(GRACE_ID, false)).toEqual({ done: 'Restored: the account can sign in again.' });
    expect(store.setBanned.mock.calls).toEqual([
      [GRACE_ID, true],
      [GRACE_ID, false],
    ]);
  });

  it('deletes an account once its email is typed, then goes back to the users list', async () => {
    const store = signedInAs();
    expect(await redirectOf(deleteUserAccount(GRACE_ID, 'grace@example.com'))).toBe('/product/users');
    expect(store.deleteUser).toHaveBeenCalledWith(GRACE_ID);
    expect(revalidatePath).toHaveBeenCalledWith('/product', 'layout');
  });

  it('deletes nothing when the email doesn’t match', async () => {
    const store = signedInAs();
    expect(await deleteUserAccount(GRACE_ID, 'someone@example.com')).toEqual({
      error: ADMIN_PROBLEM_MESSAGES['confirm-mismatch'],
    });
    expect(store.deleteUser).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('checks the caller first: anyone but a super-admin gets the 404 and nothing happens', async () => {
    vi.mocked(requireSuperadmin).mockRejectedValue(new NavigationThrow('not-found'));
    expect(await redirectOf(signOutUserEverywhere(GRACE_ID))).toBe('not-found');
    expect(await redirectOf(setUserSuspended(GRACE_ID, true))).toBe('not-found');
    expect(await redirectOf(deleteUserAccount(GRACE_ID, 'grace@example.com'))).toBe('not-found');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses the super-admin’s own account and another super-admin’s, with plain words', async () => {
    const store = signedInAs();
    expect(await signOutUserEverywhere(ADMIN.id)).toEqual({ error: ADMIN_PROBLEM_MESSAGES.self });
    expect(store.signOutUser).not.toHaveBeenCalled();

    signedInAs(fakeConsoleStore({ user: vi.fn(() => Promise.resolve({ ...fakeUser(), superadmin: true })) }));
    expect(await setUserSuspended(GRACE_ID, true)).toEqual({ error: ADMIN_PROBLEM_MESSAGES.superadmin });
  });

  it('turns the database’s refusal into plain words, logging only unexpected failures', async () => {
    signedInAs(
      fakeConsoleStore({ setBanned: vi.fn(() => Promise.reject(new AdminError('forbidden', 'Not allowed.'))) }),
    );
    expect(await setUserSuspended(GRACE_ID, true)).toEqual({ error: ADMIN_PROBLEM_MESSAGES.forbidden });
    expect(console.error).not.toHaveBeenCalled();

    signedInAs(fakeConsoleStore({ signOutUser: vi.fn(() => Promise.reject(new Error('network'))) }));
    expect(await signOutUserEverywhere(GRACE_ID)).toEqual({ error: ADMIN_PROBLEM_MESSAGES.failed });
    expect(console.error).toHaveBeenCalledWith('console: sign out everywhere failed', 'network');
  });

  it('refuses input that can’t be an account or a choice before checking anything', async () => {
    for (const target of [undefined, '', 42, 'x'.repeat(200)]) {
      expect((await signOutUserEverywhere(target)).error).toBeDefined();
      expect((await setUserSuspended(target, true)).error).toBeDefined();
      expect((await deleteUserAccount(target, 'a@b.c')).error).toBeDefined();
    }
    expect((await setUserSuspended(GRACE_ID, 'yes')).error).toBe(ADMIN_PROBLEM_MESSAGES.failed);
    expect((await deleteUserAccount(GRACE_ID, null)).error).toBe(ADMIN_PROBLEM_MESSAGES['confirm-mismatch']);
    expect(requireSuperadmin).not.toHaveBeenCalled();
  });
});

describe('the console’s Server Actions file', () => {
  it('exports only async functions, as a "use server" file must (its words live in the domain)', () => {
    for (const [name, value] of Object.entries(actions)) {
      expect(value, name).toBeInstanceOf(Function);
      expect((value as () => unknown).constructor.name, name).toBe('AsyncFunction');
    }
  });
});

describe('showTestAnswers (#545): a test’s answers, only on demand', () => {
  it('gives a super-admin the answers, asking the database for that one test, and refreshes nothing', async () => {
    const store = signedInAs();
    const state = await showTestAnswers(GRACE_ID, ARCHETYPES_SESSION);
    expect(state.error).toBeUndefined();
    expect(state.answers?.answers.map((a) => a.text)).toEqual(['I look things up.', 'I avoid reading.']);
    expect(store.brandAnswers).toHaveBeenCalledTimes(1);
    expect(store.brandAnswers).toHaveBeenCalledWith(ARCHETYPES_SESSION);
    expect(requireSuperadmin).toHaveBeenCalledWith(`/product/users/${GRACE_ID}`);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses anyone but a super-admin before asking the database (the 404)', async () => {
    vi.mocked(requireSuperadmin).mockRejectedValue(new NavigationThrow('not-found'));
    expect(await redirectOf(showTestAnswers(GRACE_ID, ARCHETYPES_SESSION))).toBe('not-found');
  });

  it('sends a signed-out super-admin to the console’s sign-in, back to the account’s page', async () => {
    const next = `/product/login?next=${encodeURIComponent(`/product/users/${GRACE_ID}`)}`;
    vi.mocked(requireSuperadmin).mockRejectedValue(new NavigationThrow(next));
    expect(await redirectOf(showTestAnswers(GRACE_ID, ARCHETYPES_SESSION))).toBe(next);
  });

  it('sends a super-admin who owes a code from their app to the code page; the database refuses them too', async () => {
    vi.mocked(requireSuperadmin).mockRejectedValue(new NavigationThrow('/login/two-factor?next=%2Fproduct'));
    expect(await redirectOf(showTestAnswers(GRACE_ID, ARCHETYPES_SESSION))).toBe('/login/two-factor?next=%2Fproduct');

    // Should a session below aal2 reach the database, its 42501 reads as refused, never as answers.
    signedInAs(
      fakeConsoleStore({ brandAnswers: vi.fn(() => Promise.reject(new AdminError('forbidden', 'Not allowed.'))) }),
    );
    expect(await showTestAnswers(GRACE_ID, ARCHETYPES_SESSION)).toEqual({ error: ADMIN_PROBLEM_MESSAGES.forbidden });
    expect(console.error).not.toHaveBeenCalled();
  });

  it('refuses input that can’t be a test or an account, before checking anything', async () => {
    const store = signedInAs();
    for (const session of [undefined, null, '', 42, 'not-a-uuid', `${ARCHETYPES_SESSION}x`, 'x'.repeat(5000), {}]) {
      expect(await showTestAnswers(GRACE_ID, session)).toEqual({ error: ADMIN_PROBLEM_MESSAGES['not-found'] });
    }
    for (const user of [undefined, '', 7, 'x'.repeat(200)]) {
      expect(await showTestAnswers(user, ARCHETYPES_SESSION)).toEqual({ error: ADMIN_PROBLEM_MESSAGES['not-found'] });
    }
    expect(requireSuperadmin).not.toHaveBeenCalled();
    expect(store.brandAnswers).not.toHaveBeenCalled();
  });

  it('says the answers are gone when the test no longer exists', async () => {
    signedInAs();
    expect(await showTestAnswers(GRACE_ID, '7a000000-0000-4000-8000-0000000000ff')).toEqual({ error: ANSWERS_GONE });
  });

  it('says the database failed in plain words, and logs why', async () => {
    signedInAs(fakeConsoleStore({ brandAnswers: vi.fn(() => Promise.reject(new Error('timeout'))) }));
    expect(await showTestAnswers(GRACE_ID, ARCHETYPES_SESSION)).toEqual({ error: ADMIN_PROBLEM_MESSAGES.failed });
    expect(console.error).toHaveBeenCalledWith('console: show answers failed', 'timeout');
  });
});

function fakeUser() {
  return {
    id: GRACE_ID,
    email: 'grace@example.com',
    createdAt: '',
    lastSignInAt: null,
    confirmed: true,
    providers: [],
    mfa: false,
    banned: false,
    superadmin: false,
    plan: null,
    choices: { dailyStats: false, weeklyEmail: false, healthAlert: false },
    devices: [],
    jobs: [],
    sessionCount: 0,
    sessions: [],
  };
}
