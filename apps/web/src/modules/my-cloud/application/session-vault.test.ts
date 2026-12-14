// The server's side of the two locks (ADR-0069 §4), over the real AES-GCM sealer and an in-memory store: every
// success and every refusal, in the order the ADR gives.
import { describe, expect, it, vi } from 'vitest';
import { ENVELOPE_MAX_LENGTH, PBKDF2_ITERATIONS, serializeEnvelope } from '../domain/envelope';
import type { SealKeys } from '../domain/settings';
import { createSealer } from '../infrastructure/seal';
import type { SessionStore, StoredSession } from './ports';
import { forgetSession, openSession, saveSession } from './session-vault';

const ANA = '00000000-0000-4000-a000-0000000000a1';
const BO = '00000000-0000-4000-a000-0000000000b2';
const b64 = (bytes: number) => Buffer.alloc(bytes, 1).toString('base64');
const ENVELOPE = serializeEnvelope({ v: 1, iterations: PBKDF2_ITERATIONS, salt: b64(16), iv: b64(12), ct: b64(48) });

const KEYS: SealKeys = (() => {
  const current = { version: 1, key: new Uint8Array(32).fill(3) };
  return { current, byVersion: new Map([[1, current]]) };
})();

/** One person's row in memory, the unlock limit as a count, and a switch that makes every call fail. */
function memoryStore(options: { row?: StoredSession | null; unlocks?: number } = {}) {
  let row = options.row ?? null;
  let unlocks = options.unlocks ?? 10;
  const state = { failing: false };
  const fail = () => {
    if (state.failing) throw new Error('my-cloud: read failed (08006): connection lost');
  };
  const store = {
    get: vi.fn(async () => (fail(), row)),
    put: vi.fn(async (next: StoredSession) => {
      fail();
      row = next;
    }),
    remove: vi.fn(async () => {
      fail();
      row = null;
    }),
    takeUnlock: vi.fn(async () => {
      fail();
      return unlocks-- > 0;
    }),
  } satisfies SessionStore;
  return { store, state, row: () => row };
}

const sealer = createSealer(KEYS);

describe('saveSession', () => {
  it('seals a valid envelope for its owner and stores it, never in the clear', async () => {
    const memory = memoryStore();
    await expect(saveSession({ sealer, store: memory.store }, ANA, ENVELOPE)).resolves.toEqual({ ok: true });
    const stored = memory.row();
    expect(stored?.keyVersion).toBe(1);
    expect(stored?.sealed).not.toContain(b64(48));
    expect(sealer.open(stored?.sealed ?? '', 1, ANA)).toBe(ENVELOPE);
  });

  it('stores the canonical form of the envelope it read', async () => {
    const memory = memoryStore();
    const reordered = JSON.stringify({ ct: b64(48), iv: b64(12), salt: b64(16), iterations: PBKDF2_ITERATIONS, v: 1 });
    await saveSession({ sealer, store: memory.store }, ANA, reordered);
    expect(sealer.open(memory.row()?.sealed ?? '', 1, ANA)).toBe(ENVELOPE);
  });

  it.each([
    ['a number', 42],
    ['nothing', undefined],
    ['an object', { v: 1 }],
    ['an oversized string', 'x'.repeat(ENVELOPE_MAX_LENGTH + 1)],
    ['text that isn’t JSON', 'session-in-the-clear'],
    ['an envelope of another version', ENVELOPE.replace('"v":1', '"v":2')],
    ['an envelope with fewer rounds', ENVELOPE.replace(String(PBKDF2_ITERATIONS), '1000')],
    ['an envelope with an extra field', JSON.stringify({ session: 'x', ...(JSON.parse(ENVELOPE) as object) })],
  ])('refuses %s as invalid, storing nothing', async (_name, input) => {
    const memory = memoryStore();
    await expect(saveSession({ sealer, store: memory.store }, ANA, input)).resolves.toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(memory.store.put).not.toHaveBeenCalled();
  });

  it('answers failed when the database can’t store it, with a detail for the log only', async () => {
    const memory = memoryStore();
    memory.state.failing = true;
    const outcome = await saveSession({ sealer, store: memory.store }, ANA, ENVELOPE);
    expect(outcome).toMatchObject({ ok: false, error: 'failed' });
    expect(JSON.stringify(outcome)).not.toContain(b64(48));
  });
});

