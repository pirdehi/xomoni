// What the home page says Xomoni is (#548, the founder's direction of 2026-12-02): *Your Brand Management System*, a
// service that designs a person's brand with them, gives them their brand book, and helps them live it on LinkedIn and
// X. It tells the service in four steps, each with where it stands. A step that comes with the brand book is open only
// while its switch (`BRAND_BOOK`) is on, and *opening soon* while it is off; one that comes after it is *coming next*
// either way; the footprint tools work on X today. The page never shows as open what isn't. Pure: the words and the
// rules, no React.

/** The product's title, under the name *Xomoni*, decided on 2026-11-29. */
export const PRODUCT_TITLE = 'Your Brand Management System';

/**
 * When a part of the service opens: with the brand book, behind its switch; with the five tests (Discovery, #688),
 * behind the brand book's switch and their own (`BRAND_TESTS_V2=on`); after it; or already, on X, through the
 * extension (the footprint tools, which work today whatever the switch says).
 */
export type Opens = 'with-brand-book' | 'with-five-tests' | 'later' | 'x-today';

/** Where a part of the service stands today: open, opening with the brand book, coming after it, or working on X. */
export type ServiceStatus = 'open' | 'soon' | 'next' | 'x-today';

/** Each status as its chip says it. */
export const SERVICE_STATUS_LABEL: Readonly<Record<ServiceStatus, string>> = {
  open: 'Available now',
  soon: 'Opening soon',
  next: 'Coming next',
  'x-today': 'Available on X today',
};

/**
 * Where a part that opens `opens` stands, with the brand book's switch on or off, and the five tests' (`fiveTestsOn`,
 * off unless given): a part that opens with the five tests is open only while both are on, so a page never offers
 * them while the brand book still runs on the four first tests (#688).
 */
export function statusOf(opens: Opens, brandBookOn: boolean, fiveTestsOn = false): ServiceStatus {
  if (opens === 'later') return 'next';
  if (opens === 'x-today') return 'x-today';
  if (opens === 'with-five-tests') return brandBookOn && fiveTestsOn ? 'open' : 'soon';
  return brandBookOn ? 'open' : 'soon';
}

/** A part of a step that opens on its own terms, such as the coach within the rhythm: its words once open, and before. */
export interface StepPart {
  opens: Opens;
  open: string;
  notYet: string;
}

/** One step of the service, in the order the home page tells them. */
export interface ServiceStep {
  /** A stable key for the page, never shown: the chapter it leads to has the same id's section. */
  id: 'brand-book' | 'strategy' | 'rhythm' | 'footprint';
  title: string;
  /** What the step does for the person. Never says it is available: the step's chip does. */
  body: string;
  opens: Opens;
  part?: StepPart;
}

/**
 * The four steps (the founder's story of 2026-12-05): the brand book first, then the content strategy written from
 * it, then what to share and when, while the person's past on X is brought in line with who they are now. The
 * strategy's pillars, messages, bios and 90-day plan are sections of the brand book, so they open with it; the weekly
 * rhythm comes after it; the footprint tools are the extension's, on X today.
 */
export const SERVICE_STEPS: readonly ServiceStep[] = [
  {
    id: 'brand-book',
    title: 'Your brand book',
    body: 'Who you are, written down: your archetype, purpose, values, voice and story, in 20 sections you can edit.',
    opens: 'with-brand-book',
  },
  {
    id: 'strategy',
    title: 'Your plan',
    body: 'What you stand for, turned into what you say: content pillars, key messages, bios and a 90-day starter plan.',
    opens: 'with-brand-book',
  },
  {
    id: 'rhythm',
    title: 'Your publishing rhythm',
    body: 'What to share, where and when, week by week on LinkedIn and X. Nothing is posted without your approval.',
    opens: 'later',
    part: {
      opens: 'with-brand-book',
      open: 'The brand coach is available now: it answers questions about your brand, and nothing else.',
      notYet: 'The brand coach opens with your brand book.',
    },
  },
  {
    id: 'footprint',
    title: 'Your digital footprint',
    body: 'Your past posts, replies, reposts and likes on X, brought in line with who you are now, from your own browser.',
    opens: 'x-today',
  },
];

/** The step with `id`: every id names one of `SERVICE_STEPS`, so this never fails for a known id. */
export function stepById(id: ServiceStep['id']): ServiceStep {
  const step = SERVICE_STEPS.find((s) => s.id === id);
  if (!step) throw new Error(`No step ${id}`);
  return step;
}

/** Where the four steps lead: not a step, so it has no status. */
export const STEPS_GOAL = {
  title: 'Your values, in the world',
  body: 'The value you bring, reaching the people it can help.',
} as const;

/** A step's part in the words for where it stands: its own words once open, else what it waits for. */
export function partText(part: StepPart, brandBookOn: boolean): string {
  return statusOf(part.opens, brandBookOn) === 'open' ? part.open : part.notYet;
}

/**
 * The home page's description, for search results and link previews: brand first, with no claim the switches don't
 * make true (the brand book's, and the five tests', `fiveTests`, #680). Under 160 characters, so search engines show
 * it whole.
 */
export function homeDescription(brandBookOn: boolean, fiveTests = false): string {
  if (brandBookOn && fiveTests)
    return 'Design your personal brand with Xomoni: five tests and an interview, then a 20-section brand book you can edit and download.';
  return brandBookOn
    ? 'Design your personal brand with Xomoni: four short tests and an interview, then a 20-section brand book you can edit and download.'
    : 'Xomoni designs your personal brand with you and helps you live it on LinkedIn and X. Your brand book opens soon; the X tools work today.';
}
