// Your brand roadmap (#565): the home of xomoni.com while the brand book is on. Eight steps, from the goal and consent
// to the brand book and what it gives, then what comes next, each with what it gives the person, how long it takes and
// where they are with it, read from the journey (`journey.ts`), their tests, their analyses and their book. The visual
// identity and the 90-day plan are milestones inside the book: what the book will give until it is ready, then links to
// its sections. Content help on LinkedIn and X is said honestly to be not open yet. While `BRAND_TESTS_V2` is on, step
// 2 is the five tests (#635), each with its level and progress, its test page (#617) and its results (#621), and the
// four first tests a person began before the switch follow as their earlier tests, results kept; while it is `sample`,
// step 2 stays the four and points to the five's sample. Pure.
import { ANALYSIS_KINDS, ANALYSIS_NAMES, type AnalysisKind, type AnalysisSummary } from './analyses';
import {
  type FiveTestRead,
  type RoadmapSampleV2,
  type RoadmapTestV2,
  type TestsV2Switch,
  fiveTestsTime,
  roadmapSampleV2,
  roadmapTestsV2,
} from './five-tests';
import type { TestCard } from './history';
import { ARCHETYPES_KEY, INSTRUMENT_KEYS, type InstrumentKey } from './instrument';
import type { Journey, NextStep } from './journey';
import { BRAND_ROUTES, analysisPath, bookSectionPath, resultsPath, testPath } from './routes';
import type { TestSession } from './session';

/** The roadmap's steps, in order: the journey's five, the book's two milestones, and what comes next. */
export const ROADMAP_STEP_IDS = [
  'start',
  'tests',
  'interview',
  'analyses',
  'book',
  'visual',
  'plan',
  'content',
] as const;

/** One step of the roadmap. */
export type RoadmapStepId = (typeof ROADMAP_STEP_IDS)[number];

/**
 * Where a person is with a step: done, the one to do now, one after it, or (content help, step 8) not open in Xomoni
 * yet. Only an open step is ever *now* or *next*.
 */
export type RoadmapStatus = 'done' | 'now' | 'next' | 'not_open';

/** Each status in the person's words, as the step's badge says it. */
export const ROADMAP_STATUS_LABELS: Readonly<Record<RoadmapStatus, string>> = {
  done: 'Done',
  now: 'Now',
  next: 'Next',
  not_open: 'Not open yet',
};

/** The book's sections the two milestones live in (`book.ts`): the visual direction and the 90-day plan. */
export const MILESTONE_SECTIONS = { visual: 'visual', plan: 'plan-90' } as const;

/** A link a step offers besides the page its title leads to, such as a milestone's section of the book. */
export interface RoadmapLink {
  readonly label: string;
  readonly href: string;
}

/** One of the four tests as a sub-step of step 2: its state, and what the person can do with it from here. */
export interface RoadmapTest {
  readonly key: InstrumentKey;
  readonly name: string;
  readonly state: 'not_started' | 'in_progress' | 'done';
  /** How far the take in progress is, while there is one. */
  readonly progress: { readonly answered: number; readonly total: number } | null;
  /** When it was last finished (ISO 8601), once it was. */
  readonly doneAt: string | null;
  /** The latest result's page, once finished. */
  readonly results: string | null;
  /** The take in progress, to pick up where it stopped. */
  readonly resume: string | null;
  /** Whether *Retake* is offered: finished, nothing in progress, and the current consent given. */
  readonly retake: boolean;
  /** How many items the test has, as the active version gives it; null when the test couldn't be read. */
  readonly items: number | null;
  /** Its kind: statements to rate (`likert`) or questions; null when the test couldn't be read. */
  readonly kind: 'likert' | 'questionnaire' | null;
}

/** One of the three analyses as a sub-step of step 4: made or not, and its page. */
export interface RoadmapAnalysis {
  readonly kind: AnalysisKind;
  readonly name: string;
  /** The latest of its kind, once made; null before. */
  readonly href: string | null;
}

