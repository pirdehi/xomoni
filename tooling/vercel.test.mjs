// Checks apps/web/vercel.json (#331): Vercel skips a build only when nothing the website is built from changed, so
// pushes that touch only the extension, docs or tooling don't spend the plan's daily deployments, and every change the
// site depends on still deploys, and `npm run verify:changed` builds the website for the same paths (#656). Run by `node --test 'tooling/*.test.mjs'` in `npm run verify`.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WEB_BUILD_INPUTS } from './verify-changed-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(ROOT, 'apps/web/vercel.json'), 'utf8'));
const web = JSON.parse(readFileSync(join(ROOT, 'apps/web/package.json'), 'utf8'));
const tsconfig = readFileSync(join(ROOT, 'apps/web/tsconfig.json'), 'utf8');

/** The paths after `--` in the ignore command, relative to apps/web (Vercel's Root Directory). */
function watched() {
  const command = config.ignoreCommand;
  assert.match(
    command,
    /^git diff --quiet \$\{VERCEL_GIT_PREVIOUS_SHA:-HEAD\^\} HEAD -- /,
    'exit 0 (skip) only when nothing changed since the last deployment of the branch',
  );
  return command.split(' -- ')[1].trim().split(/\s+/);
}

describe('Vercel builds the website only when it changed (#331)', () => {
  it('compares with the last deployment of the branch, not the last commit alone (#654)', () => {
    // A push of several commits whose last touches only docs once skipped a preview whose website had changed
    // (#647): HEAD^ sees the last commit alone. Vercel gives the last deployed commit in VERCEL_GIT_PREVIOUS_SHA;
    // HEAD^ stays the fallback for a branch's first deployment. A commit the shallow clone lacks makes git fail,
    // which is a non-zero exit: Vercel builds.
    assert.ok(config.ignoreCommand.startsWith('git diff --quiet ${VERCEL_GIT_PREVIOUS_SHA:-HEAD^} HEAD -- '));
  });

  it('watches the app itself, the shared packages, the lockfile and the base tsconfig', () => {
    const paths = watched();
    for (const path of ['.', '../../packages', '../../package.json', '../../package-lock.json'])
      assert.ok(paths.includes(path), path);
  });

  it('watches every workspace package the website depends on', () => {
    const own = Object.keys(web.dependencies ?? {}).filter((name) => name.startsWith('@xomoni/'));
    assert.ok(own.length > 0);
    // All of them live under packages/, which is watched as a whole.
    assert.ok(watched().includes('../../packages'));
  });

  it('watches what apps/web/tsconfig.json extends', () => {
    const extended = /"extends":\s*"([^"]+)"/.exec(tsconfig)?.[1];
    assert.ok(extended, 'apps/web/tsconfig.json extends a base config');
    assert.ok(watched().includes(extended), extended);
  });
});

describe('the pre-push hook builds the website for the same changes (#656)', () => {
  it("watches exactly Vercel's paths, so a push that would deploy builds first and one that wouldn't skips it", () => {
    const fromRoot = watched().map((path) => posix.join('apps/web', path));
    // A folder ends in `/` in the hook's list.
    const expected = fromRoot.map((path) => (statSync(join(ROOT, path)).isDirectory() ? `${path}/` : path));
    assert.deepEqual([...WEB_BUILD_INPUTS].sort(), expected.sort());
  });
});
