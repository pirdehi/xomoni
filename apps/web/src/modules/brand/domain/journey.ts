// My Brand Book's journey (#544): the brand book's five steps, from the start to the book (PRD §5), read from the
// stage the database keeps (`stages.ts`) and the consent the person gave, with what is done, what comes next and where
// each step's page is. A page that isn't in this build yet (`BUILT_PAGES`) is never a link, so nothing on My Brand Book
// leads to a page that doesn't exist. Pure.
import { BRAND_ROUTES } from './routes';
import { type BrandStage, isBrandStage, stageRank } from './stages';
import { type BrandProfile, hasCurrentConsent } from './start';

/** The brand pages later tasks build: the interview and the analyses (#542), the book (#543) and the coach (#546). */
export type LaterPage = 'interview' | 'analyses' | 'book' | 'coach';

/**
 * Which of the later brand pages this build has. Each task turns its own on in the pull request that adds its page;
 * until then My Brand Book shows its step and tab without a link, as *Soon*.
 */
export const BUILT_PAGES: Readonly<Record<LaterPage, boolean>> = {
  interview: true,
  analyses: true,
  book: true,
  coach: true,
};

/** The journey's steps, in order. */
export const JOURNEY_STEP_IDS = ['start', 'tests', 'interview', 'analyses', 'book'] as const;

/** One step of the journey. */
export type JourneyStepId = (typeof JOURNEY_STEP_IDS)[number];

/** Where a person is with a step: done, the one to do now, or one after it. */
export type StepStatus = 'done' | 'current' | 'upcoming';

/** One step as My Brand Book shows it. */
export interface JourneyStep {
  readonly id: JourneyStepId;
  readonly title: string;
  /** One sentence: what the step is. */
  readonly summary: string;
  readonly status: StepStatus;
  /** Its page while the step is done or current and the page is in this build; otherwise null, never a dead link. */
  readonly href: string | null;
  /** Whether its page is in this build. */
  readonly built: boolean;
}

/** The one thing to do next: the button's words, where it goes, and a sentence on what happens there. */
export interface NextStep {
  readonly step: JourneyStepId;
  readonly label: string;
  /** Null while the step's page isn't in this build: My Brand Book says it opens soon instead of linking. */
  readonly href: string | null;
  readonly note: string;
}

/** A person's journey: their stage, each step, and the next one. */
export interface Journey {
  /** The stage the database keeps; `signed_up` for a person without a profile. */
  readonly stage: BrandStage;
  /** Whether they gave their goal and consent at least once (stage `started` or later). */
  readonly started: boolean;
  /** Whether their brand book is ready (stage `book_ready` or later): every step is done. */
  readonly complete: boolean;
  readonly steps: readonly JourneyStep[];
  readonly next: NextStep;
}

interface StepDefinition {
  readonly id: JourneyStepId;
  readonly title: string;
  readonly summary: string;
  readonly path: string;
  /** The later page the step needs, or null for a page every build has. */
  readonly page: LaterPage | null;
  /** The stage that finishes it, or null for the start, which the current consent finishes. */
  readonly doneAt: BrandStage | null;
}

const STEPS: readonly StepDefinition[] = [
  {
    id: 'start',
    title: 'Your goal and consent',
    summary: 'What you want from your brand, what you do, and how your answers are used.',
    path: BRAND_ROUTES.start,
    page: null,
    doneAt: null,
  },
  {
    id: 'tests',
    title: 'Four short tests',
    summary: 'Your archetypes, personality, values and work: about 25 minutes, each answer saved as you give it.',
    path: BRAND_ROUTES.tests,
    page: null,
    doneAt: 'tested',
  },
  {
    id: 'interview',
    title: 'A short interview',
    summary: 'Five to eight follow-up questions from Xomoni’s brand AI, about your answers.',
    path: BRAND_ROUTES.interview,
    page: 'interview',
    doneAt: 'interviewed',
  },
  {
    id: 'analyses',
    title: 'Three analyses',
    summary: 'Your archetype, personality and professional analyses, each a page or two.',
    path: BRAND_ROUTES.analyses,
    page: 'analyses',
    doneAt: 'analysed',
  },
  {
    id: 'book',
    title: 'Your brand book',
    summary: 'Twenty sections written for you, yours to edit, keep in versions and print.',
    path: BRAND_ROUTES.book,
    page: 'book',
    doneAt: 'book_ready',
  },
];

