// What other modules' pages say about the brand book (#548), such as the home page: its way in, the privacy policy's
// section, the AI processor and what the book holds. Taken from this module's domain, so their words can't drift from
// the book, the consent and the privacy policy (BB.10, #547). Pure.
import { BOOK_SECTIONS, sectionTitle } from '../domain/book';
import { BRAND_LAYERS, OPENING_SECTIONS } from '../domain/layers';
import { BRAND_AI_PROCESSOR } from '../domain/privacy';
import { BRAND_ROUTES } from '../domain/routes';

/** The brand book's addresses another page may link to. */
export const BRAND_BOOK_LINKS = {
  /**
   * Sign up, then the start page: the confirmation email returns there, and someone who already has an account signs
   * in from the same card, which keeps `next` (`/signup` is the auth module's sign-up page). Exactly
   * `/signup?next=%2Fbrand%2Fstart`.
   */
  signUp: `/signup?next=${encodeURIComponent(BRAND_ROUTES.start)}`,
  /** The goal, role, career stage and consent, where the brand book begins. */
  start: BRAND_ROUTES.start,
  /** The privacy policy's section on the brand book: `/privacy#brand-book`. */
  privacy: BRAND_ROUTES.privacy,
} as const;

/** The AI processor the privacy policy and the consent name: its name, its models and where it processes data. */
export const BRAND_BOOK_AI = {
  name: BRAND_AI_PROCESSOR.name,
  models: BRAND_AI_PROCESSOR.models,
  region: BRAND_AI_PROCESSOR.region,
} as const;

/** How many sections the brand book has: twenty. */
export const BRAND_BOOK_SECTION_COUNT = BOOK_SECTIONS.length;

/** One layer of what the brand book holds, with its sections' titles as the book prints them. */
export interface BrandBookPart {
  key: string;
  name: string;
  question: string;
  sections: readonly string[];
}

/** What the brand book holds: its opening sections' titles, then the four layers with theirs, in the book's order. */
export const BRAND_BOOK_CONTENTS: { opening: readonly string[]; layers: readonly BrandBookPart[] } = {
  opening: OPENING_SECTIONS.map(sectionTitle),
  layers: BRAND_LAYERS.map(({ key, name, question, sections }) => ({
    key,
    name,
    question,
    sections: sections.map(sectionTitle),
  })),
};
