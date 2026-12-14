// How My Cloud reaches Telegram, from the server's environment (ADR-0069 §11, §12, `apps/web/.env.example`). Pure:
// the caller reads the environment. Missing settings make My Cloud unavailable, never break the build. The fake
// Telegram is taken only together with the end-to-end tests' own switch, and never on Vercel's production.

/** The variables My Cloud reads, by name; each is documented in `apps/web/.env.example`. */
export interface MyCloudEnv {
  MY_CLOUD_TELEGRAM_API_ID?: string;
  MY_CLOUD_TELEGRAM_API_HASH?: string;
  MY_CLOUD_SEAL_KEY?: string;
  XOMONI_E2E_FAKE_TELEGRAM?: string;
  VERCEL_ENV?: string;
}

/**
 * What the browser needs to reach Telegram, and only that: it goes to the page as a prop. `live` carries Xomoni's own
 * Telegram app (`api_id`, `api_hash`), which name the app, not a person, and reach the browser in every Telegram web
 * client. Never the seal key.
 */
export type MyCloudConnection =
  { mode: 'unavailable' } | { mode: 'fake' } | { mode: 'live'; apiId: number; apiHash: string };

/** One key of the server's lock (layer 2): its version, kept with each row, and its 32 bytes. */
export interface SealKey {
  version: number;
  key: Uint8Array;
}

/** The server's lock keys: the one new rows are sealed with, and every key a stored row may name. */
export interface SealKeys {
  current: SealKey;
  byVersion: ReadonlyMap<number, SealKey>;
}

const API_ID = /^[1-9][0-9]{0,9}$/;
/** Telegram's `api_id` is a 32-bit signed integer in MTProto; a larger one could never sign in. */
const API_ID_MAX = 2_147_483_647;
const API_HASH = /^[0-9a-f]{32}$/;

/** True when the end-to-end tests asked for the fake Telegram and this isn't Vercel's production. */
function fakeAllowed(env: MyCloudEnv): boolean {
  return env.XOMONI_E2E_FAKE_TELEGRAM === '1' && env.VERCEL_ENV !== 'production';
}

/**
 * Reads `MY_CLOUD_SEAL_KEY`: comma-separated `<version>:<base64 of 32 bytes>`, the first the current one, e.g.
 * `2:…,1:…` while rows sealed with key 1 remain. Null when unset or when any entry is malformed or repeated, so a
 * typo makes My Cloud unavailable rather than sealing with a wrong key.
 */
export function sealKeys(env: MyCloudEnv): SealKeys | null {
  const raw = env.MY_CLOUD_SEAL_KEY?.trim();
  if (!raw) return null;
  const byVersion = new Map<number, SealKey>();
  let current: SealKey | null = null;
  for (const entry of raw.split(',')) {
    const match = /^([1-9][0-9]{0,3}):([A-Za-z0-9+/]{43}=)$/.exec(entry.trim());
    if (!match) return null;
    const version = Number(match[1]);
    if (byVersion.has(version)) return null;
    const key = Uint8Array.from(atob(match[2] ?? ''), (char) => char.charCodeAt(0));
    if (key.length !== 32) return null;
    const sealKey = { version, key };
    byVersion.set(version, sealKey);
    current ??= sealKey;
  }
  return current ? { current, byVersion } : null;
}

/**
 * How the page reaches Telegram: the fake for the end-to-end tests, Xomoni's own app when its id, hash and the seal
 * key are all set and well formed, otherwise unavailable.
 */
export function myCloudConnection(env: MyCloudEnv): MyCloudConnection {
  if (fakeAllowed(env)) return { mode: 'fake' };
  const apiId = env.MY_CLOUD_TELEGRAM_API_ID?.trim() ?? '';
  const apiHash = env.MY_CLOUD_TELEGRAM_API_HASH?.trim() ?? '';
  if (!API_ID.test(apiId) || Number(apiId) > API_ID_MAX || !API_HASH.test(apiHash) || !sealKeys(env)) {
    return { mode: 'unavailable' };
  }
  return { mode: 'live', apiId: Number(apiId), apiHash };
}
