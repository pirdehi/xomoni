import 'server-only';
// The gateway's settings from the server's environment (#540, `apps/web/.env.example`), and the one model client per
// process they call for: Z.ai's, whose queue sends one request at a time from this server, or the fake AI. None of the
// variables is `NEXT_PUBLIC_`; the key never leaves the server.
import type { ModelClient } from '../application/ports';
import { type BrandAiEnv, type BrandAiSettings, brandAiSettings } from '../domain/settings';
import { fakeModelClient } from '../infrastructure/fake-model';
import { zaiClient } from '../infrastructure/zai-client';

/** The variables as the server has them, each named literally so `npm run docs:check` finds it documented. */
export function brandAiEnv(): BrandAiEnv {
  return {
    ZAI_API_KEY: process.env.ZAI_API_KEY,
    BRAND_AI_BASE_URL: process.env.BRAND_AI_BASE_URL,
    BRAND_AI_MODEL: process.env.BRAND_AI_MODEL,
    BRAND_AI_FAKE: process.env.BRAND_AI_FAKE,
    BRAND_AI_DAILY_CALLS: process.env.BRAND_AI_DAILY_CALLS,
    XOMONI_E2E_FAKE_AI: process.env.XOMONI_E2E_FAKE_AI,
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  };
}

/** The gateway's settings now. */
export function currentBrandAiSettings(env: BrandAiEnv = brandAiEnv()): BrandAiSettings {
  return brandAiSettings(env);
}

let shared: { key: string; client: ModelClient } | null = null;

/**
 * The model client for `settings`, kept for the process while they stay the same, so Z.ai's queue covers every
 * request this server makes. Null when the gateway is unavailable.
 */
export function modelClientFor(settings: BrandAiSettings): ModelClient | null {
  if (settings.mode === 'unavailable') return null;
  const key = settings.mode === 'fake' ? 'fake' : `${settings.baseUrl}\n${settings.model}\n${settings.apiKey}`;
  if (shared?.key !== key)
    shared = {
      key,
      client:
        settings.mode === 'fake'
          ? fakeModelClient()
          : zaiClient({ baseUrl: settings.baseUrl, apiKey: settings.apiKey, model: settings.model }),
    };
  return shared.client;
}
