// Writes, or checks, the console's copy of the technical document (#646): see tooling/technical-doc-lib.mjs.
//
//   node tooling/technical-doc.mjs           `npm run technical-doc`: writes the admin module from docs/TECHNICAL.md
//   node tooling/technical-doc.mjs --check   fails when the module differs from what `npm run technical-doc` writes
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TECHNICAL_DOC, TECHNICAL_DOC_MODULE, renderTechnicalDocModule } from './technical-doc-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const expected = renderTechnicalDocModule(readFileSync(join(ROOT, TECHNICAL_DOC), 'utf8'));
const target = join(ROOT, TECHNICAL_DOC_MODULE);
const current = readIfPresent(target);

/** The file's text, or undefined when it does not exist: one read, no separate existence check to race with. */
function readIfPresent(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

if (process.argv.includes('--check')) {
  if (current !== expected) {
    console.error(`${TECHNICAL_DOC_MODULE} is out of date with ${TECHNICAL_DOC}: run npm run technical-doc`);
    process.exit(1);
  }
  console.log(`Technical doc check passed: the console's copy matches ${TECHNICAL_DOC}.`);
} else if (current === expected) {
  console.log(`${TECHNICAL_DOC_MODULE} is already up to date.`);
} else {
  writeFileSync(target, expected);
  console.log(`Wrote ${TECHNICAL_DOC_MODULE} from ${TECHNICAL_DOC}.`);
}
