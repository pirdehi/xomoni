// The person's lock on their Telegram session (ADR-0069 §4, layer 1): the format of what the browser makes from the
// session and the passphrase, and the rules a passphrase must meet. Pure: the encryption itself is WebCrypto's, in
// `infrastructure/session-lock.ts`; this file only names the numbers and checks the shape, so the server can refuse a
// malformed envelope without ever being able to open one.

/** The envelope format this code writes; a newer one is refused, never guessed at. */
export const ENVELOPE_VERSION = 1;

/** PBKDF2-SHA-256 rounds for the passphrase's key (OWASP 2023 for SHA-256). Kept in the envelope, so it can grow. */
export const PBKDF2_ITERATIONS = 600_000;

/**
 * The most PBKDF2 rounds an envelope may ask for. The count is read from the envelope, so without a ceiling a damaged
 * or hostile one could keep the page deriving a key for hours instead of failing.
 */
export const PBKDF2_ITERATIONS_MAX = 10_000_000;

/** Bytes of random salt for PBKDF2. */
export const SALT_BYTES = 16;

/** Bytes of random IV for AES-256-GCM. */
export const IV_BYTES = 12;

/** The shortest passphrase My Cloud accepts. */
export const PASSPHRASE_MIN = 8;

/** The longest passphrase My Cloud accepts, so a paste of a whole file is refused rather than hashed. */
export const PASSPHRASE_MAX = 256;

/**
 * The most characters an envelope may have. An mtcute session string is a few hundred characters; base64 and the
 * fields add about a half. Anything near this limit is not an envelope.
 */
export const ENVELOPE_MAX_LENGTH = 8_192;

/** What the browser keeps of a locked session: everything but the passphrase needed to open it, all base64. */
export interface SessionEnvelope {
  /** `ENVELOPE_VERSION`. */
  v: typeof ENVELOPE_VERSION;
  /** PBKDF2 rounds used for this envelope; never fewer than `PBKDF2_ITERATIONS`. */
  iterations: number;
  /** The PBKDF2 salt, `SALT_BYTES` bytes. */
  salt: string;
  /** The AES-GCM IV, `IV_BYTES` bytes. */
  iv: string;
  /** The AES-GCM ciphertext with its 16-byte tag. */
  ct: string;
}

/** Why a passphrase is refused, or null when it may be used. Length counts characters as the person sees them. */
export type PassphraseProblem = 'too-short' | 'too-long' | null;

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Checks a passphrase against `PASSPHRASE_MIN` and `PASSPHRASE_MAX`; spaces count, nothing is trimmed. Counts
 * graphemes, so an emoji made of several code points (a family, a flag, a skin tone) is one character, as it looks.
 */
export function passphraseProblem(passphrase: string): PassphraseProblem {
  const length = Array.from(GRAPHEMES.segment(passphrase)).length;
  if (length < PASSPHRASE_MIN) return 'too-short';
  if (length > PASSPHRASE_MAX) return 'too-long';
  return null;
}

/**
 * The additional data bound into both locks: the person's account id and the format version. An envelope copied to
 * another account's row, or replayed under another version, fails to open instead of opening wrongly.
 */
export function boundData(userId: string): string {
  return `xomoni-my-cloud:v${ENVELOPE_VERSION}:${userId}`;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * The number of bytes a canonical base64 string holds, or -1 when it isn't one. Canonical: padded, and the unused bits
 * of the last character are zero, so one byte string has exactly one envelope text.
 */
function base64Bytes(value: string): number {
  if (value.length === 0 || value.length % 4 !== 0 || !BASE64.test(value)) return -1;
  if (btoa(atob(value)) !== value) return -1;
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  return (value.length / 4) * 3 - padding;
}

/** Turns an envelope into the one string the server stores inside its own lock. */
export function serializeEnvelope(envelope: SessionEnvelope): string {
  return JSON.stringify({
    v: envelope.v,
    iterations: envelope.iterations,
    salt: envelope.salt,
    iv: envelope.iv,
    ct: envelope.ct,
  });
}

/**
 * Reads an envelope string, or null when it isn't exactly one: wrong version, fewer rounds than `PBKDF2_ITERATIONS`,
 * more than `PBKDF2_ITERATIONS_MAX`, a salt or IV of the wrong size, non-canonical base64, a ciphertext shorter than its tag, extra fields, or over `ENVELOPE_MAX_LENGTH`.
 * Never throws.
 */
export function parseEnvelope(text: string): SessionEnvelope | null {
  if (text.length > ENVELOPE_MAX_LENGTH) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort().join(',');
  if (keys !== 'ct,iterations,iv,salt,v') return null;
  const { v, iterations, salt, iv, ct } = record;
  if (v !== ENVELOPE_VERSION) return null;
  if (typeof iterations !== 'number' || !Number.isSafeInteger(iterations) || iterations < PBKDF2_ITERATIONS)
    return null;
  if (iterations > PBKDF2_ITERATIONS_MAX) return null;
  if (typeof salt !== 'string' || base64Bytes(salt) !== SALT_BYTES) return null;
  if (typeof iv !== 'string' || base64Bytes(iv) !== IV_BYTES) return null;
  if (typeof ct !== 'string' || base64Bytes(ct) <= 16) return null;
  return { v, iterations, salt, iv, ct };
}
