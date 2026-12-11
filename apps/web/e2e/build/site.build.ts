import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { BUILD_RECORD, prebuiltProblems, writeBuildRecord } from '../support/prebuilt';
import { CI_STACK, buildEnv } from '../support/site-env';

/** The website's folder, where `npm run build` writes `.next`. */
const WEB = path.join(__dirname, '..', '..');

test('builds the site for the browser tests, and records what it was built with', () => {
  const env = buildEnv(CI_STACK);
  const { status } = spawnSync('npm', ['run', 'build'], {
    cwd: WEB,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  expect(status, 'npm run build').toBe(0);
  const next = path.join(WEB, '.next');
  writeBuildRecord(next, env);
  expect(existsSync(path.join(next, BUILD_RECORD))).toBe(true);
  // What every shard checks before it starts the site.
  expect(prebuiltProblems(next, env)).toEqual([]);
});
