// Your brand book before it can be written (#760): the book as an empty book. The steps that fill it are the journey's
// own (goal and consent, the tests, the interview, the analyses, then writing it), each done, current or waiting. The
// twenty sections are listed in the book's order, each ready once the step it waits for is done. Which step a section
// waits for is a way of showing the book, not how it is written: every section is still written in one go, once the
// four steps are done, from everything the person gave (`book-generation.ts`). Pure.
import { BOOK_SECTIONS, type BookSectionKey } from './book';
import { TEST_KEYS } from './instrument-v2';
import type { Journey, JourneyStepId, StepStatus } from './journey';

/** A step that gives the book what it is written from: every journey step but writing the book itself. */
export type InputStepId = Exclude<JourneyStepId, 'book'>;

/**
 * The step each section waits for (the founder's display mapping of 2026-12-18): the goal and consent give the cover
 * and the story, the tests the archetypes, personality, values and strengths, the interview who the person serves and
 * how they stand apart, and the analyses everything that puts it together.
 */
export const SECTION_STEPS: Readonly<Record<BookSectionKey, InputStepId>> = {
  cover: 'start',
  'at-a-glance': 'analyses',
  story: 'start',
  'primary-archetype': 'tests',
  'secondary-archetype': 'tests',
  personality: 'tests',
  values: 'tests',
  strengths: 'tests',
  'identity-prism': 'interview',
  audience: 'interview',
  positioning: 'interview',
  'promise-proof': 'interview',
  pillars: 'analyses',
  voice: 'analyses',
  messages: 'analyses',
  bios: 'analyses',
  visual: 'analyses',
  channels: 'analyses',
  'plan-90': 'analyses',
  guardrails: 'analyses',
};

/** Each step's name on the page: the menu's names where the step has a place of its own. */
export const OUTLINE_STEP_NAMES: Readonly<Record<JourneyStepId, string>> = {
  start: 'Goal and consent',
  tests: 'Discovery',
  interview: 'Interview',
  analyses: 'Analysis',
  book: 'Write your book',
};

/** A step's short name, on the mark of a section that waits for it: *Needs Discovery*. */
export const OUTLINE_STEP_SHORT: Readonly<Record<InputStepId, string>> = {
  start: 'Goal',
  tests: 'Discovery',
  interview: 'Interview',
  analyses: 'Analysis',
};

/** What each step is, in a sentence; the tests' depends on which tests step 2 is. */
function summaryOf(id: JourneyStepId, five: boolean): string {
  switch (id) {
    case 'start':
      return 'What you want from your brand, and how your answers are used.';
    case 'tests':
      return five
        ? 'Five tests: your personality, values, strengths, archetype and how others see you.'
        : 'Four short tests: your archetypes, personality, values and work.';
    case 'interview':
      return 'A few follow-up questions from Xomoni’s brand AI, about your answers.';
    case 'analyses':
      return 'Your archetype, personality and professional analyses.';
    case 'book':
      return 'Xomoni’s brand AI writes all twenty sections for you.';
  }
}

/** One step of the outline. */
export interface OutlineStep {
  readonly id: JourneyStepId;
  readonly name: string;
  readonly summary: string;
  readonly status: StepStatus;
  /** Where the step is: done, *Next*, how far the five tests are, or *Waiting*. */
  readonly state: string;
  /** How many sections the step makes ready; writing the book writes all twenty. */
  readonly fills: number;
  /** The way on, only on the current step and only while its page is in this build. */
  readonly action: { readonly label: string; readonly href: string } | null;
}

/** One section of the book as the outline lists it. */
export interface OutlineSection {
  readonly key: BookSectionKey;
  /** Its place in the book, from 1. */
  readonly number: number;
  readonly title: string;
  /** Whether the step it waits for is done. */
  readonly ready: boolean;
  readonly waitsFor: InputStepId;
  /** Whether the step it waits for is the current one: the next to become ready. */
  readonly next: boolean;
}

/** The book before it is written: its steps, its sections, and how many of them are ready. */
export interface BookOutline {
  readonly steps: readonly OutlineStep[];
  readonly sections: readonly OutlineSection[];
  readonly ready: number;
  readonly total: number;
}

/** How many sections wait for `step`, or all of them for writing the book. */
function fillsOf(step: JourneyStepId): number {
  if (step === 'book') return BOOK_SECTIONS.length;
  return BOOK_SECTIONS.filter((section) => SECTION_STEPS[section.key] === step).length;
}

/** What a step's line says of where it is; on the five tests, the current step counts the finished ones. */
function stateOf(status: StepStatus, id: JourneyStepId, testsFinished: number | null): string {
  if (status === 'done') return 'Done';
  if (status === 'upcoming') return 'Waiting';
  if (id === 'tests' && testsFinished !== null && testsFinished > 0)
    return `${String(testsFinished)} of ${String(TEST_KEYS.length)} tests finished`;
  return 'Next';
}

/**
 * The outline of the book for `of`, the person's journey. `testsFinished` is how many of the five tests have a finished
 * level while the five are on and not all done, or null: the tests' step then says only *Next*.
 */
export function bookOutline(of: Journey, testsFinished: number | null = null): BookOutline {
  const five = of.testSet === 'five';
  const status = new Map(of.steps.map((step) => [step.id, step.status]));
  const steps = of.steps.map((step): OutlineStep => {
    const action =
      step.status === 'current' && step.href !== null && of.next.step === step.id
        ? { label: of.next.label, href: step.href }
        : null;
    return {
      id: step.id,
      name: OUTLINE_STEP_NAMES[step.id],
      summary: summaryOf(step.id, five),
      status: step.status,
      state: stateOf(step.status, step.id, five ? testsFinished : null),
      fills: fillsOf(step.id),
      action,
    };
  });
  const sections = BOOK_SECTIONS.map((section, index): OutlineSection => {
    const waitsFor = SECTION_STEPS[section.key];
    return {
      key: section.key,
      number: index + 1,
      title: section.title,
      ready: status.get(waitsFor) === 'done',
      waitsFor,
      next: status.get(waitsFor) === 'current',
    };
  });
  return {
    steps,
    sections,
    ready: sections.filter((section) => section.ready).length,
    total: sections.length,
  };
}
