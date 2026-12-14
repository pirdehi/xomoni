import { describe, expect, it } from 'vitest';
import {
  ENVELOPE_MAX_LENGTH,
  ENVELOPE_VERSION,
  IV_BYTES,
  PASSPHRASE_MAX,
  PASSPHRASE_MIN,
  PBKDF2_ITERATIONS,
  PBKDF2_ITERATIONS_MAX,
  SALT_BYTES,
  boundData,
  parseEnvelope,
  passphraseProblem,
  serializeEnvelope,
  type SessionEnvelope,
} from './envelope';

const b64 = (bytes: number, fill = 7) => btoa(String.fromCharCode(...new Uint8Array(bytes).fill(fill)));

const valid: SessionEnvelope = {
  v: ENVELOPE_VERSION,
  iterations: PBKDF2_ITERATIONS,
  salt: b64(SALT_BYTES),
  iv: b64(IV_BYTES),
  ct: b64(64),
};

/** The valid envelope as a JSON object with `changes` applied, serialized by hand so any shape can be written. */
const text = (changes: Record<string, unknown> = {}) => JSON.stringify({ ...valid, ...changes });

describe('passphraseProblem', () => {
  it('refuses a passphrase shorter than PASSPHRASE_MIN and accepts one of exactly that length', () => {
    expect(passphraseProblem('')).toBe('too-short');
    expect(passphraseProblem('a'.repeat(PASSPHRASE_MIN - 1))).toBe('too-short');
    expect(passphraseProblem('a'.repeat(PASSPHRASE_MIN))).toBeNull();
  });

  it('refuses a passphrase longer than PASSPHRASE_MAX and accepts one of exactly that length', () => {
    expect(passphraseProblem('a'.repeat(PASSPHRASE_MAX))).toBeNull();
    expect(passphraseProblem('a'.repeat(PASSPHRASE_MAX + 1))).toBe('too-long');
    expect(passphraseProblem('x'.repeat(1_000_000))).toBe('too-long');
  });

  it('counts spaces and trims nothing', () => {
    expect(passphraseProblem('        ')).toBeNull();
    expect(passphraseProblem('  ab  ')).toBe('too-short');
    expect(passphraseProblem(' abc def ')).toBeNull();
  });

  it('counts an astral character (two UTF-16 units) as one', () => {
    // Four emoji are eight UTF-16 units but four characters.
    expect(passphraseProblem('😀😀😀😀')).toBe('too-short');
    expect(passphraseProblem('😀'.repeat(PASSPHRASE_MIN))).toBeNull();
    expect(passphraseProblem('𝒜'.repeat(PASSPHRASE_MAX))).toBeNull();
    expect(passphraseProblem('𝒜'.repeat(PASSPHRASE_MAX + 1))).toBe('too-long');
  });

  it('counts an emoji made of several code points as the one character it looks like', () => {
    const family = '👨\u200D👩\u200D👧'; // five code points
    const flag = '🇮🇷'; // two code points
    expect(passphraseProblem(family + family)).toBe('too-short');
    expect(passphraseProblem(flag.repeat(4))).toBe('too-short');
    expect(passphraseProblem(family.repeat(PASSPHRASE_MIN))).toBeNull();
  });
});

describe('boundData', () => {
  it('names the format version and the account', () => {
    expect(boundData('user-1')).toBe(`xomoni-my-cloud:v${ENVELOPE_VERSION}:user-1`);
  });

  it('differs between accounts', () => {
    expect(boundData('user-1')).not.toBe(boundData('user-2'));
  });
});

