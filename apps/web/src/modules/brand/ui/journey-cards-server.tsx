// The pocket atlas's art, from the server (#736). `journey-cards-art.ts` is large and never changes, so it stays out of
// every client bundle: this server component hands it to the cards below it as data (React's payload writes it once),
// and `server-only` makes an import from a client module fail the build instead of shipping it.
import 'server-only';
import type { ReactNode } from 'react';
import { JourneyCardsArtProvider } from './journey-cards';
import { JOURNEY_CARDS_ART } from './journey-cards-art';

/**
 * Gives every `JourneyCards` under it the chart's art. Wrap the client layout that mounts the cards with it, on the
 * server (in `journey.tsx`, around `<JourneyLayouts …/>`).
 */
export function WithJourneyCardsArt({ children }: { readonly children: ReactNode }) {
  return <JourneyCardsArtProvider art={JOURNEY_CARDS_ART}>{children}</JourneyCardsArtProvider>;
}
