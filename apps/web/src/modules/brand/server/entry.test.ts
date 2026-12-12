import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { V2_LISTING, fakeTestsV2Deps, fakeTestsV2Store, myV2Test, v2Take } from '@test/fakes/brand-v2';
import { TEST_KEYS } from '../domain/instrument-v2';
import type { TakeV2 } from '../domain/session-v2';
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

  it('turns the menus brand first without reading anything on places other than Overview', async () => {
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
        testSet: 'four',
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

describe('the dashboard’s card on the five tests (#635)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());
  const fiveStore = (take: TakeV2 | null) =>
    fakeTestsV2Store({
      tests: vi.fn(() => Promise.resolve(TEST_KEYS.map((key) => ({ ...V2_LISTING, key })))),
      myTest: vi.fn(() => Promise.resolve(myV2Test(take))),
    });

  it('leads a person on their tests to the five while they are on', async () => {
    const card = await brandOnDashboard(true, fakeBrandDeps(), fakeTestsV2Deps(fiveStore(null)));
    expect(card).toMatchObject({ card: { next: { label: 'Continue your tests', href: '/brand/tests/v2' } } });
  });

  it('moves on to the interview once each of the five has a finished level', async () => {
    const card = await brandOnDashboard(
      true,
      fakeBrandDeps(),
      fakeTestsV2Deps(fiveStore(v2Take({ status: 'completed' }))),
    );
    expect(card).toMatchObject({ card: { next: { label: 'Start your interview', href: '/brand/interview' } } });
  });

  it('reads nothing of the five past the tests, or while they are off', async () => {
    const past = fiveStore(null);
    const tested = fakeBrandDeps(
      {},
      fakeBrandStore({ profile: () => Promise.resolve({ ...PROFILE, stage: 'tested' }) }),
    );
    await brandOnDashboard(true, tested, fakeTestsV2Deps(past));
    expect(past.tests).not.toHaveBeenCalled();
    const off = fiveStore(null);
    const card = await brandOnDashboard(true, fakeBrandDeps(), fakeTestsV2Deps(off, { on: () => false }));
    expect(off.tests).not.toHaveBeenCalled();
    expect(card).toMatchObject({ card: { next: { href: '/brand/tests' } } });
  });

  it('keeps the tests as the step when the five can’t be read, and says why in the logs', async () => {
    const down = fakeTestsV2Store({ tests: () => Promise.reject(new Error('v2 down')) });
    const card = await brandOnDashboard(true, fakeBrandDeps(), fakeTestsV2Deps(down));
    expect(card).toMatchObject({ card: { next: { href: '/brand/tests/v2' } } });
    expect(error).toHaveBeenCalledWith('brand: the dashboard’s card could not read the five tests', 'v2 down');
  });
});
