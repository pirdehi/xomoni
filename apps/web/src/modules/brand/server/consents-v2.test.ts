import { describe, expect, it, vi } from 'vitest';
import { NavigationThrow } from '@test/fakes/navigation';
import { fakeTestsV2Store, v2Consent } from '@test/fakes/brand-v2';
import { CONSENT_V2_PROBLEMS } from '../domain/consent-v2';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { type ConsentsDeps, accountConsents, withdrawConsentWork } from './consents-v2';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

function deps(store = fakeTestsV2Store(), more: Partial<ConsentsDeps> = {}): ConsentsDeps {
  return {
    viewer: () => Promise.resolve({ id: 'ada' }),
    requireViewer: () => Promise.resolve({ id: 'ada' }),
    store: () => Promise.resolve(store),
    ...more,
  };
}

describe('the account page’s consents (#622)', () => {
  it('reads the signed-in person’s consents', async () => {
    expect(await accountConsents(deps())).toEqual([v2Consent('tests')]);
  });

  it('reads nothing for a visitor, and nothing when the database fails, so the page still loads', async () => {
    const store = fakeTestsV2Store();
    expect(await accountConsents(deps(store, { viewer: () => Promise.resolve(null) }))).toBeNull();
    expect(store.consents).not.toHaveBeenCalled();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const down = fakeTestsV2Store({ consents: () => Promise.reject(new Error('down')) });
    expect(await accountConsents(deps(down))).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('withdraws a consent of the signed-in person’s', async () => {
    const store = fakeTestsV2Store();
    expect(await withdrawConsentWork('mood', deps(store))).toEqual({ withdrawn: true });
    expect(store.withdrawConsent).toHaveBeenCalledWith('mood');
  });

  it('sends a visitor to sign in first, and asks nothing', async () => {
    const store = fakeTestsV2Store();
    const out = deps(store, { requireViewer: () => Promise.reject(new NavigationThrow('/login?next=/account')) });
    await expect(withdrawConsentWork('tests', out)).rejects.toBeInstanceOf(NavigationThrow);
    expect(store.withdrawConsent).not.toHaveBeenCalled();
  });

  it('says why a withdrawal was refused, in words', async () => {
    expect(await withdrawConsentWork('everything', deps())).toEqual({ error: BRAND_PROBLEM_MESSAGES.bad_input });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const down = fakeTestsV2Store({ withdrawConsent: () => Promise.reject(new Error('down')) });
    expect(await withdrawConsentWork('tests', deps(down))).toEqual({ error: BRAND_PROBLEM_MESSAGES.failed });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
    expect(CONSENT_V2_PROBLEMS.tests_consent_required).toMatch(/five tests/);
  });
});
