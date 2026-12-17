// The brand book's words on the start page, the tests and the results (#541). Plain, non-clinical: the tests give
// brand insight, never a diagnosis (ADR-0052). What is stored, who sees it, that it is never sold or shared outside
// Xomoni without a court order, and which AI processor reads the answers follow ADR-0050 and ADR-0051; the privacy policy's section on the brand book says it in full.
import { BRAND_AI_PROCESSOR } from '../domain/privacy';

/** The note on every test and result. */
export const NON_CLINICAL_NOTE = 'Brand insight, not a psychological assessment.';

/** The start page's lead. */
export const START_LEAD =
  'Tell us what you want from your brand, then agree to how your answers are used. Four short tests follow, about 25 minutes in all, each answer saved as you give it.';

/**
 * The start page's lead while the five tests are on (#617): their basic levels together and their advanced levels
 * together, from the tests' own minutes (5 + 7 + 8 + 7 + 7 and 20 + 42 + 23 + 25 + 16).
 */
export const START_LEAD_V2 =
  'Tell us what you want from your brand, then agree to how your answers are used. Five tests follow. Each has a short basic level, about 35 minutes for all five, and an advanced level that goes deeper if you like, about two hours for all five. Each answer is saved as you give it, so you can stop at any time.';

/** What the start page says to a person who already agreed to the current consent. */
export const ALREADY_STARTED =
  'You’ve already started. Change your answers here and agree again, or go on to your tests.';

/**
 * The consent's summary: what is stored, who can see it (the technical and support team), that it is never sold or
 * shared outside Xomoni unless a court order requires it, the AI processor, and deleting and downloading.
 */
export const CONSENT_POINTS: readonly string[] = [
  'Xomoni stores your goal, role and career stage, your answers to the tests and their results on its server, and later your interview, analyses and brand book.',
  'Xomoni’s technical and support team can see your answers, results, analyses and brand book, only to support you and to develop the product. Every view is logged.',
  'Xomoni never sells your brand data and never gives it to any other company, organisation or authority, for commercial or any other purpose, unless a court order legally requires it. Only the services that run Xomoni for us handle it, under contract and only to provide Xomoni: our hosting, and the AI processor below.',
  `Your answers are sent to Xomoni’s AI processor, ${BRAND_AI_PROCESSOR.name}, to make your analyses and your brand book.`,
  'You can delete all of your brand data, or download it, at any time.',
  'The tests give brand insight, not a psychological assessment. They are for people 18 or over.',
];

/** The tests' overview's lead. */
export const TESTS_LEAD =
  'Four tests, about 25 minutes in all. Each answer is saved as you give it, so you can stop and come back where you left off.';

/** The sun's words beside the next test on the overview (#690): before any test is begun, and once one is. */
export const NEXT_MARKS = { 'start-here': 'Start here', next: 'Your next test' } as const;

/** The overview before any test is begun. */
export const NO_TEST_BEGUN = 'You haven’t started a test yet. Begin with the first one; you can stop at any time.';

/** The overview when no test is available. */
export const NO_TESTS = 'The tests aren’t available right now. Come back a little later.';

/** The overview once all four are done. */
export const ALL_DONE =
  'All four tests are done. You can look at each result, or retake a test: earlier results are kept.';

/** What a retake does, in the dialog that asks first. */
export const RETAKE_EXPLAINED =
  'You’ll answer every question again from the start. Your earlier result is kept, and your new result shows how it changed.';

// My Brand Book (#544), now the brand roadmap (#565).

/** The overview for a person who hasn't started: calm, with what to expect. */
export const OVERVIEW_EMPTY =
  'You haven’t started yet. It begins with your goal and four short tests, about 25 minutes in all. Every answer is saved as you give it, so you can stop and come back.';

/** The same on the five tests (#635): before a person starts, what the journey begins with. */
export const OVERVIEW_EMPTY_FIVE =
  'You haven’t started yet. It begins with your goal and five tests, each with a free basic level. Every answer is saved as you give it, so you can stop and come back.';

/** The dashboard card's lead, for a person who never started. */
export const CARD_LEAD =
  'Four short tests and a short interview, then Xomoni’s brand AI writes your 20-section brand book. Start in a few minutes and stop at any time.';

/** The same on the five tests (#680): the journey's tests while `BRAND_TESTS_V2` is on. */
export const CARD_LEAD_FIVE =
  'Five tests, each with a free basic level, and a short interview, then Xomoni’s brand AI writes your 20-section brand book. Start in a few minutes and stop at any time.';

/** Before the dashboard card's next step, for a person on their way. */
export const CARD_NEXT = 'Your next step:';

/** A step whose page isn't open yet. */
export const STEP_SOON = 'This step opens soon. We’ll show it here as soon as it does.';

