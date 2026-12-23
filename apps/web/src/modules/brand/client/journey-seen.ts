// Where the traveller was last seen on Your journey's map (#736), kept in this browser: once the map has settled, the
// page writes the position in a first-party cookie the server reads on the next visit (`server/pages.ts`), so the map
// is drawn where the person left it and moves only as far as they have come since. The position only: which stop the
// traveller stands at, which are sealed and how far into a test; nothing about the person, and never sent anywhere
// but this site's Your journey page (`/journey`, #765).
import { JOURNEY_SEEN_COOKIE, type JourneyPosition, positionKey } from '../domain/journey-map';

/** How long the position is kept: a year, renewed at every visit that moves it. */
export const JOURNEY_SEEN_MAX_AGE = 60 * 60 * 24 * 365;

/** Where the cookie is sent: Your journey's page alone (`/brand` and every brand page until #765), never the rest. */
export const JOURNEY_SEEN_PATH = '/journey';

/** The `document.cookie` line that keeps `position`; `Secure` on https, which xomoni.com always is. */
export function journeySeenCookie(position: JourneyPosition, secure: boolean): string {
  const flags = `Path=${JOURNEY_SEEN_PATH}; Max-Age=${String(JOURNEY_SEEN_MAX_AGE)}; SameSite=Lax${secure ? '; Secure' : ''}`;
  return `${JOURNEY_SEEN_COOKIE}=${positionKey(position)}; ${flags}`;
}

/**
 * Keeps `position` as where the traveller was last seen. A browser that refuses cookies only means the next visit plays
 * the road from the start again.
 */
export function rememberJourney(
  position: JourneyPosition,
  target: { cookie: string } = document,
  secure: boolean = window.location.protocol === 'https:',
): void {
  try {
    target.cookie = journeySeenCookie(position, secure);
  } catch {
    // Cookies refused: nothing to keep, and nothing breaks.
  }
}
