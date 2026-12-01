// Which model the gateway talks to, from the server's environment (#540, `apps/web/.env.example`): Z.ai's API with the
// server's key, or the deterministic fake AI the tests select with `BRAND_AI_FAKE=1`. The fake can't be turned on in
// production by a stray setting: a production build takes it only together with the end-to-end tests' own
// `XOMONI_E2E_FAKE_AI=1` on a local site, as `playwright.config.ts` runs it, and never on Vercel's production. Missing
// settings make the gateway unavailable, never break the build. Pure: the caller reads the environment.
import { DEFAULT_DAILY_CALLS } from './tasks';

/** The variables the gateway reads, by name; each is documented in `apps/web/.env.example`. */
export interface BrandAiEnv {
  ZAI_API_KEY?: string;
  BRAND_AI_BASE_URL?: string;
  BRAND_AI_MODEL?: string;
  BRAND_AI_FAKE?: string;
  BRAND_AI_DAILY_CALLS?: string;
  XOMONI_E2E_FAKE_AI?: string;
  NODE_ENV?: string;
  VERCEL_ENV?: string;
  NEXT_PUBLIC_SITE_URL?: string;
}

/** Z.ai's OpenAI-compatible API, unless `BRAND_AI_BASE_URL` names another (the tests' stub on this computer). */
export const ZAI_BASE_URL_DEFAULT = 'https://api.z.ai/api/paas/v4';

/** The MVP's model: GLM-4.7-Flash, free on Z.ai, unless `BRAND_AI_MODEL` names another. */
export const BRAND_AI_MODEL_DEFAULT = 'glm-4.7-flash';

/** The name the fake AI gives itself in usage rows and results. */
export const FAKE_MODEL_NAME = 'fake';

/** The most a daily budget may be set to; a larger or unreadable `BRAND_AI_DAILY_CALLS` falls back to the default. */
const MAX_DAILY_CALLS = 10_000;

/**
 * The gateway's settings: `real` (Z.ai at `baseUrl` with `apiKey` and `model`), `fake`, or `unavailable` with why
 * (`not_configured`: no key, or an address or model that can't be right; `fake_refused`: the fake asked for where it
 * may not run). Each carries the daily budget.
 */
export type BrandAiSettings =
  | { mode: 'real'; apiKey: string; baseUrl: string; model: string; dailyCalls: number }
  | { mode: 'fake'; model: typeof FAKE_MODEL_NAME; dailyCalls: number }
  | { mode: 'unavailable'; reason: 'not_configured' | 'fake_refused'; dailyCalls: number };

/** A site on this computer, where the end-to-end tests run it. */
const LOCAL_SITE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/;

/** Whether `url` may receive the key: https anywhere, or http on this computer only (the tests' stub server). */
function safeBaseUrl(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, username, password, search, hash } = new URL(url);
  if (username || password || search || hash) return false;
  if (protocol === 'https:') return true;
  return protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1');
}

/** The daily budget from `BRAND_AI_DAILY_CALLS`: a whole number from 1 to 10,000, else the default of 60. */
export function dailyCallsFrom(value: string | undefined): number {
  const text = value?.trim() ?? '';
  if (!/^\d+$/.test(text)) return DEFAULT_DAILY_CALLS;
  const calls = Number(text);
  return calls >= 1 && calls <= MAX_DAILY_CALLS ? calls : DEFAULT_DAILY_CALLS;
}

/**
 * Whether the fake AI may run here: anywhere but production (development, `vitest`), and in a production build only
 * for the end-to-end tests (`XOMONI_E2E_FAKE_AI=1` with the site on localhost). Never on Vercel's production.
 */
export function fakeAllowed(env: BrandAiEnv): boolean {
  if (env.VERCEL_ENV === 'production') return false;
  if (env.NODE_ENV !== 'production') return true;
  return env.XOMONI_E2E_FAKE_AI === '1' && LOCAL_SITE.test(env.NEXT_PUBLIC_SITE_URL ?? '');
}

/** The gateway's settings from its environment. Only exactly `BRAND_AI_FAKE=1` asks for the fake. */
export function brandAiSettings(env: BrandAiEnv): BrandAiSettings {
  const dailyCalls = dailyCallsFrom(env.BRAND_AI_DAILY_CALLS);
  if (env.BRAND_AI_FAKE === '1')
    return fakeAllowed(env)
      ? { mode: 'fake', model: FAKE_MODEL_NAME, dailyCalls }
      : { mode: 'unavailable', reason: 'fake_refused', dailyCalls };
  const apiKey = env.ZAI_API_KEY?.trim() ?? '';
  const baseUrl = (env.BRAND_AI_BASE_URL?.trim() || ZAI_BASE_URL_DEFAULT).replace(/\/+$/, '');
  const model = env.BRAND_AI_MODEL?.trim() || BRAND_AI_MODEL_DEFAULT;
  if (!apiKey || !safeBaseUrl(baseUrl) || !/^[A-Za-z0-9._:-]{1,64}$/.test(model))
    return { mode: 'unavailable', reason: 'not_configured', dailyCalls };
  return { mode: 'real', apiKey, baseUrl, model, dailyCalls };
}
