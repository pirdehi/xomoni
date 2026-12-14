import { beforeAll, describe, expect, it, vi } from 'vitest';
import { IV_BYTES, PBKDF2_ITERATIONS, SALT_BYTES, parseEnvelope, type SessionEnvelope } from '../domain/envelope';
import { webCryptoSessionLock } from './session-lock';

// Each lock or unlock derives a key at 600,000 PBKDF2 rounds (about half a second), so the tests share one envelope
// and derive as few keys as they can.
const SESSION = 'mtcute-session-string-ÄÖ-😀';
const PASSPHRASE = 'correct horse battery';
const USER = '00000000-0000-4000-8000-000000000001';

const lock = webCryptoSessionLock();
let sealed: string;
let envelope: SessionEnvelope;

/** The envelope with one base64 field's first byte flipped, re-encoded canonically. */
function flipped(field: 'salt' | 'iv' | 'ct'): string {
  const bytes = Uint8Array.from(atob(envelope[field]), (char) => char.charCodeAt(0));
  bytes[0] = (bytes[0] ?? 0) ^ 1;
  return JSON.stringify({ ...envelope, [field]: btoa(String.fromCharCode(...bytes)) });
}

beforeAll(async () => {
  sealed = await lock.lock(SESSION, PASSPHRASE, USER);
  const parsed = parseEnvelope(sealed);
  if (!parsed) throw new Error('lock() wrote an envelope parseEnvelope refuses');
  envelope = parsed;
});

describe('webCryptoSessionLock', () => {
  it('writes an envelope of the domain format with today’s rounds', () => {
    expect(envelope.v).toBe(1);
    expect(envelope.iterations).toBe(PBKDF2_ITERATIONS);
    expect(atob(envelope.salt)).toHaveLength(SALT_BYTES);
    expect(atob(envelope.iv)).toHaveLength(IV_BYTES);
    // The ciphertext is the session's UTF-8 bytes and the 16-byte tag.
    expect(atob(envelope.ct)).toHaveLength(new TextEncoder().encode(SESSION).length + 16);
  });

  it('holds neither the session nor the passphrase in clear', () => {
    expect(sealed).not.toContain('mtcute');
    expect(sealed).not.toContain(PASSPHRASE);
    expect(sealed).not.toContain(btoa('mtcute'));
  });

  it('opens with the same passphrase and account', async () => {
    await expect(lock.unlock(sealed, PASSPHRASE, USER)).resolves.toBe(SESSION);
  });

  it('refuses a wrong passphrase', async () => {
    await expect(lock.unlock(sealed, `${PASSPHRASE}!`, USER)).resolves.toBeNull();
  });

  it('refuses the envelope under another account', async () => {
    await expect(lock.unlock(sealed, PASSPHRASE, '00000000-0000-4000-8000-000000000002')).resolves.toBeNull();
  });

  it('refuses a tampered ciphertext, IV or salt', async () => {
    for (const field of ['ct', 'iv', 'salt'] as const) {
      await expect(lock.unlock(flipped(field), PASSPHRASE, USER), field).resolves.toBeNull();
    }
  });

  it('derives with the rounds the envelope names', async () => {
    // One round more gives another key, so the envelope no longer opens: the count is read, not assumed.
    const more = JSON.stringify({ ...envelope, iterations: PBKDF2_ITERATIONS + 1 });
    const derive = vi.spyOn(globalThis.crypto.subtle, 'deriveKey');
    await expect(lock.unlock(more, PASSPHRASE, USER)).resolves.toBeNull();
    expect(derive).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS + 1 }),
      expect.anything(),
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );
    derive.mockRestore();
  });

  it('refuses a malformed envelope without deriving a key', async () => {
    const derive = vi.spyOn(globalThis.crypto.subtle, 'deriveKey');
    for (const bad of ['', 'not json', JSON.stringify({ ...envelope, iterations: 1000 }), `${sealed} `.repeat(400)]) {
      await expect(lock.unlock(bad, PASSPHRASE, USER)).resolves.toBeNull();
    }
    expect(derive).not.toHaveBeenCalled();
    derive.mockRestore();
  });

  it('gives a new salt and IV each time the same session is locked', async () => {
    const again = parseEnvelope(await lock.lock(SESSION, PASSPHRASE, USER));
    expect(again?.salt).not.toBe(envelope.salt);
    expect(again?.iv).not.toBe(envelope.iv);
    expect(again?.ct).not.toBe(envelope.ct);
  });
});
