// The brand system the home page tells (#528): Xomoni as *Your Brand Management System*, in the steps that take a
// person from their own record to a brand that is worked on every day. Most of it is planned. A step says what works
// today only by naming one of X's pillar lines (`footprint.ts`), so the page can't claim a feature that doesn't ship,
// and a planned part carries no date. Pure: the words and the rules, no React.
import { PLACES, type Pillar, isAvailable } from './footprint';

/** The product's title, under the name *Xomoni*, decided on 2026-11-29. */
export const PRODUCT_TITLE = 'Your Brand Management System';

/** One step of the brand system, in the order the home page tells them. */
export interface BrandStep {
  /** A stable key for the page, never shown. */
  id: string;
  title: string;
  /** What the brand system adds in this step. None of it works today, and it has no date. */
  planned: string;
  /**
   * The pillar whose line on X says what of this step works today, if any. A step names a pillar, never its own
   * words, so what it claims is exactly what the What it does section claims, and a test checks those lines.
   */
  today?: Pillar;
}

/**
 * The six steps, from the record to the daily agent (the product document's *how it works*). Publishing is always the
 * person's choice, post by post, and only through each network's official API; nothing runs on LinkedIn's pages.
 */
export const BRAND_STEPS: readonly BrandStep[] = [
  {
    id: 'record',
    title: 'Bring your record',
    today: 'discover',
    planned:
      'Your LinkedIn record too, from LinkedIn’s official data export. No passwords, and nothing read from its pages.',
  },
  {
    id: 'profile',
    title: 'Find your brand',
    planned:
      'A short interview about your goals, audience and values, with your topics, tone and best posts worked out on your computer.',
  },
  {
    id: 'book',
    title: 'Get your brand book',
    planned:
      'Your positioning, three to five content pillars, a voice guide drawn from your own best posts, and a new bio for each network.',
  },
  {
    id: 'clean',
    title: 'Clean up what doesn’t fit',
    today: 'clean',
    planned: 'The posts that clash with the brand you are building, found for you to keep or remove.',
  },
  {
    id: 'publish',
    title: 'Plan, draft and schedule',
    planned:
      'A 90-day plan and drafts in your own voice. You approve each post and its time, and it goes out through LinkedIn’s or X’s official API.',
  },
  {
    id: 'agent',
    title: 'A daily AI agent',
    today: 'understand',
    planned:
      'Every morning: what happened, what to do next, and the work prepared for you. It does only what you approve: no automatic likes, follows or replies.',
  },
];

/** What of `step` works today: the place and its line, from the places Xomoni works in today. Empty when planned. */
export function todayOf(step: BrandStep, places = PLACES): { place: string; text: string }[] {
  const pillar = step.today;
  if (pillar === undefined) return [];
  return places.filter(isAvailable).map((place) => ({ place: place.name, text: place.does[pillar] }));
}

/** Whether any of `step` works today, so the page draws it as begun rather than as an outline. */
export function isBegun(step: BrandStep, places = PLACES): boolean {
  return todayOf(step, places).length > 0;
}
