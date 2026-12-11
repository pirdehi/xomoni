import { SHARE_CARD_SIZE, SHARE_CARD_TYPE } from '@/shared/config/page-metadata';
import { SHARE_CARDS } from '@/shared/config/share-cards';
import { shareCardImage } from '@/shared/ui/share-card';

/** The card's text alternative, for `og:image:alt` and `twitter:image:alt`. */
export const alt = SHARE_CARDS.home.alt;

/** 1200 × 630, the size every app shows whole. */
export const size = SHARE_CARD_SIZE;

/** A PNG. */
export const contentType = SHARE_CARD_TYPE;

/**
 * The share card of the home page, and the site's card for every public page without one of its own (#513):
 * drawn once at build time by `shared/ui/share-card.tsx`, from the repository's files only.
 */
export default function Image() {
  return shareCardImage(SHARE_CARDS.home);
}
