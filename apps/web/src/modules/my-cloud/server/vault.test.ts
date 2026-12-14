// The work of My Cloud's Server Actions (ADR-0069 §4, §5), with every request dependency injected: the brand book's
// switch, the session, My Cloud's settings and the store. Every success and every refusal.
import { NavigationThrow } from '@test/fakes/navigation';
import { describe, expect, it, vi } from 'vitest';
import type { SessionStore, StoredSession } from '../application/ports';
import { PBKDF2_ITERATIONS, serializeEnvelope } from '../domain/envelope';
import type { MyCloudConnection, SealKeys } from '../domain/settings';
import { createSealer } from '../infrastructure/seal';
import { type MyCloudDeps, forgetMyCloudSessionWork, openMyCloudSessionWork, saveMyCloudSessionWork } from './vault';

const ANA = '00000000-0000-4000-a000-0000000000a1';
const BO = '00000000-0000-4000-a000-0000000000b2';
const b64 = (bytes: number) => Buffer.alloc(bytes, 2).toString('base64');
const ENVELOPE = serializeEnvelope({ v: 1, iterations: PBKDF2_ITERATIONS, salt: b64(16), iv: b64(12), ct: b64(40) });
const KEYS: SealKeys = (() => {
  const current = { version: 1, key: new Uint8Array(32).fill(4) };
  return { current, byVersion: new Map([[1, current]]) };
})();

/** Deps for Ana with the brand book on and My Cloud live, a store in memory, and `overrides`. */
function setup(overrides: Partial<MyCloudDeps> = {}, options: { row?: StoredSession | null; unlocks?: number } = {}) {
  let row = options.row ?? null;
  let unlocks = options.unlocks ?? 10;
  const failing = { on: false };
  const check = () => {
    if (failing.on) throw new Error('my-cloud: save failed (57P01): terminated');
  };
  const store = {
    get: vi.fn(async () => (check(), row)),
    put: vi.fn(async (next: StoredSession) => {
      check();
      row = next;
    }),
    remove: vi.fn(async () => {
      check();
      row = null;
    }),
    takeUnlock: vi.fn(async () => (check(), unlocks-- > 0)),
  } satisfies SessionStore;
  const live: MyCloudConnection = { mode: 'live', apiId: 1, apiHash: '0'.repeat(32) };
  const deps: MyCloudDeps = {
    active: vi.fn(async () => true),
    viewer: vi.fn(async () => ({ id: ANA })),
    connection: () => live,
    sealKeys: () => KEYS,
    store: async () => store,
    logError: vi.fn(),
    ...overrides,
  };
  return { deps, store, failing, row: () => row };
}

/** What a call ends in when it calls `notFound()`. */
async function thrown(work: Promise<unknown>): Promise<unknown> {
  return work.then(
    () => null,
    (error: unknown) => error,
  );
}

const sealer = createSealer(KEYS);

describe.each([
  ['save', (deps: MyCloudDeps) => saveMyCloudSessionWork(ENVELOPE, deps)],
  ['open', (deps: MyCloudDeps) => openMyCloudSessionWork(deps)],
])('%s: the checks before anything is read or written', (_name, act) => {
  it('answers the site’s 404 while the brand book is off, touching nothing', async () => {
    const { deps, store } = setup({ active: async () => false });
    expect(await thrown(act(deps))).toBeInstanceOf(NavigationThrow);
    expect(deps.viewer).not.toHaveBeenCalled();
    expect(store.get).not.toHaveBeenCalled();
    expect(store.put).not.toHaveBeenCalled();
  });

  it('answers unauthenticated when signed out, or owing a code', async () => {
    const { deps, store } = setup({ viewer: async () => null });
    await expect(act(deps)).resolves.toEqual({ ok: false, error: 'unauthenticated' });
    expect(store.get).not.toHaveBeenCalled();
    expect(store.put).not.toHaveBeenCalled();
  });

  it('answers unavailable while My Cloud isn’t set up, or has no seal key', async () => {
    const noApp = setup({ connection: () => ({ mode: 'unavailable' }) });
    await expect(act(noApp.deps)).resolves.toEqual({ ok: false, error: 'unavailable' });
    const noKey = setup({ connection: () => ({ mode: 'fake' }), sealKeys: () => null });
    await expect(act(noKey.deps)).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(noApp.store.get).not.toHaveBeenCalled();
    expect(noKey.store.put).not.toHaveBeenCalled();
  });
});

