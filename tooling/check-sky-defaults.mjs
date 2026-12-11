// Sky material's banned-defaults gate (#645, ADR-0064), run by `npm run sky:check` (part of `npm run verify`, so of the
// pre-push hook and CI). The website's CSS Modules and `makeStyles` files must not add a banned font, glass
// (`backdrop-filter`), a pill or a radius of 8, 12, 16 or 24 px. Today's uses are counted in
// tooling/sky-defaults-baseline.json, which only shrinks. The rules are in tooling/sky-defaults-lib.mjs.
//
//   node tooling/check-sky-defaults.mjs            check
//   node tooling/check-sky-defaults.mjs --update   write the baseline after removing uses; refused if any would grow
//   --root <dir>                                   check another repository's root (the tests use it)
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASELINE_FILE, checkSkyDefaults } from './sky-defaults-lib.mjs';

const args = process.argv.slice(2);
const rootAt = args.indexOf('--root');
const ROOT = rootAt === -1 ? resolve(dirname(fileURLToPath(import.meta.url)), '..') : resolve(args[rootAt + 1]);
const update = args.includes('--update');

const { ok, problems, counts, refused, updated } = checkSkyDefaults(ROOT, { update });
const total = Object.values(counts).reduce((sum, rules) => sum + Object.values(rules).reduce((a, b) => a + b, 0), 0);
if (!ok) {
  console.error(
    refused
      ? `Sky material: ${BASELINE_FILE} only shrinks, and these would grow it, so it was not written (${problems.length}):`
      : `Sky material's banned-defaults check failed (${problems.length}):`,
  );
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('\nSee docs/design/sky-material.md for what Sky material uses instead.');
  process.exit(1);
}
if (update) console.log(`Sky material: ${BASELINE_FILE} written, ${updated} count(s) lower, ${total} use(s) left.`);
else
  console.log(
    `Sky material's banned-defaults check passed: ${total} old use(s) in ${Object.keys(counts).length} file(s), none new.`,
  );