/** The extension, offered as a later, optional step. */
export const EXTENSION_OPTIONAL =
  'Optional. Xomoni’s browser extension cleans up and watches your X account. Your brand book doesn’t need it, so add it whenever you like.';

// ── Your journey (#565; Your brand roadmap until #736) ──────────────────────────────────────────────

/** The journey's title (#736, *Your brand roadmap* before): the home after sign-in while the brand book is on. */
export const ROADMAP_TITLE = 'Your journey';

/** The roadmap's lead, until the book is ready. */
export const ROADMAP_LEAD =
  'Your personal brand comes first. Here is every step, what each gives you and how long it takes. Everything you answer is saved as you go, and it ends in your 20-section brand book.';

/** The journey's lead while its map shows (#736), as the founder approved the pocket atlas: short, so the map comes first. */
export const JOURNEY_MAP_LEAD =
  'A pocket atlas of your brand: one page of the map for every stop. Yours is in the middle.';

/** The roadmap's lead once the book is ready. */
export const ROADMAP_READY_LEAD = 'Your brand book is ready. Here is your brand at a glance, and what comes next.';

/** When part of the roadmap couldn't be read: the steps still show, without the parts missing. */
export const ROADMAP_INCOMPLETE = 'Part of your journey couldn’t be loaded. Reload the page to see all of it.';

/** What comes next, once the book is ready: honest that content help isn't open, and what there is today. */
export const ROADMAP_WHAT_NEXT =
  'Content help on LinkedIn and X isn’t open yet. Until it is, ask your brand coach about your brand, and use X in My Channels to look after your X account.';

/** Over the four first tests a person began before the five (#635): their results are kept. */
export const EARLIER_TESTS_NOTE =
  'Your earlier tests, from before the five: your results are kept, and the brand AI reads them too.';

/** While the five tests show only their sample (#635): what the sample is. */
export const SAMPLE_V2_NOTE =
  'Coming: five deeper tests, each with a free basic level. Look at a sample of their pages and results: made-up questions and answers, and nothing is saved.';

/** Where the primary archetype comes from, under it in the glance. */
export const GLANCE_ARCHETYPE_SOURCE = 'From your archetype test, which your archetype analysis is built on.';

/** The glance when the primary archetype can't be shown. */
export const GLANCE_NO_ARCHETYPE = 'Your archetype is in your brand book and your archetype analysis.';

// ── The interview and the analyses (#542) ─────────────────────────────────────────────────────

/** The note on the interview's and the analyses' pages: what the brand AI writes is insight, never a diagnosis. */
export const NOT_A_DIAGNOSIS = 'Brand insight, not a diagnosis.';

/** The interview's lead. */
export const INTERVIEW_LEAD =
  'A few follow-up questions from Xomoni’s brand AI, written for you from your tests, to fill the gaps before your analyses. Answer in your own words; examples, moments and numbers help most.';

/** What the page says while the brand AI writes the questions. */
export const PREPARING_QUESTIONS = 'Writing your questions… This takes up to a minute.';

/** How an answer is kept. */
export const ANSWER_HINT = 'Your answer is saved when you go on, exactly as you wrote it.';

/** Once every question is answered, before finishing. */
export const ALL_ANSWERED = 'You’ve answered every question. Finish your interview to go on to your analyses.';

/** A finished interview. */
export const INTERVIEW_DONE_TEXT = 'Your interview is done. Your analyses build on it.';

/** What a retake of the interview does, in the dialog that asks first. */
export const INTERVIEW_RETAKE_EXPLAINED =
  'You retook a test since this interview, so Xomoni’s brand AI will write new questions for your latest results. This interview and its answers are kept.';

/** The analyses' lead. */
export const ANALYSES_LEAD =
  'Three short analyses from your tests and interview, each one to two pages: your archetype, your personality and your professional profile. Each takes up to a minute to make, and every one is kept.';

/** My Analyses' test results (#635): what they are. */
export const RESULTS_LEAD =
  'Each test’s report, from the level you finished last. Your analyses above are built from them and your interview.';

/** Over the four first tests' results a person had before the five (#635). */
export const EARLIER_RESULTS_NOTE = 'From your earlier tests, taken before the five: your results are kept.';

/** When an analysis is out of date: a test or the interview was retaken since. */
export const ANALYSES_OUTDATED =
  'You retook a test or the interview since some of these analyses were made. Update them to use your latest answers; the current ones are kept.';

/** When a test was retaken since the interview, on the analyses page. */
export const INTERVIEW_OUTDATED = 'You retook a test since your interview. You can retake the interview first, too.';

/** The interview's step on the tests' overview, once all four are done. */
export const GO_TO_INTERVIEW = 'Go on to your interview';