describe('saveMyCloudSessionWork', () => {
  it('seals the envelope for the signed-in person and stores it', async () => {
    const { deps, row } = setup();
    await expect(saveMyCloudSessionWork(ENVELOPE, deps)).resolves.toEqual({ ok: true });
    expect(sealer.open(row()?.sealed ?? '', 1, ANA)).toBe(ENVELOPE);
  });

  it.each([
    ['a number', 7],
    ['a malformed envelope', '{"v":1}'],
    ['an oversized string', 'x'.repeat(20_000)],
  ])('refuses %s as invalid', async (_name, input) => {
    const { deps, store } = setup();
    await expect(saveMyCloudSessionWork(input, deps)).resolves.toEqual({ ok: false, error: 'invalid' });
    expect(store.put).not.toHaveBeenCalled();
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it('answers failed when Supabase fails, logging the error but never the envelope', async () => {
    const { deps, failing } = setup();
    failing.on = true;
    await expect(saveMyCloudSessionWork(ENVELOPE, deps)).resolves.toEqual({ ok: false, error: 'failed' });
    expect(deps.logError).toHaveBeenCalledWith('my-cloud: save failed', 'my-cloud: save failed (57P01): terminated');
    expect(JSON.stringify(vi.mocked(deps.logError).mock.calls)).not.toContain(b64(40));
  });
});

describe('openMyCloudSessionWork', () => {
  it('hands the owner their envelope', async () => {
    const { deps } = setup({}, { row: sealer.seal(ENVELOPE, ANA) });
    await expect(openMyCloudSessionWork(deps)).resolves.toEqual({ ok: true, envelope: ENVELOPE });
  });

  it('answers none with nothing stored, counting no unlock', async () => {
    const { deps, store } = setup();
    await expect(openMyCloudSessionWork(deps)).resolves.toEqual({ ok: false, error: 'none' });
    expect(store.takeUnlock).not.toHaveBeenCalled();
  });

  it('answers rate-limited past 10 unlocks an hour', async () => {
    const { deps } = setup({}, { row: sealer.seal(ENVELOPE, ANA), unlocks: 0 });
    await expect(openMyCloudSessionWork(deps)).resolves.toEqual({ ok: false, error: 'rate-limited' });
  });

  it('answers unreadable for another account’s sealed value', async () => {
    const { deps } = setup({}, { row: sealer.seal(ENVELOPE, BO) });
    await expect(openMyCloudSessionWork(deps)).resolves.toEqual({ ok: false, error: 'unreadable' });
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it('answers failed when Supabase fails, and logs it', async () => {
    const { deps, failing } = setup({}, { row: sealer.seal(ENVELOPE, ANA) });
    failing.on = true;
    await expect(openMyCloudSessionWork(deps)).resolves.toEqual({ ok: false, error: 'failed' });
    expect(deps.logError).toHaveBeenCalledWith('my-cloud: open failed', expect.any(String));
  });
});

describe('forgetMyCloudSessionWork', () => {
  it('deletes the row', async () => {
    const { deps, row } = setup({}, { row: sealer.seal(ENVELOPE, ANA) });
    await expect(forgetMyCloudSessionWork(deps)).resolves.toEqual({ ok: true });
    expect(row()).toBeNull();
  });

  it('works while the brand book is off and My Cloud isn’t set up: a person can always remove their data', async () => {
    const { deps, row } = setup(
      { active: async () => false, connection: () => ({ mode: 'unavailable' }), sealKeys: () => null },
      { row: { sealed: 'S', keyVersion: 1 } },
    );
    await expect(forgetMyCloudSessionWork(deps)).resolves.toEqual({ ok: true });
    expect(row()).toBeNull();
  });

  it('answers unauthenticated when signed out, deleting nothing', async () => {
    const { deps, store } = setup({ viewer: async () => null });
    await expect(forgetMyCloudSessionWork(deps)).resolves.toEqual({ ok: false, error: 'unauthenticated' });
    expect(store.remove).not.toHaveBeenCalled();
  });

  it('answers failed when Supabase fails, and logs it', async () => {
    const { deps, failing } = setup();
    failing.on = true;
    await expect(forgetMyCloudSessionWork(deps)).resolves.toEqual({ ok: false, error: 'failed' });
    expect(deps.logError).toHaveBeenCalledWith('my-cloud: forget failed', expect.any(String));
  });
});
