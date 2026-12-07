import 'server-only';
// The paid level's port until #620 merges (#617): whether a person may take a test's advanced level. #620 replaces
// this with its own, read from Polar's entitlements (`advancedAccess(userId)`: none, active or expired); the database
// asks its own `brand_advanced_access`, which #620 replaces too. Until then nobody has it: the pages show the advanced
// level as a locked preview with a neutral call to action, never a price.
import type { AdvancedAccessPort } from '../application/tests-v2';
import type { AdvancedAccess } from '../domain/session-v2';

/** A port that answers `access` for everyone: `none` in production; a test makes one that answers otherwise. */
export function fixedAdvancedAccess(access: AdvancedAccess): AdvancedAccessPort {
  return { advancedAccess: () => Promise.resolve(access) };
}

/** The port the site uses until #620: nobody has the advanced level. */
export const advancedAccess: AdvancedAccessPort = fixedAdvancedAccess('none');