describe('openSession', () => {
  const sealedFor = (userId: string) => {
    const { sealed, keyVersion } = sealer.seal(ENVELOPE, userId);
    return { sealed, keyVersion };
  };

  it('opens the owner’s envelope, counting one unlock', async () => {
    const memory = memoryStore({ row: sealedFor(ANA) });
    await expect(openSession({ sealer, store: memory.store }, ANA)).resolves.toEqual({ ok: true, envelope: ENVELOPE });
    expect(memory.store.takeUnlock).toHaveBeenCalledOnce();
  });

  it('answers none with no row, and counts no unlock', async () => {
    const memory = memoryStore();
    await expect(openSession({ sealer, store: memory.store }, ANA)).resolves.toEqual({ ok: false, error: 'none' });
    expect(memory.store.takeUnlock).not.toHaveBeenCalled();
  });

  it('answers rate-limited past the limit, before anything is opened', async () => {
    const memory = memoryStore({ row: sealedFor(ANA), unlocks: 0 });
    const open = vi.spyOn(sealer, 'open');
    await expect(openSession({ sealer, store: memory.store }, ANA)).resolves.toEqual({
      ok: false,
      error: 'rate-limited',
    });
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('answers unreadable for another account’s sealed value: the account is bound in', async () => {
    const memory = memoryStore({ row: sealedFor(BO) });
    await expect(openSession({ sealer, store: memory.store }, ANA)).resolves.toEqual({
      ok: false,
      error: 'unreadable',
    });
  });

  it('answers unreadable for a key version that is gone, or a damaged value', async () => {
    const { sealed } = sealedFor(ANA);
    const gone = memoryStore({ row: { sealed, keyVersion: 9 } });
    await expect(openSession({ sealer, store: gone.store }, ANA)).resolves.toMatchObject({ error: 'unreadable' });
    // Another first character, whatever the random value starts with: `A…` alone left one value in 64 unchanged.
    const changed = `${sealed.startsWith('A') ? 'B' : 'A'}${sealed.slice(1)}`;
    expect(changed).not.toBe(sealed);
    const damaged = memoryStore({ row: { sealed: changed, keyVersion: 1 } });
    await expect(openSession({ sealer, store: damaged.store }, ANA)).resolves.toMatchObject({ error: 'unreadable' });
  });

  it('answers unreadable when what opens isn’t an envelope', async () => {
    const memory = memoryStore({ row: sealer.seal('not an envelope', ANA) });
    await expect(openSession({ sealer, store: memory.store }, ANA)).resolves.toMatchObject({ error: 'unreadable' });
  });

  it('answers failed when the database can’t be asked', async () => {
    const memory = memoryStore({ row: sealedFor(ANA) });
    memory.state.failing = true;
    await expect(openSession({ sealer, store: memory.store }, ANA)).resolves.toMatchObject({
      ok: false,
      error: 'failed',
      detail: 'my-cloud: read failed (08006): connection lost',
    });
  });
});

describe('forgetSession', () => {
  it('deletes the row, and no row is not an error', async () => {
    const memory = memoryStore({ row: { sealed: 'S', keyVersion: 1 } });
    await expect(forgetSession(memory.store)).resolves.toEqual({ ok: true });
    expect(memory.row()).toBeNull();
    await expect(forgetSession(memory.store)).resolves.toEqual({ ok: true });
  });

  it('answers failed when the database can’t delete it', async () => {
    const memory = memoryStore({ row: { sealed: 'S', keyVersion: 1 } });
    memory.state.failing = true;
    await expect(forgetSession(memory.store)).resolves.toMatchObject({ ok: false, error: 'failed' });
  });

  it('accepts a non-Error throw as an unknown failure', async () => {
    const store: SessionStore = {
      get: async () => null,
      put: async () => undefined,
      // Not an Error: something an adapter should never throw, logged without a message.
      remove: () => Promise.reject(Object.create(null) as Error),
      takeUnlock: async () => true,
    };
    await expect(forgetSession(store)).resolves.toEqual({ ok: false, error: 'failed', detail: 'unknown error' });
  });
});
