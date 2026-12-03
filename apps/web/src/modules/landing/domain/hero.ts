// The home page's hero (#571), *the threshold scene*: the four questions every personal brand begins with, the words
// around them, and the rhythm in which they take turns. Pure: the scene's geometry is in `hero-scene.ts`, the markup
// and the motion in `ui/`.

/** One of the four questions, split where the prototype turns to italics, with what the brand book answers it with. */
export interface HeroQuestion {
  /** Stable id, used as the question's key and in tests. */
  id: 'self' | 'purpose' | 'values' | 'legacy';
  /** The upright words before the italic part (`Who`, `What’s my`). */
  lead: string;
  /** The italic words that end the question (`am I?`). */
  accent: string;
  /** The question as one line of text: `lead` and `accent` with a space between. */
  text: string;
  /** The line under it in the hero's bottom row: the part of the brand book that answers it. */
  caption: string;
}

function question(id: HeroQuestion['id'], lead: string, accent: string, caption: string): HeroQuestion {
  return { id, lead, accent, text: `${lead} ${accent}`, caption };
}

/**
 * The four questions, in the order they take turns and are listed. Their words are the founder's (#571), with the
 * site's typographic apostrophe.
 */
export const HERO_QUESTIONS: readonly HeroQuestion[] = [
  question('self', 'Who', 'am I?', 'Archetypes and personality'),
  question('purpose', 'What’s my', 'purpose?', 'Goals and direction'),
  question('values', 'What are my', 'core values?', 'What you stand for'),
  question('legacy', 'What’s my', 'legacy?', 'Your story and the mark you leave'),
];

/** The four questions as one sentence, in order: the hero's heading for screen readers and search engines. */
export const HERO_QUESTIONS_TEXT = HERO_QUESTIONS.map((q) => q.text).join(' ');

/** The line above the questions. True with the brand book on or off: it says what comes first, not that it is open. */
export const HERO_EYEBROW = 'Personal branding · Your brand book first';

/**
 * The paragraph under the questions, for the brand book's switch (#571). On, Xomoni helps you answer them; off, its
 * brand book *will* help, so the page never presents the unreleased as available (#548's rule). `sections` is the
 * brand book's number of sections, from the brand module's facts.
 */
export function heroLead(brandBookOn: boolean, sections: number): string {
  const how = `step by step: short tests, a conversation with our brand AI, and a ${sections}-section brand book that becomes your compass.`;
  return brandBookOn
    ? `Every personal brand begins with these four questions. Xomoni helps you answer them, ${how}`
    : `Every personal brand begins with these four questions. Xomoni’s brand book will help you answer them, ${how}`;
}

/**
 * How a question comes and goes, in milliseconds, as the approved prototype times it: it rises out of a cloud in
 * `enter`, stays `hold`, and dissolves back in `leave`. The next one starts rising once `overlap` of the leaving is
 * done, so one gives way to the next without an empty sky.
 */
export const QUESTION_TIMING = { enter: 2200, hold: 3200, leave: 2300, overlap: 0.55 } as const;

/** The time from one question's arrival to the next one's, in milliseconds: 6.665 s. */
export const QUESTION_PERIOD =
  QUESTION_TIMING.enter + QUESTION_TIMING.hold + QUESTION_TIMING.leave * QUESTION_TIMING.overlap;

/** The question after `index`, back to the first after the last. */
export function nextQuestion(index: number, count = HERO_QUESTIONS.length): number {
  if (!Number.isInteger(index) || index < 0 || count < 1) return 0;
  return (index + 1) % count;
}

/** A keyframe of the questions' motion: CSS properties as the Web Animations API takes them. */
export type MotionKeyframe = Readonly<Record<string, string | number>>;

/** One animation of the cycle: what moves, its keyframes, and its timing. */
export interface MotionStep {
  keyframes: readonly MotionKeyframe[];
  duration: number;
  delay: number;
  easing: string;
}

/** The arriving question's ease: fast, then settling. */
export const EASE_ARRIVE = 'cubic-bezier(0.16, 1, 0.3, 1)';
/** The leaving question's ease: slow, then gone. */
export const EASE_LEAVE = 'cubic-bezier(0.55, 0, 0.75, 0.3)';

/**
 * The motion of one turn, from the question on show to the next: the leaving one blurs, widens and fades upward; a veil
 * of cloud crosses; the arriving one sharpens out of it once `overlap` of the leaving is done. With `reduced`
 * (`prefers-reduced-motion`), the two only cross-fade: no blur, no movement, no veil.
 */
export function turnMotion(reduced: boolean): { leave: MotionStep; enter: MotionStep; veil?: MotionStep } {
  const { enter, leave, overlap } = QUESTION_TIMING;
  if (reduced) {
    return {
      leave: { keyframes: [{ opacity: 1 }, { opacity: 0 }], duration: 600, delay: 0, easing: 'linear' },
      enter: { keyframes: [{ opacity: 0 }, { opacity: 1 }], duration: 600, delay: 300, easing: 'linear' },
    };
  }
  return {
    leave: {
      keyframes: [
        { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0)', letterSpacing: '-0.02em' },
        { opacity: 0, filter: 'blur(20px)', transform: 'translateY(-10px)', letterSpacing: '0.06em' },
      ],
      duration: leave,
      delay: 0,
      easing: EASE_LEAVE,
    },
    veil: {
      keyframes: [
        { opacity: 0, transform: 'translateX(-18%)' },
        { opacity: 0.95, transform: 'translateX(2%)', offset: 0.45 },
        { opacity: 0, transform: 'translateX(22%)' },
      ],
      duration: leave + enter,
      delay: 0,
      easing: 'ease-in-out',
    },
    enter: {
      keyframes: [
        { opacity: 0, filter: 'blur(18px)', transform: 'translateY(12px)', letterSpacing: '0.05em' },
        { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0)', letterSpacing: '-0.02em' },
      ],
      duration: enter,
      delay: leave * overlap,
      easing: EASE_ARRIVE,
    },
  };
}