/** One step as the roadmap shows it. */
export interface RoadmapStep {
  readonly id: RoadmapStepId;
  /** Its number, 1 to 8. */
  readonly number: number;
  readonly title: string;
  /** What the step gives the person, in one or two sentences. */
  readonly gives: string;
  /** How long it takes, in words; null for what comes next, which isn't open to take. */
  readonly time: string | null;
  readonly status: RoadmapStatus;
  /** The page its title leads to: its own while done or now (never a page this build lacks), else null. */
  readonly href: string | null;
  /** More links, such as a milestone's section of the book once it is ready. */
  readonly links: readonly RoadmapLink[];
  /**
   * Step 2's four tests, each a sub-step; null on every other step, on the five tests (#635), or when the tests
   * couldn't be read.
   */
  readonly tests: readonly RoadmapTest[] | null;
  /** Step 2's five tests while they are on (#635); null on every other step, on the four, or when unreadable. */
  readonly testsV2: readonly RoadmapTestV2[] | null;
  /**
   * On the five tests, the four first tests the person began before the switch, each with its result or the take in
   * progress, never a retake (#635); null on every other step, on the four, or when they began none.
   */
  readonly earlierTests: readonly RoadmapTest[] | null;
  /** While the five tests' switch is `sample`, step 2's pointer to their sample (#635); null otherwise. */
  readonly sampleV2: RoadmapSampleV2 | null;
  /** Step 4's three analyses; null on every other step, or when they couldn't be read. */
  readonly analyses: readonly RoadmapAnalysis[] | null;
  /** A milestone inside the brand book (steps 6 and 7), not a step of its own to take. */
  readonly milestone: boolean;
}

/** An archetype as the person's test result names it. */
export interface Archetype {
  readonly name: string;
  readonly description: string;
}

/**
 * The brand at a glance, once the book is ready: what exists today, until the glance card (#566) takes this place. The
 * primary archetype from the archetype test's latest result, which the archetype analysis is built from, the archetype
 * analysis itself, and the book's visual direction and 90-day plan.
 */
export interface BrandGlance {
  /** Null when the archetype test's result couldn't be read or has no primary. */
  readonly primary: Archetype | null;
  /** The latest archetype analysis's page, or null when there is none to show. */
  readonly archetypeAnalysis: string | null;
  readonly visual: string;
  readonly plan: string;
  readonly book: string;
}

/** The person's roadmap: every step, the one button for the step to do now, and the glance once the book is ready. */
export interface Roadmap {
  /** Which tests step 2 is: the four first tests, or the five while they are on (#635). */
  readonly testSet: 'four' | 'five';
  /** Whether they gave their goal and consent at least once. */
  readonly started: boolean;
  /** Whether the brand book is ready: every step but what comes next is done. */
  readonly complete: boolean;
  readonly steps: readonly RoadmapStep[];
  /** The step to do now and its one primary button; once the book is ready, *Open your brand book*. */
  readonly now: NextStep;
  /** The number of the step to do now, 1 to 5, or null once the book is ready. */
  readonly nowNumber: number | null;
  readonly glance: BrandGlance | null;
}

/** What the roadmap reads besides the journey. Each is null when it couldn't be read: the roadmap leaves it out. */
export interface RoadmapInputs {
  readonly cards: readonly TestCard[] | null;
  /** The five tests with the person's takes, read while they are on (#635); null otherwise or when unreadable. */
  readonly testsV2?: readonly FiveTestRead[] | null;
  /** The five tests' switch (#635); off when not given. */
  readonly testsSwitch?: TestsV2Switch;
  readonly analyses: readonly AnalysisSummary[] | null;
  /** The primary archetype from the archetype test's latest result, read once the book is ready. */
  readonly primary: Archetype | null;
}

/** The four tests' names on the roadmap, by key: short, and the same whatever the tests' own titles. */
export const ROADMAP_TEST_NAMES: Readonly<Record<InstrumentKey, string>> = {
  archetypes: 'Archetypes',
  'big-five': 'Personality (Big Five)',
  values: 'Values',
  professional: 'Professional',
};

interface StepCopy {
  readonly title: string;
  readonly gives: string;
  readonly time: string | null;
}

