import { describe, expect, it } from 'vitest';
import { PROFILE, fakeBrandStore } from '@test/fakes/brand';
import { BrandError } from '../domain/problems';
import { landAfterSignIn } from './use-cases';

const NOW = Date.parse('2026-12-02T10:00:00Z');
const JUST_NOW = { createdAt: '2026-12-02T09:00:00Z', confirmedAt: '2026-12-02T09:59:58Z' };
const LONG_AGO = { createdAt: '2026-01-02T09:00:00Z', confirmedAt: '2026-01-02T09:05:00Z' };

describe('landAfterSignIn (#544, #565)', () => {
  it('records a new account as signed up, once, and sends it home to the brand roadmap', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null) });
    expect(await landAfterSignIn(store, JUST_NOW, '/dashboard', NOW)).toEqual({ to: '/journey' });
    expect(store.recordSignedUp).toHaveBeenCalledTimes(1);
  });

  it('keeps the page a new account asked for, still recording the sign-up', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null) });
    expect(await landAfterSignIn(store, JUST_NOW, '/welcome', NOW)).toEqual({ to: '/welcome' });
    expect(store.recordSignedUp).toHaveBeenCalledTimes(1);
  });

  it('sends a returning account home too, the 30-minute rule gone from the landing, recording nothing', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null) });
    expect(await landAfterSignIn(store, LONG_AGO, '/dashboard', NOW)).toEqual({ to: '/journey' });
    expect(store.recordSignedUp).not.toHaveBeenCalled();
  });

  it('keeps the page a returning account asked for', async () => {
    const store = fakeBrandStore();
    expect(await landAfterSignIn(store, LONG_AGO, '/dashboard/reach', NOW)).toEqual({ to: '/dashboard/reach' });
  });

  it('never records twice: an account with a brand profile isn’t new, and lands home', async () => {
    const store = fakeBrandStore();
    expect(await landAfterSignIn(store, JUST_NOW, '/dashboard', NOW)).toEqual({ to: '/journey' });
    expect(store.profile).toHaveBeenCalled();
    expect(store.recordSignedUp).not.toHaveBeenCalled();
    expect((await store.profile())?.stage).toBe(PROFILE.stage);
  });

  it('lands home all the same when the profile can’t be read, saying why and recording nothing', async () => {
    const store = fakeBrandStore({ profile: () => Promise.reject(new BrandError('failed', 'brand_profiles: down')) });
    const landing = await landAfterSignIn(store, JUST_NOW, '/dashboard', NOW);
    expect(landing.to).toBe('/journey');
    expect(landing.failure).toMatchObject({ ok: false, problem: 'failed', detail: 'brand_profiles: down' });
    expect(store.recordSignedUp).not.toHaveBeenCalled();
  });

  it('still lands home when the sign-up can’t be recorded, saying why', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(null),
      recordSignedUp: () => Promise.reject(new BrandError('failed', 'brand_record_event: down')),
    });
    const landing = await landAfterSignIn(store, JUST_NOW, '/dashboard', NOW);
    expect(landing.to).toBe('/journey');
    expect(landing.failure).toMatchObject({ problem: 'failed', detail: 'brand_record_event: down' });
  });
});
