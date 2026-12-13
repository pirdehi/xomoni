import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { describe, expect, it, vi } from 'vitest';
import { fakeBrandDeps } from '@test/fakes/brand';
import { brandMenuSwitches, requireComingPage } from './menu';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

describe('My brand’s menu on the server (#630)', () => {
  it('leads My Discovery to the five tests only while BRAND_TESTS_V2 is exactly on', () => {
    expect(brandMenuSwitches({ BRAND_TESTS_V2: 'on' })).toEqual({ testsV2: true });
    // The sample's pages are not the five tests' own: My Discovery stays on the four.
    for (const value of ['sample', 'off', 'ON', '', undefined])
      expect(brandMenuSwitches({ BRAND_TESTS_V2: value }), String(value)).toEqual({ testsV2: false });
    expect(brandMenuSwitches({ VERCEL_ENV: 'preview' })).toEqual({ testsV2: false });
  });
});

describe('the page of a coming place (#630)', () => {
  it('lets a signed-in person in while the brand book is on, reading nothing of theirs', async () => {
    const deps = fakeBrandDeps();
    await expect(requireComingPage('calendar', deps)).resolves.toBeUndefined();
    expect(deps.requireViewer).toHaveBeenCalledWith('/brand/calendar');
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('is the site’s 404 while the brand book is off, before the session is read', async () => {
    const deps = fakeBrandDeps({ active: () => Promise.resolve(false) });
    expect(await redirectOf(requireComingPage('content', deps))).toBe('not-found');
    expect(deps.requireViewer).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in and back to the page they asked for', async () => {
    const deps = fakeBrandDeps({
      requireViewer: () => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Fcontent')),
    });
    expect(await redirectOf(requireComingPage('content', deps))).toBe('/login?next=%2Fbrand%2Fcontent');
    expect(deps.store).not.toHaveBeenCalled();
  });
});

describe('the page of a channel coming in My Channels (#676)', () => {
  it('lets a signed-in person in while the brand book is on, reading nothing of theirs', async () => {
    const deps = fakeBrandDeps();
    await expect(requireComingPage('linkedin', deps)).resolves.toBeUndefined();
    expect(deps.requireViewer).toHaveBeenCalledWith('/brand/channels/linkedin');
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('is the site’s 404 while the brand book is off, before the session is read', async () => {
    const deps = fakeBrandDeps({ active: () => Promise.resolve(false) });
    expect(await redirectOf(requireComingPage('instagram', deps))).toBe('not-found');
    expect(deps.requireViewer).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in and back to the channel they asked for', async () => {
    const deps = fakeBrandDeps({
      requireViewer: () => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Fchannels%2Finstagram')),
    });
    expect(await redirectOf(requireComingPage('instagram', deps))).toBe('/login?next=%2Fbrand%2Fchannels%2Finstagram');
    expect(deps.store).not.toHaveBeenCalled();
  });
});
