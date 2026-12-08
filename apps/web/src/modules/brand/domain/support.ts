// The support card of the five tests' opt-in sections (#622, ADR-0061): when it shows, deterministically, from the two
// mood checks around a section, and what it says. Nothing here is a diagnosis or an inference about anyone's health,
// and nothing is stored: the page works it out from the moods on screen each time. Pure.
import type { AnswersV2, GatedPart } from './answers-v2';

/**
 * Why the card shows:
 * - `low-before`: the mood before the section is at or below its low mark, and there is no mood after yet;
 * - `low-after`: the mood after is at or below the low mark;
 * - `dropped`: the mood after is {@link SUPPORT_DROP} points or more below the mood before.
 */
export type SupportReason = 'low-before' | 'low-after' | 'dropped';

/** How many points the mood must fall across a section for the card to show, whatever the low mark. */
export const SUPPORT_DROP = 2;

/** A mood as stored: a whole number, or null for anything else (not given, or not a point). */
function moodOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

/**
 * Whether the support card shows in the opt-in section `gated`, and why, from `answers`; null when it doesn't. Once
 * the mood after is given it decides alone: low, or {@link SUPPORT_DROP} points below the mood before. Before then, a
 * low mood before shows the card above the section, so the person can choose to stop.
 */
export function supportFor(gated: GatedPart, answers: AnswersV2): SupportReason | null {
  const before = moodOf(answers[gated.mood.before.key]);
  const after = moodOf(answers[gated.mood.after.key]);
  if (after !== null) {
    if (after <= gated.mood.lowAt) return 'low-after';
    if (before !== null && before - after >= SUPPORT_DROP) return 'dropped';
    return null;
  }
  return before !== null && before <= gated.mood.lowAt ? 'low-before' : null;
}

/**
 * The international directory of free, confidential helplines the card links to, rather than one country's number:
 * people take the tests from anywhere.
 */
export const HELPLINE_URL = 'https://findahelpline.com';

/** The card's words: calm, non-clinical, the same for everyone; the first line depends on the reason. */
export const SUPPORT_WORDS = {
  title: 'Take a moment',
  lead: {
    'low-before':
      'You said you’re not feeling great right now. This section can stir things up, so you may want to skip it or come back another day. Everything you’ve answered is kept.',
    'low-after':
      'Thoughts like these can stir things up. That’s normal. If you’re finding things hard, talking to someone can help. You can stop here; everything you’ve written is kept.',
    dropped:
      'Your mood dropped while you were writing. That’s normal after questions like these. If you’re finding things hard, talking to someone can help. You can stop here; everything you’ve written is kept.',
  },
  crisis:
    'If you might be in danger or are thinking about harming yourself, call your local emergency number now, or find a free, confidential helpline in your country.',
  link: 'Find a helpline near you',
  nonClinical: 'Xomoni isn’t a health service and doesn’t assess how you feel.',
} as const satisfies { lead: Record<SupportReason, string> } & Record<string, unknown>;
