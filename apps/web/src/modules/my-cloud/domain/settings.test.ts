import { describe, expect, it } from 'vitest';
import { myCloudConnection, sealKeys, type MyCloudEnv } from './settings';

const key = (fill: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(fill)));
const KEY_1 = `1:${key(1)}`;
const KEY_2 = `2:${key(2)}`;

const live: MyCloudEnv = {
  MY_CLOUD_TELEGRAM_API_ID: '1234567',
  MY_CLOUD_TELEGRAM_API_HASH: '0123456789abcdef0123456789abcdef',
  MY_CLOUD_SEAL_KEY: KEY_1,
};

describe('sealKeys', () => {
  it('is null when the variable is unset or blank', () => {
    expect(sealKeys({})).toBeNull();
    expect(sealKeys({ MY_CLOUD_SEAL_KEY: '' })).toBeNull();
    expect(sealKeys({ MY_CLOUD_SEAL_KEY: '   ' })).toBeNull();
  });

  it('reads one key with its version', () => {
    const keys = sealKeys({ MY_CLOUD_SEAL_KEY: KEY_1 });
    expect(keys?.current.version).toBe(1);
    expect(keys?.current.key).toEqual(new Uint8Array(32).fill(1));
    expect([...(keys?.byVersion.keys() ?? [])]).toEqual([1]);
  });

  it('takes the first key as current and keeps every older one for stored rows (rotation)', () => {
    const keys = sealKeys({ MY_CLOUD_SEAL_KEY: ` ${KEY_2} , ${KEY_1} ` });
    expect(keys?.current.version).toBe(2);
    expect(keys?.current.key).toEqual(new Uint8Array(32).fill(2));
    expect(keys?.byVersion.get(1)?.key).toEqual(new Uint8Array(32).fill(1));
    expect(keys?.byVersion.get(2)).toBe(keys?.current);
  });

  it('keeps the order it was given, not the highest version', () => {
    expect(sealKeys({ MY_CLOUD_SEAL_KEY: `${KEY_1},${KEY_2}` })?.current.version).toBe(1);
  });

  it('is null when any entry is malformed', () => {
    for (const bad of [
      key(1), // no version
      `0:${key(1)}`, // version 0
      `01:${key(1)}`,
      `10000:${key(1)}`,
      `x:${key(1)}`,
      `1:${key(1).slice(0, -1)}`, // no padding
      `1:${btoa(String.fromCharCode(...new Uint8Array(16)))}`, // 16 bytes
      `1:${btoa(String.fromCharCode(...new Uint8Array(33)))}`, // 33 bytes
      `1:${key(1).replace(/[+/]/g, '-')}A`,
      `${KEY_1},`, // trailing comma
      `${KEY_1},,${KEY_2}`,
      `${KEY_1},garbage`,
      `1 : ${key(1)}`,
    ]) {
      expect(sealKeys({ MY_CLOUD_SEAL_KEY: bad }), bad).toBeNull();
    }
  });

  it('is null when a version is repeated', () => {
    expect(sealKeys({ MY_CLOUD_SEAL_KEY: `1:${key(1)},1:${key(2)}` })).toBeNull();
  });
});

describe('myCloudConnection', () => {
  it('is live with the app id, hash and a seal key', () => {
    expect(myCloudConnection(live)).toEqual({
      mode: 'live',
      apiId: 1234567,
      apiHash: '0123456789abcdef0123456789abcdef',
    });
  });

  it('trims the id and hash', () => {
    expect(
      myCloudConnection({
        ...live,
        MY_CLOUD_TELEGRAM_API_ID: ' 42 ',
        MY_CLOUD_TELEGRAM_API_HASH: ` ${live.MY_CLOUD_TELEGRAM_API_HASH} `,
      }),
    ).toMatchObject({ mode: 'live', apiId: 42 });
  });

  it('is unavailable with nothing set', () => {
    expect(myCloudConnection({})).toEqual({ mode: 'unavailable' });
  });

  it('is unavailable without the seal key, or with a malformed one, though the app is set', () => {
    expect(myCloudConnection({ ...live, MY_CLOUD_SEAL_KEY: undefined })).toEqual({ mode: 'unavailable' });
    expect(myCloudConnection({ ...live, MY_CLOUD_SEAL_KEY: '1:short' })).toEqual({ mode: 'unavailable' });
  });

  it('is unavailable with a malformed app id', () => {
    for (const id of [undefined, '', '0', '0123', '-5', '12.5', 'abc', '1e6', '2147483648', '99999999999']) {
      expect(myCloudConnection({ ...live, MY_CLOUD_TELEGRAM_API_ID: id }), String(id)).toEqual({ mode: 'unavailable' });
    }
    expect(myCloudConnection({ ...live, MY_CLOUD_TELEGRAM_API_ID: '2147483647' })).toMatchObject({ apiId: 2147483647 });
  });

  it('is unavailable with a malformed app hash', () => {
    for (const hash of [
      undefined,
      '',
      'abc',
      '0123456789ABCDEF0123456789ABCDEF',
      `${live.MY_CLOUD_TELEGRAM_API_HASH}0`,
      'g'.repeat(32),
    ]) {
      expect(myCloudConnection({ ...live, MY_CLOUD_TELEGRAM_API_HASH: hash }), String(hash)).toEqual({
        mode: 'unavailable',
      });
    }
  });

  it('is the fake only with XOMONI_E2E_FAKE_TELEGRAM=1, even without the app or a seal key', () => {
    expect(myCloudConnection({ XOMONI_E2E_FAKE_TELEGRAM: '1' })).toEqual({ mode: 'fake' });
    expect(myCloudConnection({ ...live, XOMONI_E2E_FAKE_TELEGRAM: '1', VERCEL_ENV: 'preview' })).toEqual({
      mode: 'fake',
    });
    for (const value of ['0', 'true', 'yes', '', ' 1']) {
      expect(myCloudConnection({ XOMONI_E2E_FAKE_TELEGRAM: value }), value).toEqual({ mode: 'unavailable' });
    }
  });

  it("never takes the fake on Vercel's production", () => {
    expect(myCloudConnection({ XOMONI_E2E_FAKE_TELEGRAM: '1', VERCEL_ENV: 'production' })).toEqual({
      mode: 'unavailable',
    });
    expect(myCloudConnection({ ...live, XOMONI_E2E_FAKE_TELEGRAM: '1', VERCEL_ENV: 'production' })).toMatchObject({
      mode: 'live',
    });
  });

  it('never carries the seal key to the page', () => {
    expect(JSON.stringify(myCloudConnection(live))).not.toContain(key(1));
  });
});