/** Each step's words. What the book gives (steps 6 and 7) is said as what it will give until the book is ready. */
export const ROADMAP_COPY: Readonly<Record<RoadmapStepId, StepCopy>> = {
  start: {
    title: 'Your goal and consent',
    gives: 'Say what you want your brand to do for you and what you do, and agree to how your answers are used.',
    time: 'About 2 minutes',
  },
  tests: {
    title: 'Four tests',
    gives:
      'Your archetypes, your personality, your values and how you work: what your brand is built on. Each answer is saved as you give it, and you can retake any test.',
    time: 'About 25 minutes in all',
  },
  interview: {
    title: 'The interview with the brand AI',
    gives:
      'Five to eight follow-up questions from Xomoni’s brand AI, written for you from your tests, to fill the gaps in your own words.',
    time: 'About 10 minutes',
  },
  analyses: {
    title: 'Your analyses',
    gives:
      'Your archetype, personality and professional analyses, each a page or two, made from your tests and your interview.',
    time: 'Up to a minute each to make',
  },
  book: {
    title: 'Your 20-section brand book',
    gives:
      'Your story, positioning, audience, voice, bios and more, written for you one section at a time. Yours to edit, keep in versions and print.',
    time: 'A few minutes to make',
  },
  visual: {
    title: 'Your visual identity: colour palette and fonts',
    gives: 'The colours and type that fit your brand, in your book’s Visual direction section.',
    time: 'Part of your brand book',
  },
  plan: {
    title: 'Your goals and 90-day plan',
    gives:
      'What your brand should do for you, and your first 90 days step by step, in your book’s 90-day starter plan.',
    time: 'Part of your brand book',
  },
  content: {
    title: 'Coming next: content help on LinkedIn and X',
    gives:
      'Help writing posts in your own voice, from your brand book. It isn’t open yet. Today, X in My Channels, in the menu, helps you look after your X account.',
    time: null,
  },
};

/**
 * Step 2's words on the five tests (#635), with how long their basic levels take from the tests' own minutes when they
 * could be read.
 */
export function fiveTestsCopy(reads: readonly FiveTestRead[] | null | undefined): StepCopy {
  return {
    title: 'Five tests',
    gives:
      'Your personality, your values and why, your strengths and career, your archetype and shadow, and how others see your brand: what your brand is built on. Each has a free basic level, and an advanced level that goes deeper. Each answer is saved as you give it.',
    time: fiveTestsTime(reads ? reads.map((read) => read.listing) : null),
  };
}

/** Each milestone's link once the book is ready. */
const MILESTONE_LINKS: Readonly<Record<'visual' | 'plan', string>> = {
  visual: 'See your visual identity',
  plan: 'See your 90-day plan',
};

/** A step without tests: every step but step 2. */
const NO_TESTS = { tests: null, testsV2: null, earlierTests: null, sampleV2: null } as const;

const STATUS_OF: Readonly<Record<'done' | 'current' | 'upcoming', RoadmapStatus>> = {
  done: 'done',
  current: 'now',
  upcoming: 'next',
};

/** Step 2's sub-steps from the test cards, one per test in the order they are taken; `consent` allows *Retake*. */
export function roadmapTests(cards: readonly TestCard[], consent: boolean): RoadmapTest[] {
  return INSTRUMENT_KEYS.map((key) => {
    const card = cards.find((one) => one.instrument.key === key);
    const open = card?.open ?? null;
    const latest = card?.latest ?? null;
    const state: RoadmapTest['state'] = open ? 'in_progress' : latest ? 'done' : 'not_started';
    return {
      key,
      name: ROADMAP_TEST_NAMES[key],
      state,
      progress: open?.progress ? { answered: open.progress.answered, total: open.progress.total } : null,
      doneAt: latest?.completedAt ?? null,
      results: latest ? resultsPath(latest.id) : null,
      resume: open ? testPath(open.id) : null,
      retake: state === 'done' && consent,
      items: card?.instrument.items ?? null,
      kind: card?.instrument.kind ?? null,
    };
  });
}

/**
 * The four first tests a person began before the five (#635): each one begun or finished, with its result and the take
 * in progress, never a retake, as the five take their place. Null when they began none.
 */
export function earlierTests(cards: readonly TestCard[]): RoadmapTest[] | null {
  const begun = roadmapTests(cards, false).filter((test) => test.state !== 'not_started');
  return begun.length > 0 ? begun : null;
}

/** Step 4's sub-steps: each analysis with its latest page, once made. */
export function roadmapAnalyses(analyses: readonly AnalysisSummary[]): RoadmapAnalysis[] {
  return ANALYSIS_KINDS.map((kind) => {
    const latest = analyses
      .filter((analysis) => analysis.kind === kind)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return { kind, name: ANALYSIS_NAMES[kind], href: latest ? analysisPath(latest.id) : null };
  });
}

