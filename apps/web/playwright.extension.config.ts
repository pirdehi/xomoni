import path from 'node:path';
import { defineConfig } from '@playwright/test';
import { holdHeavyLock } from './e2e/support/heavy-run';
import { browsersToTest } from './e2e/support/projects';
import { specFilesFromEnv } from './e2e/support/spec-files';
import { runAtNight } from './e2e/support/time-of-day';

// On a developer's computer, one heavy run at a time (#649): this waits while another holds the machine-wide lock.
holdHeavyLock('the extension browser tests');

// At night, local time, in every run (#414): a test that starts a job without turning active hours off fails every time,
// not only in the runs that fall outside them. The workers and the browsers inherit `TZ` from here.
runAtNight();

/**
 * The extension in a real browser (#342, ADR-0040): the built Xomoni, its dashboard and its content script on x.com
 * pages served from synthetic fixtures. No Supabase, no website and no network: each test launches its own browser
 * (`e2e/support/extension.ts`), and the global setup builds the extension once per run. Playwright's Chromium unless
 * `XOMONI_E2E_BROWSERS` names others (`msedge`, `chrome`). The website's tests are in playwright.config.ts.
 */
/** The spec files of this CI shard (`XOMONI_E2E_FILES`, from tooling/e2e-shards.mjs, #649); unset, all of them. */
const files = specFilesFromEnv(path.join(__dirname, 'e2e', 'extension'));

export default defineConfig({
  testDir: 'e2e/extension',
  ...(files ? { testMatch: files } : {}),
  globalSetup: './e2e/support/build-extension.ts',
  // Beside the website's run's (`test-results/website`): CI runs both at once (#404), and each empties its own.
  outputDir: 'test-results/extension',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // Four workers on CI's four-core runners, where Playwright's default is two (half the cores). Nothing is shared
  // between tests: each launches its own browser with a new profile and its own routes, the fixtures are served inside
  // that browser rather than on a port, and every file a test writes is in its own temporary folder or its output
  // folder; the build is the global setup's, read-only. Three shards of four workers do what five of two did (#563,
  // ADR-0055). Locally, the default: half the computer's cores.
  workers: process.env.CI ? 4 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/extension' }]]
    : 'list',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: browsersToTest().map((name) => ({ name, use: { channel: name } })),
});
