import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { brandOnDashboard } from './entry';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

describe('the brand book on the dashboard (#544)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('is nothing at all while the brand book is off, and reads nothing', async () => {
    const deps = fakeBrandDeps({ active: () => Promise.resolve(false) });
    expect(await brandOnDashboard(true, deps)).toEqual({ active: false });
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('puts My Brand Book in the menus without reading anything on places other than Overview', async () => {
    const deps = fakeBrandDeps();
    expect(await brandOnDashboard(false, deps)).toEqual({ active: true, card: null });
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('offers a person who never started the brand book', async () => {
    const deps = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.resolve(null) }));
    expect(await brandOnDashboard(true, deps)).toEqual({
      active: true,
      card: {
        started: false,
        next: expect.objectContaining({ label: 'Start your brand book', href: '/brand/start' }) as unknown,
      },
    });
  });

  it('gives a person on their way their next step', async () => {
    const card = await brandOnDashboard(true, fakeBrandDeps());
    expect(card).toMatchObject({ active: true, card: { started: true, next: { label: 'Continue your tests' } } });
  });

  it('shows no card once the brand book is ready', async () => {
    const deps = fakeBrandDeps(
      {},
      fakeBrandStore({ profile: () => Promise.resolve({ ...PROFILE, stage: 'book_ready' }) }),
    );
    expect(await brandOnDashboard(true, deps)).toEqual({ active: true, card: null });
  });

  it('leaves the card out when the profile can’t be read, and says why in the logs', async () => {
    const deps = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.reject(new Error('down')) }));
    expect(await brandOnDashboard(true, deps)).toEqual({ active: true, card: null });
    expect(error).toHaveBeenCalledWith('brand: the dashboard’s card could not load', 'failed', 'down');
  });
});
