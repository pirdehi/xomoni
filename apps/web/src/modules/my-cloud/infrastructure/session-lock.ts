// The person's lock on their Telegram session (ADR-0069 §4, layer 1), with the browser's WebCrypto. The passphrase
// and the key derived from it stay in this file's local variables: nothing is stored, logged or sent. The format and
// its checks are the domain's (`domain/envelope.ts`); this file only does the cryptography.
import type { SessionLock } from '../application/ports';
import {
  ENVELOPE_VERSION,
  IV_BYTES,
  PBKDF2_ITERATIONS,
  SALT_BYTES,
  boundData,
  parseEnvelope,
  serializeEnvelope,
} from '../domain/envelope';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** An AES-256-GCM key from the passphrase: PBKDF2-SHA-256, non-extractable, usable for this one envelope only. */
async function deriveKey(
  subtle: SubtleCrypto,
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: 'encrypt' | 'decrypt',
): Promise<CryptoKey> {
  const material = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  );
}

/**
 * The person's lock, with WebCrypto (`globalThis.crypto.subtle`): PBKDF2-SHA-256 at `PBKDF2_ITERATIONS` rounds with a
 * fresh random salt, then AES-256-GCM with a fresh random IV and `boundData(userId)` as additional data. Locking the
 * same session twice gives two different envelopes. Unlocking reads the rounds from the envelope, so envelopes made
 * with more rounds later still open; it resolves null for anything that doesn't open (wrong passphrase, another
 * account, a damaged or malformed envelope), never throws. Each call costs one key derivation, about half a second.
 */
export function webCryptoSessionLock(): SessionLock {
  return {
    async lock(session, passphrase, userId) {
      const { subtle } = globalThis.crypto;
      const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
      const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const key = await deriveKey(subtle, passphrase, salt, PBKDF2_ITERATIONS, 'encrypt');
      const ct = await subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: encoder.encode(boundData(userId)) },
        key,
        encoder.encode(session),
      );
      return serializeEnvelope({
        v: ENVELOPE_VERSION,
        iterations: PBKDF2_ITERATIONS,
        salt: toBase64(salt),
        iv: toBase64(iv),
        ct: toBase64(new Uint8Array(ct)),
      });
    },

    async unlock(text, passphrase, userId) {
      const envelope = parseEnvelope(text);
      if (!envelope) return null;
      try {
        const { subtle } = globalThis.crypto;
        const key = await deriveKey(subtle, passphrase, fromBase64(envelope.salt), envelope.iterations, 'decrypt');
        const plain = await subtle.decrypt(
          { name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: encoder.encode(boundData(userId)) },
          key,
          fromBase64(envelope.ct),
        );
        return decoder.decode(plain);
      } catch {
        return null;
      }
    },
  };
}
