import 'server-only';
// My Cloud's settings from the server's environment (ADR-0067 §11, §12, `apps/web/.env.example`): how the page reaches
// Telegram, and the keys of the server's lock. None of the variables is `NEXT_PUBLIC_`; the seal key never leaves the
// server, and only `currentMyCloudConnection()`'s answer (Xomoni's own app id and hash, or the fake) goes to the page.
import {
  type MyCloudConnection,
  type MyCloudEnv,
  type SealKeys,
  myCloudConnection,
  sealKeys,
} from '../domain/settings';

/**
 * The end-to-end tests' seal key, used only while the fake Telegram is on (`XOMONI_E2E_FAKE_TELEGRAM=1`, never on
 * Vercel's production) and `MY_CLOUD_SEAL_KEY` is unset, so the browser tests can save and open a session without a
 * secret. It is public, in this file, and seals nothing real: the fake Telegram's sessions are made up.
 */
export const E2E_FAKE_SEAL_KEY = '1:eG9tb25pLWUyZS1mYWtlLXRlbGVncmFtLXNlYWwtayE=';

/** The variables as the server has them, each named literally so `npm run docs:check` finds it documented. */
export function myCloudEnv(): MyCloudEnv {
  return {
    MY_CLOUD_TELEGRAM_API_ID: process.env.MY_CLOUD_TELEGRAM_API_ID,
    MY_CLOUD_TELEGRAM_API_HASH: process.env.MY_CLOUD_TELEGRAM_API_HASH,
    MY_CLOUD_SEAL_KEY: process.env.MY_CLOUD_SEAL_KEY,
    XOMONI_E2E_FAKE_TELEGRAM: process.env.XOMONI_E2E_FAKE_TELEGRAM,
    VERCEL_ENV: process.env.VERCEL_ENV,
  };
}

/** How the page reaches Telegram now: the fake for the end-to-end tests, Xomoni's own app, or unavailable. */
export function currentMyCloudConnection(env: MyCloudEnv = myCloudEnv()): MyCloudConnection {
  return myCloudConnection(env);
}

/**
 * The server's lock keys now, or null when My Cloud can't seal: `MY_CLOUD_SEAL_KEY` when it is set and well formed;
 * with the fake Telegram on and no key set, `E2E_FAKE_SEAL_KEY`. A malformed key is never replaced by the test key.
 */
export function currentSealKeys(env: MyCloudEnv = myCloudEnv()): SealKeys | null {
  if (env.MY_CLOUD_SEAL_KEY?.trim()) return sealKeys(env);
  if (myCloudConnection(env).mode !== 'fake') return null;
  return sealKeys({ MY_CLOUD_SEAL_KEY: E2E_FAKE_SEAL_KEY });
}