describe('serializeEnvelope and parseEnvelope', () => {
  it('round-trips an envelope', () => {
    expect(parseEnvelope(serializeEnvelope(valid))).toEqual(valid);
  });

  it('writes only the five fields, in a fixed order', () => {
    const extra = { ...valid, passphrase: 'never' } as SessionEnvelope;
    expect(serializeEnvelope(extra)).toBe(text());
    expect(Object.keys(JSON.parse(serializeEnvelope(valid)) as object)).toEqual([
      'v',
      'iterations',
      'salt',
      'iv',
      'ct',
    ]);
  });

  it('accepts more rounds than today, up to the ceiling', () => {
    expect(parseEnvelope(text({ iterations: PBKDF2_ITERATIONS * 2 }))?.iterations).toBe(PBKDF2_ITERATIONS * 2);
    expect(parseEnvelope(text({ iterations: PBKDF2_ITERATIONS_MAX }))).not.toBeNull();
  });

  it('refuses what is not JSON, or not an object', () => {
    for (const bad of ['', 'not json', '{', 'null', '42', '"text"', 'true', `[${text()}]`, '[]']) {
      expect(parseEnvelope(bad), bad).toBeNull();
    }
  });

  it('refuses extra and missing fields', () => {
    expect(parseEnvelope(text({ extra: 1 }))).toBeNull();
    for (const key of ['v', 'iterations', 'salt', 'iv', 'ct']) {
      const record = Object.fromEntries(Object.entries(valid).filter(([name]) => name !== key));
      expect(parseEnvelope(JSON.stringify(record)), key).toBeNull();
    }
  });

  it('refuses another format version', () => {
    for (const v of [0, 2, '1', null, 1.5]) expect(parseEnvelope(text({ v })), String(v)).toBeNull();
  });

  it('refuses fewer rounds than PBKDF2_ITERATIONS, more than the ceiling, and non-integers', () => {
    for (const iterations of [
      0,
      -1,
      PBKDF2_ITERATIONS - 1,
      PBKDF2_ITERATIONS + 0.5,
      PBKDF2_ITERATIONS_MAX + 1,
      Number.MAX_SAFE_INTEGER + 2,
      '600000',
      null,
    ]) {
      expect(parseEnvelope(text({ iterations })), String(iterations)).toBeNull();
    }
  });

  it('refuses a salt or IV of the wrong size', () => {
    expect(parseEnvelope(text({ salt: b64(SALT_BYTES - 1) }))).toBeNull();
    expect(parseEnvelope(text({ salt: b64(SALT_BYTES + 1) }))).toBeNull();
    expect(parseEnvelope(text({ iv: b64(IV_BYTES - 1) }))).toBeNull();
    expect(parseEnvelope(text({ iv: b64(IV_BYTES + 3) }))).toBeNull();
    expect(parseEnvelope(text({ salt: 42 }))).toBeNull();
    expect(parseEnvelope(text({ iv: '' }))).toBeNull();
  });

  it('refuses base64 that is not canonical', () => {
    const salt = b64(SALT_BYTES); // 16 bytes: 22 characters and "=="
    const lastBitsSet = `${salt.slice(0, 21)}B==`; // the unused low bits of the last character are not zero
    expect(atob(lastBitsSet)).toHaveLength(SALT_BYTES);
    for (const bad of [
      lastBitsSet,
      salt.replace(/=+$/, ''), // no padding
      `${salt.slice(0, 22)}=`, // short padding
      ` ${salt}`,
      `${salt}\n`,
      salt.replaceAll('B', '-'), // base64url alphabet
      `${salt.slice(0, 4)}=${salt.slice(5)}`, // padding in the middle
    ]) {
      expect(parseEnvelope(text({ salt: bad })), bad).toBeNull();
    }
  });

  it('refuses a ciphertext no longer than its 16-byte tag', () => {
    expect(parseEnvelope(text({ ct: b64(16) }))).toBeNull();
    expect(parseEnvelope(text({ ct: b64(1) }))).toBeNull();
    expect(parseEnvelope(text({ ct: '' }))).toBeNull();
    expect(parseEnvelope(text({ ct: b64(17) }))).not.toBeNull();
  });

  it('refuses a text over ENVELOPE_MAX_LENGTH before reading it', () => {
    const padding = ENVELOPE_MAX_LENGTH - text({ ct: '' }).length;
    const ctBytes = Math.floor(padding / 4) * 3;
    const atLimit = text({ ct: b64(ctBytes) });
    expect(atLimit.length).toBeLessThanOrEqual(ENVELOPE_MAX_LENGTH);
    expect(parseEnvelope(atLimit)).not.toBeNull();
    expect(parseEnvelope(text({ ct: b64(ctBytes + 3) }))).toBeNull();
    expect(parseEnvelope(`${' '.repeat(ENVELOPE_MAX_LENGTH)}${text()}`)).toBeNull();
  });
});
