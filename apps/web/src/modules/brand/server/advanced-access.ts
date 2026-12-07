import 'server-only';
// The paid level's port until the payment task merges (#617; #620, PR #625): whether a person may take a test's
// advanced level. The founder decided on 2026-12-07 that payment comes last: until then there is no paywall, and every
// signed-in person may take every test's advanced level after its basic one. So the port answers `active` for
// everyone; the payment task replaces it with its own, read from the entitlements (`advancedAccess(userId)`: none,
// active or expired), and the database's `brand_advanced_access` with it.
import type { AdvancedAccessPort } from '../application/tests-v2';
import type { AdvancedAccess } from '../domain/session-v2';

/** A port that answers `access` for everyone: `active` on the site until payment; a test makes one that answers otherwise. */
export function fixedAdvancedAccess(access: AdvancedAccess): AdvancedAccessPort {
  return { advancedAccess: () => Promise.resolve(access) };
}

/** The port the site uses until the payment task: the advanced level is open to everyone signed in. */
export const advancedAccess: AdvancedAccessPort = fixedAdvancedAccess('active');
