import path from 'node:path';

/**
 * The spec files one CI part runs (#657), as exact `testMatch` patterns for the config whose test folder is `testDir`;
 * undefined when `E2E_FILES` isn't set, which runs every file (locally, and in the nightly and release runs that
 * don't split). CI sets it from `tooling/e2e-shard.mjs`, which balances the parts by each file's recorded duration.
 * Set but naming no file is refused: Playwright would otherwise read "no pattern" as "every file".
 */
export function partFiles(testDir: string): RegExp[] | undefined {
  const list = process.env.E2E_FILES;
  if (list === undefined) return undefined;
  const files = list
    .split(',')
    .map((file) => file.trim())
    .filter(Boolean);
  if (files.length === 0) throw new Error('E2E_FILES is set but names no spec file.');
  return files.map((file) => new RegExp(`^${escapeRegExp(path.resolve(testDir, file))}$`));
}

/** `text` with every character a regular expression reads specially escaped. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
