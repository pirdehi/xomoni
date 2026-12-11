import { seedBrandPrompts } from './brand-ai';
import { seedBookPrompts } from './brand-book';
import { seedRaterForm } from './brand-raters';
import { seedBrandTests } from './brand';
import { seedV2Tests } from './brand-v2';

/**
 * The website tests' global setup (#651): the rows every brand test reads and none changes, seeded once before any
 * worker starts. Each seed also runs from the test that needs it, as a check that finds them there; seeded from several
 * workers at once, two could both find a test or prompt missing and both insert it, and the second would break the
 * database's rule of one active version per key (`brand_instruments_one_active`, `brand_prompts_one_active`,
 * `brand_rater_forms_one_active`) and fail its test. A seed that fails here, such as on a local stack holding another
 * version of a fixture, is only reported: the brand tests then fail with the same error, and every other test runs.
 */
export default async function globalSetup(): Promise<void> {
  for (const [name, seed] of SEEDS) {
    try {
      await seed();
    } catch (error) {
      console.warn(`Global setup: ${name} not seeded, so the brand tests will fail: ${String(error)}`);
    }
  }
}

/** The shared brand rows, in the order they are seeded. */
const SEEDS: readonly (readonly [string, () => Promise<void>])[] = [
  ['the fixture tests', seedBrandTests],
  ['the five tests', seedV2Tests],
  ['the AI prompts', seedBrandPrompts],
  ['the brand book prompts', seedBookPrompts],
  ['the raters’ form', seedRaterForm],
];
