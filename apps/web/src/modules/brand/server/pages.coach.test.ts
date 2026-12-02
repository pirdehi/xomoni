import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COACH_MESSAGES, PROFILE, fakeBrandAi, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { coachPageData } from './pages';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

const NO_CONSENT = { ...PROFILE, consentAt: null, consentVersion: null };

describe('the coach’s page (#546)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('gives the conversation, the questions left and the next step, at any stage after consent', async () => {
    const store = fakeBrandStore({ coachMessages: () => Promise.resolve(COACH_MESSAGES) });
    const deps = fakeBrandDeps({}, store);
    const page = await coachPageData(deps, fakeBrandAi());
    expect(page).toMatchObject({ ok: true, data: { questionsLeft: 20, nextStep: 'tests' } });
    if (!page.ok) throw new Error('loaded');
    expect(page.data.entries).toHaveLength(COACH_MESSAGES.length);
    expect(page.data.entries[3]?.kind).toBe('refusal');
    expect(page.data.entries[5]?.kind).toBe('safety');
    expect(deps.requireViewer).toHaveBeenCalledWith('/brand/coach');
  });

  it('is empty on the first visit', async () => {
    const page = await coachPageData(fakeBrandDeps(), fakeBrandAi());
    expect(page).toMatchObject({ ok: true, data: { entries: [] } });
  });

  it('sends a person to the start page before consent', async () => {
    for (const profile of [null, NO_CONSENT]) {
      const store = fakeBrandStore({ profile: () => Promise.resolve(profile) });
      expect(await redirectOf(coachPageData(fakeBrandDeps({}, store), fakeBrandAi()))).toBe('/brand/start');
    }
  });

  it('needs a session, is the 404 while off, and says when it couldn’t read', async () => {
    const signedOut = fakeBrandDeps({
      requireViewer: () => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Fcoach')),
    });
    expect(await redirectOf(coachPageData(signedOut, fakeBrandAi()))).toBe('/login?next=%2Fbrand%2Fcoach');
    expect(signedOut.store).not.toHaveBeenCalled();
    const off = fakeBrandDeps({ active: () => Promise.resolve(false) });
    expect(await redirectOf(coachPageData(off, fakeBrandAi()))).toBe('not-found');
    expect(off.requireViewer).not.toHaveBeenCalled();
    const broken = fakeBrandDeps({}, fakeBrandStore({ coachMessages: () => Promise.reject(new Error('down')) }));
    expect(await coachPageData(broken, fakeBrandAi())).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    expect(error).toHaveBeenCalledWith('brand: coach could not load', 'failed', 'down');
  });
});
