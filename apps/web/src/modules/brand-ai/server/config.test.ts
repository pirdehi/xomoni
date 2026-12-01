import { afterEach, describe, expect, it, vi } from 'vitest';
import { brandAiEnv, currentBrandAiSettings, modelClientFor } from './config';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the gateway settings from the environment (#540)', () => {
  it('reads each variable by name', () => {
    vi.stubEnv('ZAI_API_KEY', 'k');
    vi.stubEnv('BRAND_AI_BASE_URL', 'https://example.test/v4');
    vi.stubEnv('BRAND_AI_MODEL', 'glm-4.7');
    vi.stubEnv('BRAND_AI_FAKE', '');
    vi.stubEnv('BRAND_AI_DAILY_CALLS', '30');
    vi.stubEnv('XOMONI_E2E_FAKE_AI', '');
    expect(brandAiEnv()).toMatchObject({
      ZAI_API_KEY: 'k',
      BRAND_AI_BASE_URL: 'https://example.test/v4',
      BRAND_AI_MODEL: 'glm-4.7',
      BRAND_AI_DAILY_CALLS: '30',
      NODE_ENV: 'test',
    });
    expect(currentBrandAiSettings()).toEqual({
      mode: 'real',
      apiKey: 'k',
      baseUrl: 'https://example.test/v4',
      model: 'glm-4.7',
      dailyCalls: 30,
    });
  });

  it('takes the fake AI in the unit tests with BRAND_AI_FAKE=1', () => {
    vi.stubEnv('BRAND_AI_FAKE', '1');
    expect(currentBrandAiSettings()).toMatchObject({ mode: 'fake' });
  });

  it("refuses the fake AI in a production build that isn't the end-to-end tests'", () => {
    vi.stubEnv('BRAND_AI_FAKE', '1');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('XOMONI_E2E_FAKE_AI', '');
    expect(currentBrandAiSettings()).toMatchObject({ mode: 'unavailable', reason: 'fake_refused' });
  });
});

describe('modelClientFor (#540)', () => {
  const real = { mode: 'real', apiKey: 'k', baseUrl: 'https://example.test/v4', model: 'm', dailyCalls: 60 } as const;

  it('has no client when the gateway is unavailable', () => {
    expect(modelClientFor({ mode: 'unavailable', reason: 'not_configured', dailyCalls: 60 })).toBeNull();
  });

  it('keeps one client for the process while the settings stay the same, so its queue covers every request', () => {
    const first = modelClientFor(real);
    expect(modelClientFor({ ...real })).toBe(first);
    expect(modelClientFor({ ...real, model: 'other' })).not.toBe(first);
  });

  it('answers with the fake AI when asked, never calling anyone', async () => {
    const client = modelClientFor({ mode: 'fake', model: 'fake', dailyCalls: 60 });
    expect(client).not.toBeNull();
    expect(
      await client?.complete({
        purpose: 'coach',
        messages: [{ role: 'user', content: 'my brand' }],
        maxTokens: 10,
        temperature: null,
        thinking: false,
        timeoutMs: 1,
        deadlineMs: 1,
      }),
    ).toMatchObject({ ok: true, model: 'fake' });
  });
});
