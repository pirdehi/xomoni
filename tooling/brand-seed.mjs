// Seeds the brand AI's private content (#539, ADR-0051): checks a seed directory (instruments/, kb/, prompts/) and
// prints the SQL that upserts it, or applies it with psql. The rules are in tooling/brand-seed-lib.mjs.
//
//   node tooling/brand-seed.mjs <seed-dir>                          # print the SQL
//   node tooling/brand-seed.mjs <seed-dir> --db-url <postgres-url>  # apply it (or set BRAND_SEED_DB_URL)
//   node tooling/brand-seed.mjs <seed-dir> --partial                # a seed that leaves things out
//
// Exits 0 when done, 1 when the seed has problems or psql failed, 2 for a wrong command line or directory.
import { run } from './brand-seed-lib.mjs';

process.exitCode = await run(process.argv.slice(2));
