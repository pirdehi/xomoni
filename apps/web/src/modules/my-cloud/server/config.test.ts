// My Cloud's settings on the server (ADR-0067 §11, §12): the environment read by name, and the seal keys, with the
// end-to-end tests' key only while the fake Telegram is on.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E2E_FAKE_SEAL_KEY, currentMyCloudConnection, currentSealKeys, myCloudEnv } from './config';

const KEY = Buffer.alloc(32, 5).toString('base64');
const LIVE = {
  MY_CLOUD_TELEGRAM_API_ID: '123456',
  MY_CLOUD_TELEGRAM_API_HASH: '0123456789abcdef0123456789abcdef',
  MY_CLOUD_SEAL_KEY: `2:${KEY}`,
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('myCloudEnv', () => {
  it('reads each variable from the server’s environment', () => {
    vi.stubEnv('MY_CLOUD_TELEGRAM_API_ID', '1');
    vi.stubEnv('MY_CLOUD_TELEGRAM_API_HASH', 'h');
    vi.stubEnv('MY_CLOUD_SEAL_KEY', 'k');
    vi.stubEnv('XOMONI_E2E_FAKE_TELEGRAM', '1');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(myCloudEnv()).toEqual({
      MY_CLOUD_TELEGRAM_API_ID: '1',
      MY_CLOUD_TELEGRAM_API_HASH: 'h',
      MY_CLOUD_SEAL_KEY: 'k',
      XOMONI_E2E_FAKE_TELEGRAM: '1',
      VERCEL_ENV: 'preview',
    });
  });

  it('is what the current settings read by default', () => {
    for (const [name, value] of Object.entries(LIVE)) vi.stubEnv(name, value);
    vi.stubEnv('XOMONI_E2E_FAKE_TELEGRAM', '');
    expect(currentMyCloudConnection()).toEqual({
      mode: 'live',
      apiId: 123456,
      apiHash: '0123456789abcdef0123456789abcdef',
    });
    expect(currentSealKeys()?.current.version).toBe(2);
  });
});

describe('currentMyCloudConnection', () => {
  it('is unavailable without the app or the key, and the fake only for the end-to-end tests off production', () => {
    expect(currentMyCloudConnection({})).toEqual({ mode: 'unavailable' });
    expect(currentMyCloudConnection({ ...LIVE, MY_CLOUD_SEAL_KEY: undefined })).toEqual({ mode: 'unavailable' });
    expect(currentMyCloudConnection({ XOMONI_E2E_FAKE_TELEGRAM: '1' })).toEqual({ mode: 'fake' });
    expect(currentMyCloudConnection({ XOMONI_E2E_FAKE_TELEGRAM: '1', VERCEL_ENV: 'production' })).toEqual({
      mode: 'unavailable',
    });
  });
});

describe('currentSealKeys', () => {
  it('reads MY_CLOUD_SEAL_KEY, current first', () => {
    const keys = currentSealKeys({ MY_CLOUD_SEAL_KEY: `2:${KEY},1:${KEY}` });
    expect(keys?.current.version).toBe(2);
    expect([...(keys?.byVersion.keys() ?? [])]).toEqual([2, 1]);
  });

  it('has no keys when the variable is unset or malformed, outside the fake', () => {
    expect(currentSealKeys({})).toBeNull();
    expect(currentSealKeys({ MY_CLOUD_SEAL_KEY: '1:short' })).toBeNull();
  });

  it('uses the tests’ key only with the fake Telegram on and no key set', () => {
    const keys = currentSealKeys({ XOMONI_E2E_FAKE_TELEGRAM: '1' });
    expect(keys?.current.version).toBe(1);
    expect(Buffer.from(keys?.current.key ?? []).toString('base64')).toBe(E2E_FAKE_SEAL_KEY.slice(2));
    // A key that is set wins, and a malformed one is never replaced by the tests' key.
    expect(currentSealKeys({ XOMONI_E2E_FAKE_TELEGRAM: '1', MY_CLOUD_SEAL_KEY: `3:${KEY}` })?.current.version).toBe(3);
    expect(currentSealKeys({ XOMONI_E2E_FAKE_TELEGRAM: '1', MY_CLOUD_SEAL_KEY: 'oops' })).toBeNull();
  });

  it('never uses the tests’ key on Vercel’s production', () => {
    expect(currentSealKeys({ XOMONI_E2E_FAKE_TELEGRAM: '1', VERCEL_ENV: 'production' })).toBeNull();
  });
});
