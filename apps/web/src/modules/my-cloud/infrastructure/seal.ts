import 'server-only';
// The server's lock on a person's Telegram session (ADR-0067 §4, layer 2): AES-256-GCM with node:crypto, keyed by
// `MY_CLOUD_SEAL_KEY` (`domain/settings.ts`'s `SealKeys`). What it seals is the browser's envelope, already locked with
// the person's passphrase; this lock only makes a leaked database row useless without the server's key too.
//
// A sealed value is base64 of `iv | ciphertext | tag`: a random 12-byte IV, the ciphertext (as long as the envelope's
// UTF-8 bytes), then GCM's 16-byte tag. The additional data is `boundData(userId)`, so a value copied into another
// account's row, or opened for another account, fails its tag instead of opening. The key version is stored beside the
// value (`my_cloud_sessions.key_version`), never inside it.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Sealer } from '../application/ports';
import { boundData } from '../domain/envelope';
import type { SealKeys } from '../domain/settings';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * The server's lock over `keys`: `seal` always uses `keys.current`; `open` uses whichever key the row names, so rows
 * sealed before a rotation still open while their key stays listed in `MY_CLOUD_SEAL_KEY`. `open` returns null for an
 * unknown key version, a tampered or truncated value, or another account's value; it never throws.
 */
export function createSealer(keys: SealKeys): Sealer {
  return {
    seal(envelope, userId) {
      const iv = randomBytes(IV_LENGTH);
      const cipher = createCipheriv(ALGORITHM, keys.current.key, iv, { authTagLength: TAG_LENGTH });
      cipher.setAAD(Buffer.from(boundData(userId), 'utf8'));
      const ciphertext = Buffer.concat([cipher.update(envelope, 'utf8'), cipher.final()]);
      const sealed = Buffer.concat([iv, ciphertext, cipher.getAuthTag()]).toString('base64');
      return { sealed, keyVersion: keys.current.version };
    },
    open(sealed, keyVersion, userId) {
      const key = keys.byVersion.get(keyVersion);
      if (!key || sealed.length % 4 !== 0 || !BASE64.test(sealed)) return null;
      const bytes = Buffer.from(sealed, 'base64');
      if (bytes.length <= IV_LENGTH + TAG_LENGTH) return null;
      try {
        const decipher = createDecipheriv(ALGORITHM, key.key, bytes.subarray(0, IV_LENGTH), {
          authTagLength: TAG_LENGTH,
        });
        decipher.setAAD(Buffer.from(boundData(userId), 'utf8'));
        decipher.setAuthTag(bytes.subarray(bytes.length - TAG_LENGTH));
        const plain = Buffer.concat([
          decipher.update(bytes.subarray(IV_LENGTH, bytes.length - TAG_LENGTH)),
          decipher.final(),
        ]);
        return plain.toString('utf8');
      } catch {
        return null;
      }
    },
  };
}
