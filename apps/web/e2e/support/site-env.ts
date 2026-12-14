import { execSync } from 'node:child_process';
import { TEST_ACCESS_TOKEN, TEST_FOUNDING_DISCOUNT, TEST_PRODUCTS, TEST_WEBHOOK_SECRET } from '../../test/fakes/polar';
import { TEST_EXTENSION_ID } from './fixed-id';
import { FAKE_POLAR_PORT } from './polar';

/** The fields of `supabase status -o json` the website's browser tests read. Older CLIs call Mailpit Inbucket. */
export interface LocalStack {
  API_URL?: string;
  PUBLISHABLE_KEY?: string;
  SERVICE_ROLE_KEY?: string;
  MAILPIT_URL?: string;
  INBUCKET_URL?: string;
}

/** The local Supabase stack's addresses and keys, as `supabase status` reports them; fails when it isn't running. */
export function readLocalStack(repoRoot: string): LocalStack {
  return JSON.parse(
    execSync('supabase status -o json', { cwd: repoRoot, stdio: ['ignore', 'pipe', 'ignore'] }).toString(),
  ) as LocalStack;
}

/**
 * The stack CI's `build-site` job builds the site for (#649), without starting one: the API on the port
 * `supabase/config.toml` gives it, and the publishable key every local stack of the Supabase CLI reports (a fixed,
 * public development key; CI pins the CLI in `.github/workflows/ci.yml`). Each shard checks that its own stack reports
 * the same (`prebuilt.ts`), so a CLI that changes it fails loudly rather than testing a site that can't reach Supabase.
 */
export const CI_STACK: LocalStack = {
  API_URL: 'http://127.0.0.1:54321',
  PUBLISHABLE_KEY: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
};

/**
 * The variables only the running site reads, never its build: they are the running stack's, and a build made without
 * a stack (CI's `build-site` job) can't know them. Everything else is in the build as well, since Next.js prerenders
 * pages with the server's variables (`BRAND_BOOK` on the home page) and inlines every `NEXT_PUBLIC_` one.
 */
export const RUNTIME_ONLY = ['MAILPIT_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const;

/** A value the local stack must report: the tests can't run without it. */
function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`\`supabase status\` reports no ${name}. Run \`supabase start\` first.`);
  return value;
}

/**
 * The site's variables for the browser tests' build: real Supabase Auth on `stack`, Cloudflare's always-pass Turnstile
 * key, the fake Polar and the fake brand AI, and the switches the scenarios need. The site must run on
 * http://localhost:3000, the local `site_url` in Supabase's emails.
 */
export function buildEnv(stack: LocalStack): Record<string, string> {
  return {
    NEXT_PUBLIC_SUPABASE_URL: required(stack.API_URL, 'API_URL'),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: required(stack.PUBLISHABLE_KEY, 'PUBLISHABLE_KEY'),
    NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    // The test extension with a fixed key (e2e/fixed-id.spec.ts, #302): the site looks for Xomoni there too.
    NEXT_PUBLIC_XOMONI_TEST_EXTENSION_ID: TEST_EXTENSION_ID,
    // Lets a test choose the store listings /install shows (e2e/store-install.spec.ts, #304). Only this build reads them.
    NEXT_PUBLIC_E2E_STORE_LISTINGS: '1',
    // Polar is the fake of e2e/support/polar.ts, never the real one (#420): a test that pays starts it on this port.
    POLAR_API_URL: `http://127.0.0.1:${String(FAKE_POLAR_PORT)}`,
    // The pages for paid plans (#420): on, as on a Preview where the maintainer reviews their drafts, so their scenarios
    // run. Production keeps them off until the texts are approved; unit tests prove that state.
    BILLING_PAGES: '1',
    // Adds the made-up digests of the year 2000 to xomoni.com/algorithm (e2e/algorithm-digest.spec.ts, #430). Only a
    // local build reads it.
    XOMONI_E2E_DIGESTS: '1',
    // The brand AI answers with its fake (#540, modules/brand-ai/README.md): no browser test calls the real model. A
    // production build takes the fake only with XOMONI_E2E_FAKE_AI and a site on localhost, as here.
    BRAND_AI_FAKE: '1',
    XOMONI_E2E_FAKE_AI: '1',
    // The brand book (#541): on, as it will be at launch, so its scenarios run; a test may turn it off for its own browser
    // with a cookie, which only this local build honours, to prove the 404s it answers while off.
    BRAND_BOOK: 'on',
    XOMONI_E2E_BRAND_FLAG: '1',
    // The five tests of Phase 23 (#617): on, so their scenarios run against the synthetic v2 seed; the four first tests
    // keep working beside them.
    BRAND_TESTS_V2: 'on',
    // My Cloud (#698, ADR-0069 §12): the page uses the fake Telegram, never the real one, and the server seals with the
    // fixed test key (modules/my-cloud/server/config.ts), since no MY_CLOUD_SEAL_KEY is set here.
    XOMONI_E2E_FAKE_TELEGRAM: '1',
    // The billing webhook (#421): the tests' secret and Xomoni's products under the tests' made-up ids.
    POLAR_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    ...TEST_PRODUCTS,
    // Checkout and the portal (#422) ask the fake Polar, with the tests' token, and Pro carries the tests' founders' discount.
    POLAR_ACCESS_TOKEN: TEST_ACCESS_TOKEN,
    POLAR_FOUNDING_DISCOUNT_ID: TEST_FOUNDING_DISCOUNT,
  };
}

/**
 * The running site's variables: the build's, and those only it reads (`RUNTIME_ONLY`), the stack's Mailpit and its
 * fixed development service-role key, which only the billing webhook's writer reads (never a production secret).
 */
export function siteEnv(stack: LocalStack): Record<string, string> {
  return {
    ...buildEnv(stack),
    MAILPIT_URL: required(stack.MAILPIT_URL ?? stack.INBUCKET_URL, 'MAILPIT_URL'),
    SUPABASE_SERVICE_ROLE_KEY: required(stack.SERVICE_ROLE_KEY, 'SERVICE_ROLE_KEY'),
  };
}
