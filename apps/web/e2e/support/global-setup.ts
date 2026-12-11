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
 * `brand_rater_forms_one_active`) and fail its test.
 */
export default async function globalSetup(): Promise<void> {
  await seedBrandTests();
  await seedV2Tests();
  await seedBrandPrompts();
  await seedBookPrompts();
  await seedRaterForm();
}
