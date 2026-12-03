// What the home page says Xomoni is (#548, the founder's direction of 2026-12-02): *Your Brand Management System*, a
// service that designs a person's brand with them, gives them their brand book, and helps them live it on LinkedIn and
// X. It tells the service in four steps, each with where it stands. A step that comes with the brand book is open only
// while its switch (`BRAND_BOOK`) is on, and *opening soon* while it is off; one that comes after it is *coming next*
// either way, so the page never shows as open what isn't. Pure: the words and the rules, no React.

/** The product's title, under the name *Xomoni*, decided on 2026-11-29. */
export const PRODUCT_TITLE = 'Your Brand Management System';

/** When a part of the service opens: with the brand book, behind its switch, or after it. */
export type Opens = 'with-brand-book' | 'later';

/** Where a part of the service stands today: open, opening with the brand book, or coming after it. */
export type ServiceStatus = 'open' | 'soon' | 'next';

/** Each status as its chip says it. */
export const SERVICE_STATUS_LABEL: Readonly<Record<ServiceStatus, string>> = {
  open: 'Available now',
  soon: 'Opening soon',
  next: 'Coming next',
};

/** Where a part that opens `opens` stands, with the brand book's switch on or off. */
export function statusOf(opens: Opens, brandBookOn: boolean): ServiceStatus {
  if (opens === 'later') return 'next';
  return brandBookOn ? 'open' : 'soon';
}

/** A part of a step that opens on its own terms, such as the coach within *Grow*: its words once open, and before. */
export interface StepPart {
  opens: Opens;
  open: string;
  notYet: string;
}

/** One step of the service, in the order the home page tells them. */
export interface ServiceStep {
  /** A stable key for the page, never shown. */
  id: string;
  title: string;
  /** What the step does for the person. Never says it is available: the step's chip does. */
  body: string;
  opens: Opens;
  part?: StepPart;
}

/** The four steps, from who the person is to what they post. */
export const SERVICE_STEPS: readonly ServiceStep[] = [
  {
    id: 'discover',
    title: 'Discover',
    body: 'Four short tests, about 25 minutes and saved as you go, then an interview with Xomoni’s brand AI: your archetypes, personality, values and expertise.',
    opens: 'with-brand-book',
  },
  {
    id: 'design',
    title: 'Design',
    body: 'Your archetype, personality and professional analyses, then your positioning, promise, voice and story in a professional 20-section brand book you can edit.',
    opens: 'with-brand-book',
  },
  {
    id: 'plan',
    title: 'Plan',
    body: 'Content pillars, key messages, bios and a 90-day starter plan, in the same book. Keep its versions and download it as a PDF.',
    opens: 'with-brand-book',
  },
  {
    id: 'grow',
    title: 'Grow',
    body: 'Step-by-step help to create content in line with your brand book on LinkedIn and X. Nothing is posted without your approval.',
    opens: 'later',
    part: {
      opens: 'with-brand-book',
      open: 'The brand coach is available now: it answers questions about your brand, and nothing else.',
      notYet: 'The brand coach opens with your brand book.',
    },
  },
];

/** A step's part in the words for where it stands: its own words once open, else what it waits for. */
export function partText(part: StepPart, brandBookOn: boolean): string {
  return statusOf(part.opens, brandBookOn) === 'open' ? part.open : part.notYet;
}

/**
 * The home page's description, for search results and link previews: brand first, with no claim the switch doesn't
 * make true. Under 160 characters, so search engines show it whole.
 */
export function homeDescription(brandBookOn: boolean): string {
  return brandBookOn
    ? 'Design your personal brand with Xomoni: four short tests and an interview, then a 20-section brand book you can edit and download.'
    : 'Xomoni designs your personal brand with you and helps you live it on LinkedIn and X. Your brand book opens soon; the X tools work today.';
}