/**
 * The primary archetype of a finished take of the archetype test: the dimension its scores name, with its name and
 * description from the test as taken. Null for another test, a take not finished, or a primary the test doesn't have.
 */
export function primaryArchetype(session: TestSession | null): Archetype | null {
  if (!session || session.instrument.key !== ARCHETYPES_KEY || session.instrument.kind !== 'likert') return null;
  const scores = session.scores;
  const key = scores && 'primary' in scores ? scores.primary : undefined;
  const dimension = session.instrument.dimensions.find((one) => one.key === key);
  return dimension ? { name: dimension.name, description: dimension.description } : null;
}

/** The latest finished take of the archetype test among the cards, whose result names the primary archetype. */
export function latestArchetypeTake(cards: readonly TestCard[] | null): string | null {
  return cards?.find((card) => card.instrument.key === ARCHETYPES_KEY)?.latest?.id ?? null;
}

/**
 * The roadmap of `journey`, with what else was read (`inputs`). The first five steps are the journey's, done, now or
 * next. The two milestones are done once the book is ready, and next before. What comes next is not open. The one
 * button is the journey's next step; once the book is ready, it opens the book, and the glance shows.
 */
export function roadmap(of: Journey, inputs: RoadmapInputs): Roadmap {
  const consent = of.steps.find((step) => step.id === 'start')?.status === 'done';
  const bookReady = of.complete;
  const five = of.testSet === 'five';
  const journeySteps: RoadmapStep[] = of.steps.map((step, index) => {
    const isTests = step.id === 'tests';
    return {
      id: step.id,
      number: index + 1,
      ...(isTests && five ? fiveTestsCopy(inputs.testsV2) : ROADMAP_COPY[step.id]),
      // A step whose page this build lacks is never presented as open (`BUILT_PAGES`).
      status: !step.built && step.status === 'upcoming' ? 'not_open' : STATUS_OF[step.status],
      href: step.href,
      links: [],
      tests: isTests && !five && inputs.cards ? roadmapTests(inputs.cards, consent) : null,
      testsV2: isTests && five && inputs.testsV2 ? roadmapTestsV2(inputs.testsV2) : null,
      earlierTests: isTests && five && inputs.cards ? earlierTests(inputs.cards) : null,
      sampleV2: isTests && !five && inputs.testsSwitch === 'sample' ? roadmapSampleV2() : null,
      analyses: step.id === 'analyses' && inputs.analyses ? roadmapAnalyses(inputs.analyses) : null,
      milestone: false,
    };
  });
  const milestone = (id: 'visual' | 'plan', number: number): RoadmapStep => {
    const href = bookSectionPath(MILESTONE_SECTIONS[id]);
    return {
      id,
      number,
      ...ROADMAP_COPY[id],
      status: bookReady ? 'done' : 'next',
      href: bookReady ? href : null,
      links: bookReady ? [{ label: MILESTONE_LINKS[id], href }] : [],
      ...NO_TESTS,
      analyses: null,
      milestone: true,
    };
  };
  const steps: RoadmapStep[] = [
    ...journeySteps,
    milestone('visual', journeySteps.length + 1),
    milestone('plan', journeySteps.length + 2),
    {
      id: 'content',
      number: journeySteps.length + 3,
      ...ROADMAP_COPY.content,
      status: 'not_open',
      href: null,
      links: [],
      ...NO_TESTS,
      analyses: null,
      milestone: false,
    },
  ];
  const nowStep = steps.find((step) => step.status === 'now');
  return {
    testSet: of.testSet,
    started: of.started,
    complete: bookReady,
    steps,
    now: of.next,
    nowNumber: nowStep?.number ?? null,
    glance: bookReady ? glanceOf(inputs) : null,
  };
}

/** What the glance shows today (#565), from what the person has. */
function glanceOf(inputs: RoadmapInputs): BrandGlance {
  const archetype = inputs.analyses ? roadmapAnalyses(inputs.analyses).find((a) => a.kind === 'archetype') : null;
  return {
    primary: inputs.primary,
    archetypeAnalysis: archetype?.href ?? null,
    visual: bookSectionPath(MILESTONE_SECTIONS.visual),
    plan: bookSectionPath(MILESTONE_SECTIONS.plan),
    book: BRAND_ROUTES.book,
  };
}
