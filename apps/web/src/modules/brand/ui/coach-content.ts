// The brand coach's words (#546): what the page says, the starter questions, and the boundary under the input. Plain
// and non-clinical: the coach answers only about the person's own brand, and its answers are brand insight, never a
// diagnosis (ADR-0051, ADR-0052).
import type { CoachNextStep } from '../domain/coach';
import { BRAND_ROUTES } from '../domain/routes';

/** The page's title. */
export const COACH_TITLE = 'Your brand coach';

/** The page's lead. */
export const COACH_LEAD =
  'Ask about your own brand: how to position yourself, tell your story, reach your audience, or word a bio or headline. The coach answers from your results, analyses and brand book.';

/** The line under the input: what the coach answers, and what its answers are not. */
export const COACH_BOUNDARY = 'I answer questions about your personal brand. Brand insight, not a diagnosis.';

/**
 * Questions to start with, about the person's own brand, shown while the conversation is empty. Picking one puts it in
 * the input to send or change; nothing is asked until the person asks.
 */
export const COACH_STARTERS: readonly string[] = [
  'What should my personal brand be known for, based on my results?',
  'How can I sum up my expertise in one sentence?',
  'Which audience should I focus on first?',
  'How should my voice sound when I write about my work?',
  'Can you suggest a professional headline for me?',
];

/** What the page says before the first question. */
export const COACH_EMPTY = 'No questions yet. Ask your own, or start with one of these:';

/** What the page says while the coach answers. */
export const COACH_THINKING = 'The coach is thinking… This can take up to a minute.';

/** How the input works from the keyboard. */
export const COACH_KEYS_HINT = 'Enter asks; Shift+Enter starts a new line.';

/** The tag on an answer that is the fixed refusal: the question was outside the person's brand. */
export const REFUSAL_TAG = 'Only your brand';

/** The tag on an answer that is the safe fallback: a clinical or medical question. */
export const SAFETY_TAG = 'Not medical advice';

/** Where the journey goes next for better answers: what the page says, and the link to that step. */
export const COACH_NEXT_STEPS: Readonly<
  Record<Exclude<CoachNextStep, null>, { readonly text: string; readonly link: string; readonly href: string }>
> = {
  tests: {
    text: 'You can ask now. The coach’s answers get better as you go: your four tests, your interview and your analyses tell it about your brand.',
    link: 'Go to your tests',
    href: BRAND_ROUTES.tests,
  },
  interview: {
    text: 'You can ask now. The coach’s answers get better once you’ve answered your interview and your analyses are made.',
    link: 'Go to your interview',
    href: BRAND_ROUTES.interview,
  },
  analyses: {
    text: 'You can ask now. The coach’s answers get better once your analyses are made.',
    link: 'Go to your analyses',
    href: BRAND_ROUTES.analyses,
  },
};

/** The tests' next step while the five tests are on (#680): the five, at their own address. */
export const COACH_FIVE_TESTS_STEP = {
  text: 'You can ask now. The coach’s answers get better as you go: your five tests, your interview and your analyses tell it about your brand.',
  link: 'Go to your tests',
  href: BRAND_ROUTES.testsV2,
} as const;

/**
 * Where the journey goes next for better answers, as the page says it (#680): `COACH_NEXT_STEPS`' words and link, the
 * tests' being the five's while the person's journey is on them (`testSet`); none once the analyses are made.
 */
export function coachNextStepCopy(
  step: CoachNextStep,
  testSet: 'four' | 'five',
): { readonly text: string; readonly link: string; readonly href: string } | null {
  if (step === null) return null;
  return step === 'tests' && testSet === 'five' ? COACH_FIVE_TESTS_STEP : COACH_NEXT_STEPS[step];
}

/** How many questions are left today, in words. */
export function questionsLeftText(left: number): string {
  if (left === 0) return 'No questions left today.';
  return left === 1 ? '1 question left today.' : `${left.toLocaleString('en')} questions left today.`;
}
