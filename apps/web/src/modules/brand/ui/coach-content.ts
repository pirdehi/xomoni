// Xomoni's words (#748; the brand coach's, #546): what the agent's window says, the starter questions, and the boundary
// under the input. Plain and non-clinical: the agent answers only about the person's own brand, and its answers are
// brand insight, never a diagnosis (ADR-0051, ADR-0052).
import type { CoachNextStep } from '../domain/coach';
import { BRAND_ROUTES } from '../domain/routes';

/** The agent's name, the window's title (#748): the site's own, as its sign is the site's logo. */
export const COACH_TITLE = 'Xomoni';

/** What a new chat says first: who the agent is and what to ask. */
export const COACH_LEAD =
  'Ask me about your own brand: how to position yourself, tell your story, reach your audience, or word a bio or headline. I answer from your results, analyses and brand book.';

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

/** What a new chat says before the first question. */
export const COACH_EMPTY = 'Ask your own question, or start with one of these:';

/** What the window says while the agent answers. */
export const COACH_THINKING = 'Xomoni is thinking… This can take up to a minute.';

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
    text: 'You can ask now. My answers get better as you go: your four tests, your interview and your analyses tell me about your brand.',
    link: 'Go to your tests',
    href: BRAND_ROUTES.tests,
  },
  interview: {
    text: 'You can ask now. My answers get better once you’ve answered your interview and your analyses are made.',
    link: 'Go to your interview',
    href: BRAND_ROUTES.interview,
  },
  analyses: {
    text: 'You can ask now. My answers get better once your analyses are made.',
    link: 'Go to your analyses',
    href: BRAND_ROUTES.analyses,
  },
};

/** The tests' next step while the five tests are on (#680): the five, at their own address. */
export const COACH_FIVE_TESTS_STEP = {
  text: 'You can ask now. My answers get better as you go: your five tests, your interview and your analyses tell me about your brand.',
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

/** Before the consent: the agent can't be asked yet, and where to start (#748). */
export const XOMONI_START_FIRST =
  'Start your brand book first: say what you want your brand to do, and agree to how your answers are used. Then ask me anything about your brand.';

/** The button that opens the agent's window, as a screen reader names it. */
export const XOMONI_OPEN = 'Ask Xomoni';

/** The history's heading, and the button that shows it on a phone. */
export const XOMONI_CHATS = 'Your chats';

/** Before the first chat. */
export const XOMONI_NO_CHATS = 'No chats yet. Your chats with me are kept here.';

/** The button that starts a new chat. */
export const XOMONI_NEW_CHAT = 'New chat';

/** What deleting a chat asks first. */
export const XOMONI_DELETE_ASK = 'Delete this chat and its messages?';
