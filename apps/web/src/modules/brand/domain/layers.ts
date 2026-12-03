// The Xomoni Brand Framework's four layers (#548, the product document's framework): who the person is, what they
// offer, how they want to be seen and how they show up. Each of the book's sections after its opening belongs to one
// layer, so a page that tells what the book holds groups the real sections, in the book's own order, and can't name
// one the book doesn't have. Pure.
import type { BookSectionKey } from './book';

/** One layer of the framework, with the sections of the book it feeds, in the book's order. */
export interface BrandLayer {
  key: 'self' | 'substance' | 'position' | 'expression';
  /** The layer's name, a single word. */
  name: string;
  /** What the layer answers, in the person's words. */
  question: string;
  sections: readonly BookSectionKey[];
}

/**
 * The sections that open the book rather than belong to a layer: the cover and the brand at a glance, which sums up
 * all four.
 */
export const OPENING_SECTIONS: readonly BookSectionKey[] = ['cover', 'at-a-glance'];

/** The four layers in order. Every section but the opening ones is in exactly one; `layers.test.ts` checks it. */
export const BRAND_LAYERS: readonly BrandLayer[] = [
  {
    key: 'self',
    name: 'Self',
    question: 'Who you are',
    sections: ['primary-archetype', 'secondary-archetype', 'personality', 'values'],
  },
  {
    key: 'substance',
    name: 'Substance',
    question: 'What you offer',
    sections: ['strengths', 'audience'],
  },
  {
    key: 'position',
    name: 'Position',
    question: 'How you want to be seen',
    sections: ['identity-prism', 'positioning', 'promise-proof'],
  },
  {
    key: 'expression',
    name: 'Expression',
    question: 'How you show up',
    sections: ['story', 'pillars', 'voice', 'messages', 'bios', 'visual', 'channels', 'plan-90', 'guardrails'],
  },
];
