// The home page's calls to action, for the brand book's switch (#548, #571): what the hero, the header over it and the
// closing section offer. Plain data with no icons or styles, so the hero, a server component, can read it too.
import { BRAND_BOOK_LINKS } from '@/modules/brand/ui/facts';
import { INSTALL_URL } from '@/shared/config/site';
import { SERVICES_PATH, type ServiceId } from '../domain/services';

/** A link the page offers as a button: its words and where it goes. */
export interface Action {
  label: string;
  href: string;
}

/** The hero's and the closing section's calls to action, and the line under them, for the brand book's switch. */
export interface HomeActions {
  primary: Action;
  secondary: Action;
  /** A short line under the buttons. */
  note: string;
}

/**
 * The closing section's calls to action (#548). On: *Get your brand book*, through sign-up to the start page, with
 * the brand book's tests counted as the five tests' switch says (`fiveTests`, #680). Off: *Create your account*, with
 * the honest line that the brand book opens soon. *Sign in* either way. The extension is not here: it has its own
 * place, with the tools for X.
 */
export function homeActions(brandBookOn: boolean, fiveTests = false): HomeActions {
  const secondary = { label: 'Sign in', href: '/login' };
  return brandBookOn
    ? {
        primary: { label: 'Get your brand book', href: BRAND_BOOK_LINKS.signUp },
        secondary,
        note: fiveTests
          ? 'Five tests and an interview, about 35 minutes, saved as you go. Content help is coming next.'
          : 'Four short tests and an interview, about 25 minutes, saved as you go. Content help is coming next.',
      }
    : {
        primary: { label: 'Create your account', href: '/signup' },
        secondary,
        note: 'Your brand book opens soon, and the content help comes after it.',
      };
}

/**
 * The hero's calls to action (#571): `homeActions`' way in and its line under the buttons (the tests counted as
 * `fiveTests` says, #680), with *See how it works* (`#how`) beside it in place of *Sign in*, which the header holds.
 */
export function heroActions(brandBookOn: boolean, fiveTests = false): HomeActions {
  const { primary, note } = homeActions(brandBookOn, fiveTests);
  return { primary, secondary: { label: 'See how it works', href: '#how' }, note };
}

/**
 * A services page's calls to action (#638): the way in, and *All services* beside it (on the hub, *See how it works*,
 * its own journey). The brand book and Planning, which opens with it, take the home page's way in, so they
 * say *Create your account* while the brand book's switch is off. Footprint's way in is the extension,
 * which works on X today. `id` is `null` for the hub.
 */
export function serviceActions(id: ServiceId | null, brandBookOn: boolean): { primary: Action; secondary: Action } {
  const { primary } = homeActions(brandBookOn);
  if (id === null) return { primary, secondary: { label: 'See the journey', href: '#journey' } };
  const secondary = { label: 'All services', href: SERVICES_PATH };
  if (id === 'footprint') return { primary: { label: 'Install the extension', href: INSTALL_URL }, secondary };
  return { primary, secondary };
}
