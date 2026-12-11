import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Set to `1` by CI's website shards (#590, #649): the site in `.next` was built once, by the `build-site` job, and the
 * shard only starts it. Playwright's web server then runs `npm run start` and never builds; the config fails at once
 * when the build is missing or was made with other settings than the shard's (`prebuiltProblems`).
 */
export const PREBUILT_ENV = 'XOMONI_E2E_PREBUILT';

/** The file in `.next` that says which variables the site was built with, written by `writeBuildRecord`. */
export const BUILD_RECORD = 'xomoni-e2e-build.json';

/** Next.js's own mark of a finished production build. */
const BUILD_ID = 'BUILD_ID';

/**
 * The command of Playwright's web server: `npm run start` for a site built already (`prebuilt`), else a production
 * build and start in CI (`ci`), else the dev server, which compiles each page as a test opens it.
 */
export function webServerCommand({ prebuilt, ci }: { prebuilt: boolean; ci: boolean }): string {
  if (prebuilt) return 'npm run start';
  return ci ? 'npm run build && npm run start' : 'npm run dev';
}

/**
 * Records, beside the build in `nextDir`, the variables it was built with (`env`, the build's: public ones and the
 * tests' made-up values, no secret). The site's `NEXT_PUBLIC_` variables are in its pages anyway.
 */
export function writeBuildRecord(nextDir: string, env: Record<string, string>): void {
  const sorted = Object.fromEntries(Object.entries(env).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(path.join(nextDir, BUILD_RECORD), `${JSON.stringify({ env: sorted }, null, 2)}\n`);
}

/**
 * What is wrong with the site built in `nextDir` for a shard whose build variables are `env`: no build, a build that
 * isn't the browser tests' (no record), or each variable whose value differs, is missing or is extra. Empty when the
 * build can be started as it is.
 */
export function prebuiltProblems(nextDir: string, env: Record<string, string>): string[] {
  if (!existsSync(path.join(nextDir, BUILD_ID)))
    return [`no build in ${nextDir}: the build-site job's artifact was not downloaded there`];
  const recordPath = path.join(nextDir, BUILD_RECORD);
  if (!existsSync(recordPath))
    return [`the build in ${nextDir} was not made for the browser tests: it has no ${BUILD_RECORD}`];
  let built: Record<string, unknown>;
  try {
    const parsed = JSON.parse(readFileSync(recordPath, 'utf8')) as { env?: unknown };
    if (!parsed.env || typeof parsed.env !== 'object') throw new Error('no env');
    built = parsed.env as Record<string, unknown>;
  } catch {
    return [`${recordPath} can't be read`];
  }
  const problems: string[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (!(name in built)) problems.push(`${name} is set here but the site was built without it`);
    else if (built[name] !== value)
      problems.push(
        `${name} is ${JSON.stringify(value)} here but the site was built with ${JSON.stringify(built[name])}`,
      );
  }
  for (const name of Object.keys(built))
    if (!(name in env)) problems.push(`the site was built with ${name}, which isn't set here`);
  return problems;
}
