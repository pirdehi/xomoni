import { defineConfig } from '@playwright/test';
import { holdHeavyLock } from './e2e/support/heavy-run';

// On a developer's computer, one heavy run at a time (#649).
holdHeavyLock('the build for the browser tests');

/**
 * Builds the site once for every website shard of CI (#590, #649): CI's `build-site` job runs
 * `npx playwright test -c playwright.build.config.ts`, uploads `.next`, and each shard starts it with
 * `XOMONI_E2E_PREBUILT=1`. Its one step (`e2e/build/site.build.ts`) is the production build with the variables of
 * `e2e/support/site-env.ts` for the stack CI's shards start, so it needs no Supabase, and it records them beside the
 * build for the shards to check. Playwright runs it for its TypeScript, which the build shares with the tests' config:
 * no browser starts.
 */
export default defineConfig({
  testDir: 'e2e/build',
  testMatch: '*.build.ts',
  outputDir: 'test-results/build',
  // The build itself, about a minute on CI's runners; ten leaves room for a slow day.
  timeout: 600_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
});
