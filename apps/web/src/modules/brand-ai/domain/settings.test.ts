import { describe, expect, it } from 'vitest';
import { BRAND_AI_MODEL_DEFAULT, ZAI_BASE_URL_DEFAULT, brandAiSettings, dailyCallsFrom, fakeAllowed } from './settings';

describe('brandAiSettings (#540)', () => {
  it("uses Z.ai's API and GLM-4.7-Flash by default, with the server's key", () => {
    expect(brandAiSettings({ ZAI_API_KEY: ' key ' })).toEqual({
      mode: 'real',
      apiKey: 'key',
      baseUrl: ZAI_BASE_URL_DEFAULT,
      model: BRAND_AI_MODEL_DEFAULT,
      dailyCalls: 60,
    });
    expect(ZAI_BASE_URL_DEFAULT).toBe('https://api.z.ai/api/paas/v4');
    expect(BRAND_AI_MODEL_DEFAULT).toBe('glm-4.7-flash');
  });

  it('takes another address and model, without a trailing slash', () => {
    expect(
      brandAiSettings({
        ZAI_API_KEY: 'k',
        BRAND_AI_BASE_URL: 'https://api.example.com/v4/',
        BRAND_AI_MODEL: 'glm-4.7',
      }),
    ).toMatchObject({ mode: 'real', baseUrl: 'https://api.example.com/v4', model: 'glm-4.7' });
  });

  it('is unavailable without a key, never breaking the build', () => {
    expect(brandAiSettings({})).toEqual({ mode: 'unavailable', reason: 'not_configured', dailyCalls: 60 });
    expect(brandAiSettings({ ZAI_API_KEY: '  ' })).toMatchObject({ reason: 'not_configured' });
  });

  it('never sends the key in clear text to another computer, nor with credentials or a query in the address', () => {
    for (const url of [
      'http://api.z.ai/api/paas/v4',
      'ftp://api.z.ai',
      'not a url',
      'https://user:pass@api.z.ai',
      'https://api.z.ai/v4?x=1',
      'https://api.z.ai/v4#x',
    ])
      expect(brandAiSettings({ ZAI_API_KEY: 'k', BRAND_AI_BASE_URL: url }), url).toMatchObject({
        mode: 'unavailable',
        reason: 'not_configured',
      });
    expect(brandAiSettings({ ZAI_API_KEY: 'k', BRAND_AI_BASE_URL: 'http://127.0.0.1:4020' })).toMatchObject({
      mode: 'real',
    });
    expect(brandAiSettings({ ZAI_API_KEY: 'k', BRAND_AI_BASE_URL: 'http://localhost:4020' })).toMatchObject({
      mode: 'real',
    });
  });

  it('refuses a model name that could be anything', () => {
    expect(brandAiSettings({ ZAI_API_KEY: 'k', BRAND_AI_MODEL: 'glm 4.7; drop' })).toMatchObject({
      reason: 'not_configured',
    });
  });

  it('selects the fake AI with exactly BRAND_AI_FAKE=1, outside production, even with a key', () => {
    expect(brandAiSettings({ BRAND_AI_FAKE: '1', NODE_ENV: 'test' })).toEqual({
      mode: 'fake',
      model: 'fake',
      dailyCalls: 60,
    });
    expect(brandAiSettings({ BRAND_AI_FAKE: '1', NODE_ENV: 'development', ZAI_API_KEY: 'k' })).toMatchObject({
      mode: 'fake',
    });
    expect(brandAiSettings({ BRAND_AI_FAKE: 'true', NODE_ENV: 'test', ZAI_API_KEY: 'k' })).toMatchObject({
      mode: 'real',
    });
  });

  it('refuses the fake in production, instead of answering made-up text or quietly calling the real model', () => {
    expect(brandAiSettings({ BRAND_AI_FAKE: '1', NODE_ENV: 'production', ZAI_API_KEY: 'k' })).toEqual({
      mode: 'unavailable',
      reason: 'fake_refused',
      dailyCalls: 60,
    });
  });
});

describe('fakeAllowed (#540)', () => {
  const e2e = { NODE_ENV: 'production', XOMONI_E2E_FAKE_AI: '1', NEXT_PUBLIC_SITE_URL: 'http://localhost:3000' };

  it("allows it in the end-to-end tests' production build, on a local site", () => {
    expect(fakeAllowed(e2e)).toBe(true);
    expect(fakeAllowed({ ...e2e, NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3000' })).toBe(true);
  });

  it("refuses it in production without the tests' own variable, or on a real site", () => {
    expect(fakeAllowed({ ...e2e, XOMONI_E2E_FAKE_AI: undefined })).toBe(false);
    expect(fakeAllowed({ ...e2e, XOMONI_E2E_FAKE_AI: 'yes' })).toBe(false);
    expect(fakeAllowed({ ...e2e, NEXT_PUBLIC_SITE_URL: 'https://xomoni.com' })).toBe(false);
    expect(fakeAllowed({ ...e2e, NEXT_PUBLIC_SITE_URL: 'http://localhost.evil.com' })).toBe(false);
    expect(fakeAllowed({ ...e2e, NEXT_PUBLIC_SITE_URL: undefined })).toBe(false);
  });

  it("never allows it on Vercel's production, whatever else is set", () => {
    expect(fakeAllowed({ ...e2e, VERCEL_ENV: 'production' })).toBe(false);
    expect(fakeAllowed({ NODE_ENV: 'development', VERCEL_ENV: 'production' })).toBe(false);
    expect(fakeAllowed({ NODE_ENV: 'production', VERCEL_ENV: 'preview' })).toBe(false);
  });

  it('allows it outside production', () => {
    expect(fakeAllowed({ NODE_ENV: 'test' })).toBe(true);
    expect(fakeAllowed({})).toBe(true);
  });
});

describe('dailyCallsFrom (#540)', () => {
  it('reads a whole number from 1 to 10,000, else gives 60', () => {
    expect(dailyCallsFrom('25')).toBe(25);
    expect(dailyCallsFrom(' 10000 ')).toBe(10_000);
    for (const value of [undefined, '', '0', '10001', '-5', '2.5', 'many', '1e3'])
      expect(dailyCallsFrom(value), String(value)).toBe(60);
  });
});
