import path from 'node:path';
import { type Project, defineConfig, devices } from '@playwright/test';
import { holdHeavyLock } from './e2e/support/heavy-run';
import { partFiles } from './e2e/support/part-files';
import { NO_REAL_POLAR } from './e2e/support/polar';
import { PREBUILT_ENV, prebuiltProblems, webServerCommand } from './e2e/support/prebuilt';
import { websiteWorkers } from './e2e/support/parallel';
import { type BrowserName, browsersToTest } from './e2e/support/projects';
import { buildEnv, readLocalStack, siteEnv } from './e2e/support/site-env';

/**
 * End-to-end tests against the local Supabase stack (`supabase start`): real Supabase Auth, real emails
 * captured by Mailpit, Cloudflare's always-pass Turnstile key, and devices and jobs seeded as the extension
 * would report them. The site's variables, and why each is set, are in e2e/support/site-env.ts.
 * The site must run on http://localhost:3000 because that is the local `site_url` in emails.
 */
const repoRoot = path.join(__dirname, '..', '..');

// On a developer's computer, one heavy run at a time (#649): this waits while another holds the machine-wide lock.
holdHeavyLock('the website browser tests');

const stack = readLocalStack(repoRoot);
const env = siteEnv(stack);

// CI's shards start the site that the `build-site` job built once (#590): never build it again, and never test a build
// made for other settings than this shard's stack.
const prebuilt = process.env[PREBUILT_ENV] === '1';
if (prebuilt) {
  const problems = prebuiltProblems(path.join(__dirname, '.next'), buildEnv(stack));
  if (problems.length)
    throw new Error(`${PREBUILT_ENV}=1, but the site can't be started as it was built:\n- ${problems.join('\n- ')}`);
}

process.env.BILLING_PAGES = env.BILLING_PAGES;
process.env.MAILPIT_URL = env.MAILPIT_URL;
// For seeding devices and jobs (e2e/support/admin.ts): the local stack's fixed development keys.
process.env.SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
process.env.SUPABASE_PUBLISHABLE_KEY = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** The extension's own tests: they need neither the site nor Supabase (playwright.extension.config.ts, #342). */
const EXTENSION = 'extension/**';
/** The release smoke test, on two releases' zips (playwright.release.config.ts, #419). */
const RELEASE = 'release/**';
/** The test of the fixed id, which loads a test extension. */
const FIXED_ID = 'fixed-id.spec.ts';

/**
 * Each browser the site is tested in (#342): Playwright's Chromium unless `XOMONI_E2E_BROWSERS` names others, such as
 * `msedge` in CI's `e2e-edge` job. fixed-id.spec.ts loads its test extension into Playwright's Chromium itself, as
 * Chrome and Edge no longer take --load-extension, so it runs with Chromium only.
 */
const PROJECTS: Record<BrowserName, Project> = {
  chromium: { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  msedge: {
    name: 'msedge',
    use: { ...devices['Desktop Edge'], channel: 'msedge' },
    testIgnore: [EXTENSION, RELEASE, FIXED_ID],
  },
  chrome: {
    name: 'chrome',
    use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    testIgnore: [EXTENSION, RELEASE, FIXED_ID],
  },
};

export default defineConfig({
  testDir: 'e2e',
  // In CI, only this part's files (#657): tooling/e2e-shard.mjs balances the parts by each file's duration.
  testMatch: partFiles(path.join(__dirname, 'e2e')),
  // A project's own testIgnore replaces this one, so each of Edge and Chrome lists it again.
  testIgnore: [EXTENSION, RELEASE],
  // Folders of its own: CI runs the extension's tests at the same time (#404), and each run empties its own folders.
  outputDir: 'test-results/website',
  // Several workers in CI (#651, `WEBSITE_WORKERS` in tooling/ci-changes-lib.mjs), one on a developer's computer. Tests run side by
  // side, a file's tests too; the few that touch what a shard's tests share hold a lock (e2e/support/parallel.ts).
  workers: websiteWorkers(),
  fullyParallel: true,
  // The rows every brand test reads, seeded once before the workers start (#651).
  globalSetup: './e2e/support/global-setup.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/website' }]]
    : 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // No page reaches the real Polar (#420): the browser resolves none of its hosts.
    launchOptions: { args: [NO_REAL_POLAR] },
  },
  projects: browsersToTest().map((name) => PROJECTS[name]),
  webServer: {
    command: webServerCommand({ prebuilt, ci: Boolean(process.env.CI) }),
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env,
  },
});
