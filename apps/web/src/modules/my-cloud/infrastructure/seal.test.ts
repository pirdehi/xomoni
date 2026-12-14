// The server's lock (ADR-0069 §4, layer 2): AES-256-GCM bound to the account, with key versions for rotation.
import { describe, expect, it } from 'vitest';
import type { SealKey, SealKeys } from '../domain/settings';
import { createSealer } from './seal';

const ANA = '00000000-0000-4000-a000-0000000000a1';
const BO = '00000000-0000-4000-a000-0000000000b2';
const ENVELOPE = '{"v":1,"iterations":600000,"salt":"AAAAAAAAAAAAAAAAAAAAAA==","iv":"AAAAAAAAAAAAAAAA","ct":"secret"}';

const key = (version: number, fill: number): SealKey => ({ version, key: new Uint8Array(32).fill(fill) });
const keysOf = (...list: SealKey[]): SealKeys => ({
  current: list[0]!,
  byVersion: new Map(list.map((k) => [k.version, k])),
});

describe('the server’s lock (ADR-0069 §4)', () => {
  const sealer = createSealer(keysOf(key(1, 7)));

  it('seals with the current key and opens for the same account', () => {
    const { sealed, keyVersion } = sealer.seal(ENVELOPE, ANA);
    expect(keyVersion).toBe(1);
    expect(sealer.open(sealed, keyVersion, ANA)).toBe(ENVELOPE);
  });

  it('never stores the envelope in the clear, and uses a fresh IV each time', () => {
    const first = sealer.seal(ENVELOPE, ANA).sealed;
    const second = sealer.seal(ENVELOPE, ANA).sealed;
    expect(first).not.toBe(second);
    expect(Buffer.from(first, 'base64').toString('utf8')).not.toContain('secret');
    // iv (12) | ciphertext (envelope's bytes) | tag (16)
    expect(Buffer.from(first, 'base64').length).toBe(12 + Buffer.byteLength(ENVELOPE) + 16);
  });

  it('refuses another account’s value: the account is bound in', () => {
    const { sealed, keyVersion } = sealer.seal(ENVELOPE, ANA);
    expect(sealer.open(sealed, keyVersion, BO)).toBeNull();
  });

  it('refuses a value with any byte changed', () => {
    const { sealed, keyVersion } = sealer.seal(ENVELOPE, ANA);
    const bytes = Buffer.from(sealed, 'base64');
    for (const index of [0, 12, bytes.length - 1]) {
      const tampered = Buffer.from(bytes);
      tampered[index] = (tampered[index] ?? 0) ^ 1;
      expect(sealer.open(tampered.toString('base64'), keyVersion, ANA), `byte ${String(index)}`).toBeNull();
    }
  });

  it('refuses a truncated, empty or non-base64 value without throwing', () => {
    const { sealed } = sealer.seal(ENVELOPE, ANA);
    expect(sealer.open(Buffer.from(sealed, 'base64').subarray(0, 28).toString('base64'), 1, ANA)).toBeNull();
    expect(sealer.open(sealed.slice(0, -4), 1, ANA)).toBeNull();
    expect(sealer.open('', 1, ANA)).toBeNull();
    expect(sealer.open('not base64!', 1, ANA)).toBeNull();
    expect(sealer.open('abc', 1, ANA)).toBeNull();
  });

  it('refuses a key version it doesn’t hold', () => {
    const { sealed } = sealer.seal(ENVELOPE, ANA);
    expect(sealer.open(sealed, 2, ANA)).toBeNull();
  });

  it('refuses a value sealed with another key under the same version', () => {
    const { sealed } = createSealer(keysOf(key(1, 9))).seal(ENVELOPE, ANA);
    expect(sealer.open(sealed, 1, ANA)).toBeNull();
  });

  it('after a rotation, seals with the new key and still opens rows of the old one while it is listed', () => {
    const before = sealer.seal(ENVELOPE, ANA);
    const rotated = createSealer(keysOf(key(2, 8), key(1, 7)));
    const after = rotated.seal(ENVELOPE, ANA);
    expect(after.keyVersion).toBe(2);
    expect(rotated.open(before.sealed, 1, ANA)).toBe(ENVELOPE);
    expect(rotated.open(after.sealed, 2, ANA)).toBe(ENVELOPE);
    // Once the old key is dropped, its rows no longer open.
    expect(createSealer(keysOf(key(2, 8))).open(before.sealed, 1, ANA)).toBeNull();
  });
});