/** The button and its sentence for the step to do now. */
function nextFor(id: JourneyStepId, profile: BrandProfile | null, stage: BrandStage): Omit<NextStep, 'href'> {
  switch (id) {
    case 'start':
      return profile?.consentAt
        ? {
            step: id,
            label: 'Review and agree again',
            note: 'How your brand data is used has changed. Read it and agree again to go on with your tests.',
          }
        : {
            step: id,
            label: 'Start your brand book',
            note: 'Tell us what you want from your brand and agree to how your answers are used. The tests come next.',
          };
    case 'tests':
      return stage === 'testing'
        ? { step: id, label: 'Continue your tests', note: 'Pick up where you stopped: every answer you gave is saved.' }
        : { step: id, label: 'Take your tests', note: 'Four short tests, about 25 minutes in all. Stop at any time.' };
    case 'interview':
      return {
        step: id,
        label: 'Start your interview',
        note: 'Your tests are done. Xomoni’s brand AI asks a few follow-up questions about your answers.',
      };
    case 'analyses':
      return {
        step: id,
        label: 'See your analyses',
        note: 'Your archetype, personality and professional analyses, made from your tests and your interview.',
      };
    case 'book':
      return {
        step: id,
        label: 'Make your brand book',
        note: 'Xomoni’s brand AI writes your brand book one section at a time.',
      };
  }
}

/**
 * The journey of `profile` (null for a person who never started), with `built` saying which later pages exist. A step
 * is done once the stage reaches the one that finishes it; the start is done only with the current consent, so a person
 * asked to agree again sees it as the step to do now. The first step not done is the current one, and every step after
 * it is upcoming. Once the book is ready, every step is done and the next step opens the book.
 */
export function journey(
  profile: BrandProfile | null,
  built: Readonly<Record<LaterPage, boolean>> = BUILT_PAGES,
): Journey {
  const stage: BrandStage = profile && isBrandStage(profile.stage) ? profile.stage : 'signed_up';
  const done = (step: StepDefinition) =>
    step.doneAt === null ? hasCurrentConsent(profile) : stageRank(stage) >= stageRank(step.doneAt);
  const currentIndex = STEPS.findIndex((step) => !done(step));
  const steps = STEPS.map((step, index): JourneyStep => {
    const status: StepStatus = done(step) ? 'done' : index === currentIndex ? 'current' : 'upcoming';
    const isBuilt = step.page === null || built[step.page];
    return {
      id: step.id,
      title: step.title,
      summary: step.summary,
      status,
      href: isBuilt && status !== 'upcoming' ? step.path : null,
      built: isBuilt,
    };
  });
  const current = steps.find((step) => step.status === 'current');
  const next: NextStep = current
    ? { ...nextFor(current.id, profile, stage), href: current.href }
    : {
        step: 'book',
        label: 'Open your brand book',
        note: 'Your brand book is ready. Read it, edit it and keep its versions.',
        href: steps.find((step) => step.id === 'book')?.href ?? null,
      };
  return {
    stage,
    started: stageRank(stage) >= stageRank('started'),
    complete: current === undefined,
    steps,
    next,
  };
}

/** A place of the person's brand (#565): a tab of its pages, and an entry of the menu's *My brand* group. */
export type BrandTabId = 'roadmap' | 'book' | 'tests' | 'analyses' | 'coach';

/** One place: its words, and its page, or null while the page isn't in this build. */
export interface BrandTab {
  readonly id: BrandTabId;
  readonly label: string;
  readonly href: string | null;
}

/**
 * The person's brand's places, in order (#565): the roadmap, home, then the brand book, the tests, the analyses and
 * the brand coach. The menu's *My brand* group lists them, and a brand page shows them as tabs on a phone.
 */
export function brandTabs(built: Readonly<Record<LaterPage, boolean>> = BUILT_PAGES): readonly BrandTab[] {
  return [
    { id: 'roadmap', label: 'Roadmap', href: BRAND_ROUTES.root },
    { id: 'book', label: 'Brand book', href: built.book ? BRAND_ROUTES.book : null },
    { id: 'tests', label: 'Tests', href: BRAND_ROUTES.tests },
    { id: 'analyses', label: 'Analyses', href: built.analyses ? BRAND_ROUTES.analyses : null },
    { id: 'coach', label: 'Coach', href: built.coach ? BRAND_ROUTES.coach : null },
  ];
}

/** What the dashboard's Overview shows of the brand book: whether the person started, and their next step. */
export interface BrandCard {
  readonly started: boolean;
  readonly next: NextStep;
}

/** The dashboard's card for `journey`, or null once the brand book is ready, when the menu's entry is enough. */
export function brandCard(of: Journey): BrandCard | null {
  return of.complete ? null : { started: of.started, next: of.next };
}
