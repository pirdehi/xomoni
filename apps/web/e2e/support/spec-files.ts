import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * The spec files one CI shard runs, separated by spaces and relative to the suite's folder (`auth.spec.ts`), as
 * `node tooling/e2e-shards.mjs files <suite> <i/N>` prints them (#649): the files split by their recorded durations, so
 * the shards end together. Unset, a run takes every spec file, as Playwright does by default.
 */
export const FILES_ENV = 'XOMONI_E2E_FILES';

/** `text` with every character a regular expression gives a meaning to escaped. */
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The `testMatch` for the files named in `value` (`XOMONI_E2E_FILES`), each matched exactly under `testDir`, or
 * undefined when it is unset. Fails, rather than run nothing or the wrong files, when it is set but names no file, or
 * names one that doesn't exist.
 */
export function specFilesFromEnv(testDir: string, value = process.env[FILES_ENV]): RegExp[] | undefined {
  if (value === undefined) return undefined;
  const files = value.split(/\s+/).filter(Boolean);
  if (!files.length) throw new Error(`${FILES_ENV} is set but names no spec file`);
  const missing = files.filter((file) => !existsSync(path.join(testDir, file)));
  if (missing.length)
    throw new Error(`${FILES_ENV} names spec files that don't exist in ${testDir}: ${missing.join(', ')}`);
  return files.map((file) => new RegExp(`^${escape(path.join(testDir, file))}$`));
}
