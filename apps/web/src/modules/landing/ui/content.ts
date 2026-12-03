// The landing page's words and icons, kept apart from its layout so copy changes don't touch the components. What
// Xomoni is lives in `domain/`: the service's steps in `home.ts`, the tools for LinkedIn and X in `tools.ts`; this file
// holds the rest. Where the brand book's switch changes the words, a function takes it (#548): with it off, nothing
// here says the brand book is open. The brand book's facts (its links, its AI processor, what it holds) come from
// `modules/brand` (`ui/facts.ts`), the same the consent and the privacy policy use.
import {
  Archive24Regular,
  Briefcase24Regular,
  ChatMultiple24Regular,
  CheckmarkStarburst24Regular,
  Clock24Regular,
  CursorClick24Regular,
  DataTrending24Regular,
  DesignIdeas24Regular,
  type FluentIcon,
  Gauge24Regular,
  History24Regular,
  Lightbulb24Regular,
  Rocket24Regular,
  Search24Regular,
  TaskListLtr24Regular,
  Timer24Regular,
} from '@fluentui/react-icons';
import { BRAND_BOOK_AI, BRAND_BOOK_LINKS } from '@/modules/brand/ui/facts';
import type { ServiceStep } from '../domain/home';
import type { Tool } from '../domain/tools';

/** A titled card on the landing page, with its icon. */
export interface Feature {
  icon: FluentIcon;
  title: string;
  body: string;
}

/** A link the page offers as a button: its words and where it goes. */
export interface Action {
  label: string;
  href: string;
}

/** The hero's and the closing section's calls to action, and the line under them, for the brand book's switch. */
export interface HomeActions {
  primary: Action;
  secondary: Action;
  /** A short line under the buttons. */
  note: string;
}

/**
 * The calls to action (#548). On: *Get your brand book*, through sign-up to the start page. Off: *Create your account*,
 * with the honest line that the brand book opens soon. *Sign in* either way. The extension is not here: it has its
 * own place, with the tools for X.
 */
export function homeActions(brandBookOn: boolean): HomeActions {
  const secondary = { label: 'Sign in', href: '/login' };
  return brandBookOn
    ? {
        primary: { label: 'Get your brand book', href: BRAND_BOOK_LINKS.signUp },
        secondary,
        note: 'Four short tests and an interview, about 25 minutes, saved as you go. Content help is coming next.',
      }
    : {
        primary: { label: 'Create your account', href: '/signup' },
        secondary,
        note: 'Your brand book opens soon, and the content help comes after it.',
      };
}

/** The short promises under the hero's buttons, brand first. Each holds whether the brand book is open or not. */
export const HERO_FACTS = [
  'Brand insight, not a diagnosis',
  'Your brand book is yours to edit',
  'Nothing is posted without your approval',
  'Download or delete your data at any time',
];

/** Each step of the service's icon: generic Fluent icons. */
export const STEP_ICONS: Readonly<Record<string, FluentIcon>> = {
  discover: Search24Regular,
  design: DesignIdeas24Regular,
  plan: Lightbulb24Regular,
  grow: Rocket24Regular,
};

/** A step's icon, by `ServiceStep.id`; a step without its own gets the plan's. */
export function stepIcon(step: Pick<ServiceStep, 'id'>): FluentIcon {
  return STEP_ICONS[step.id] ?? Lightbulb24Regular;
}

/** Each tool's icon: generic Fluent icons, never a platform's logo (platforms are named in words only). */
export const TOOL_ICONS: Readonly<Record<Tool['id'], FluentIcon>> = {
  history: History24Regular,
  activity: DataTrending24Regular,
  archive: Archive24Regular,
  replies: ChatMultiple24Regular,
  linkedin: Briefcase24Regular,
};

/** The line the brand book's section must carry (ADR-0052): insight, never a diagnosis, and only for adults. */
export const NOT_A_DIAGNOSIS = 'Brand insight, not a diagnosis. For people 18 and over.';

/**
 * The brand book's privacy in one line, from the privacy policy's section (#547) and the consent: kept on Xomoni's
 * server, seen by its technical and support team only to support the person and develop the product, with every view
 * logged, never sold or shared outside Xomoni unless a court order requires it, sent to the AI processor, and the
 * person's to download or delete.
 */
export const BRAND_PRIVACY_LINE = `Your answers are kept on Xomoni’s server. Only Xomoni’s technical and support team can view them, to support you and develop the product, and every view is logged. We never sell them or share them with any other company or organisation, unless a court order requires it. They are sent to our AI processor, ${BRAND_BOOK_AI.name}, to write your results. Download or delete them at any time.`;

/** The words of the link to the privacy policy's brand book section, as the account page's card says it. */
export const BRAND_PRIVACY_LINK = 'How your brand data is kept';

/** What the brand book keeps, and where, for the privacy section's card: the same facts as `BRAND_PRIVACY_LINE`. */
export const BRAND_DATA = [
  'Your answers, results, analyses and brand book, kept on Xomoni’s server',
  'Seen only by Xomoni’s technical and support team, to support you and develop the product, every view logged',
  'Never sold or shared with another company or organisation, unless a court order requires it',
  `Sent to our AI processor, ${BRAND_BOOK_AI.name}, to write your results`,
  'Yours to download or delete at any time',
];

/**
 * The one line about risk on X, which the Safety section, the install guide and `/risks` repeat in their own words
 * (`@xomoni/consent`): X's rules forbid automating its website, and Xomoni lowers the risk without removing it.
 */
export const RISK_LINE =
  'Acting on X carries a risk: X’s rules forbid automating its website. Xomoni keeps that risk low, but no tool can remove it.';

/** How Xomoni works on X, in four steps. */
export const X_STEPS: Feature[] = [
  {
    icon: CursorClick24Regular,
    title: 'Works in your own X tab',
    body: 'The extension clicks the same buttons you would. X’s own web app sends every request, with all its headers.',
  },
  {
    icon: Archive24Regular,
    title: 'Knows what you’ve posted',
    body: 'Import your official X archive or scan your profile. Reaches past the ~3,200-post profile limit.',
  },
  {
    icon: TaskListLtr24Regular,
    title: 'You choose what goes',
    body: 'Pick a date range and keep rules: posts with N+ likes, keywords, links you paste, your own threads. Preview and back up before anything is deleted.',
  },
  {
    icon: CheckmarkStarburst24Regular,
    title: 'Only counts what X confirms',
    body: 'A post is marked removed only when X’s response confirms it. If Xomoni can’t verify an item, it leaves it alone.',
  },
];

/** What Xomoni always does on X, to stay within X's limits. */
export const ALWAYS = [
  'Reads X’s own rate-limit headers and waits before the window runs out',
  'Backs off on “too many requests” and slows down by itself',
  'Stops the job when X says activity “looks automated”',
  'Waits for you at logins, 2FA and X’s security checks, then continues',
  'Spreads work over hours and days with hourly and daily caps',
];

/** What Xomoni never does on X (ADR-0003). */
export const NEVER = [
  'Ask for, read or store your X password',
  'Forge X’s headers or send requests of its own',
  'Solve captchas or get around X’s security checks',
  'Use proxies, fake fingerprints or other accounts',
  'Act on a post it can’t verify',
];

/**
 * The default pace on X, in numbers: the extension's Careful preset for deletes (`apps/extension/src/shared/settings.ts`,
 * one fifth of X's limits, ADR-0012). Change these with it: `apps/extension/tests/landing-claims.test.ts` reads this
 * file and fails when they drift apart.
 */
export const LIMITS = [
  { icon: Timer24Regular, value: '80–120 s', label: 'between deletes on the default Careful pace' },
  { icon: Gauge24Regular, value: '40 / hour', label: 'and 960 a day, at most, by default' },
  { icon: Clock24Regular, value: '1 hour', label: 'Xomoni waits for you at a login or 2FA before pausing' },
];

/** What never leaves the person's computer (ADR-0004). */
export const STAYS = [
  'Your X password and session cookies',
  'Your posts, replies and likes',
  'Your X archive',
  'The activity log',
];

/** What reaches xomoni.com from the extension once the person signs in. */
export const SYNCS = [
  'Your email address and name, or your Google profile',
  'The browsers you connect',
  'Job summaries: type, state and counts',
  'The X handle each job ran on',
  'Daily numbers, only if you turn them on: counts per day, never your posts',
];

/** A question people ask first, its answer, and a page to read more on, if any. */
export interface Question {
  q: string;
  a: string;
  more?: Action;
}

const ai = BRAND_BOOK_AI;

/** What Xomoni is, for the brand book's switch: the brand book as open only while it is. */
function whatIsXomoni(brandBookOn: boolean): Question {
  const xTools =
    'For X, the Xomoni extension already cleans up your post history, shows your numbers and the replies you get, and keeps your archive safe, from your own computer.';
  return {
    q: 'What is Xomoni?',
    a: brandBookOn
      ? `Your brand management system. Xomoni designs your personal brand with you and gives you a brand book to work from; step-by-step help to create content that fits it on LinkedIn and X comes next. ${xTools}`
      : `Your brand management system. Xomoni designs your personal brand with you and gives you a brand book to work from, then helps you create content that fits it on LinkedIn and X. The brand book opens soon, and the content help comes after it. ${xTools}`,
  };
}

/** Who Xomoni is for. */
const WHO: Question = {
  q: 'Who is Xomoni for?',
  a: 'Founders and freelancers who win clients, partners and opportunities on LinkedIn and X, and want a clear professional presence without spending hours a day on what to post and how to reply. The tools for X work for anyone with an X account.',
};

/** The brand book's questions, shown only while it is open: each describes it as people can use it. */
const BRAND_BOOK_QUESTIONS: Question[] = [
  {
    q: 'What is the brand book?',
    a: 'A professional brand book about you, in 20 sections: who you are, what you offer, how you want to be seen and how you show up, with your positioning, voice, key messages, bios, content pillars and a 90-day starter plan. Xomoni’s brand AI writes it from your tests and your interview, and you can edit it, keep its versions and download it as a PDF.',
  },
  {
    q: 'How long does it take?',
    a: 'About 25 minutes for the four short tests, then an interview of five to eight questions. Every answer is saved as you give it, so you can stop and come back where you left off. Your analyses and your book are then written section by section, with their progress shown.',
  },
  {
    q: 'Is it a psychological test?',
    a: 'No. Your results are brand insight, never a diagnosis or a psychological assessment. The tests are built on public, non-clinical instruments, such as the IPIP Big Five, and on Xomoni’s own. They are for people 18 and over.',
  },
  {
    q: 'Who can see my answers?',
    a: 'You, and Xomoni’s technical and support team, who can view your answers, results, analyses and brand book only to support you and to develop the product. Every view of theirs is logged. We never sell your data or give it to any other company, organisation or authority, for commercial or any other purpose, unless a court order legally requires it, and we never use it for advertising.',
  },
  {
    q: 'Which AI writes it, and where does my data go?',
    a: `Xomoni’s brand AI, held to our own prompts and knowledge of personal branding, on ${ai.name}’s ${ai.models} models. Your answers are kept on Xomoni’s server and sent to ${ai.name}, our AI processor, to write your results. ${ai.name} processes them in ${ai.region}, under terms that say it doesn’t store them. Nothing from your X or LinkedIn accounts is sent.`,
    more: { label: BRAND_PRIVACY_LINK, href: BRAND_BOOK_LINKS.privacy },
  },
  {
    q: 'Can I edit, download or delete it?',
    a: 'Yes. Edit your brand book block by block, keep its versions, and download it as a PDF. On your account page, Download my brand data saves all of it as one file, and Delete my brand data deletes all of it and keeps your account.',
  },
  {
    q: 'Do I need the extension, or my X or LinkedIn account?',
    a: 'No. The brand book uses only what you tell Xomoni on xomoni.com: nothing from X or LinkedIn, and no extension. The extension is only for the tools for X.',
  },
];

/** While the brand book is off: when it opens, with no date. */
const WHEN_BRAND_BOOK: Question = {
  q: 'When does the brand book open?',
  a: 'Soon, here on xomoni.com, with no date yet. Until then, the tools for X work today, through the Xomoni extension.',
};

/** The questions about X and the extension, after the brand's. */
function xQuestions(brandBookOn: boolean): Question[] {
  return [
    {
      q: 'Will Xomoni post for me?',
      a: 'Not today: Xomoni never posts in your name. Once scheduling comes, you approve each post and its time, and Xomoni publishes it through LinkedIn’s or X’s official API, with your permission. It never drives LinkedIn’s pages, and it never likes, follows or replies by itself.',
    },
    {
      q: 'Does an AI read my X posts?',
      a: 'No: your X posts and likes stay on your computer, and no AI reads them. The brand book’s AI reads only what you write on xomoni.com.',
    },
    {
      q: 'Is it free?',
      a: 'Yes. Xomoni is free and open source under the MIT license. You can read every line on GitHub.',
    },
    {
      q: 'Does it need my X password?',
      a: 'No. You log in to X yourself, in your own browser, the same way you always do. When X asks for a login or a 2FA code mid-job, Xomoni notifies you, waits, and continues once you’re done.',
    },
    {
      q: 'Can it delete more than 3,200 posts?',
      a: 'Yes. X’s profile page only shows about 3,200 posts, so Xomoni also uses X search and your official X archive to find older ones.',
    },
    {
      q: 'Why not use X’s API or a script?',
      a: 'X’s official API is pay-per-use, and deleting a post through it is capped at 50 requests every 15 minutes. Scripts that build their own requests keep breaking, because X now requires a signed, single-use anti-bot header on more and more of them. Console scripts ignore X’s limits and keep going after X has asked them to stop, which is how accounts get locked. Xomoni clicks X’s own buttons in your browser instead, well below X’s limits.',
    },
    {
      q: 'Can my X account get restricted?',
      a: 'It can. X’s rules forbid automating its website, and only X decides what happens to an account. Xomoni keeps the risk low: it uses at most one fifth of any limit X announces, starts slower than that, and stops at X’s first warning. It can’t make the risk zero.',
      more: { label: 'Read the risks', href: '/risks' },
    },
    {
      q: 'Does it work on my phone?',
      a: brandBookOn
        ? 'xomoni.com works on any device, your brand book included. The tools for X run in the extension, in Chrome, Edge or Brave on a desktop or laptop.'
        : 'xomoni.com works on any device. The tools for X run in the extension, in Chrome, Edge or Brave on a desktop or laptop.',
    },
    {
      q: 'Is Xomoni made by X or LinkedIn?',
      a: 'No. Xomoni is an independent project and is not affiliated with, endorsed by or sponsored by X Corp. or LinkedIn Corporation.',
    },
  ];
}

/**
 * The questions people ask first (#548): the brand's first, then X's. While the brand book is on, its seven questions
 * follow who Xomoni is for; while it is off, one question says it opens soon, and nothing describes it as open.
 */
export function faqFor(brandBookOn: boolean): Question[] {
  return [
    whatIsXomoni(brandBookOn),
    WHO,
    ...(brandBookOn ? BRAND_BOOK_QUESTIONS : [WHEN_BRAND_BOOK]),
    ...xQuestions(brandBookOn),
  ];
}

/** The closing section's title and words, for the brand book's switch; its buttons are `homeActions`'. */
export function closingFor(brandBookOn: boolean): { title: string; text: string } {
  return brandBookOn
    ? {
        title: 'Start your brand book.',
        text: 'Four short tests and an interview, about 25 minutes in all, then your analyses and a brand book you can edit. Brand insight, not a diagnosis.',
      }
    : {
        title: 'Your brand book opens soon.',
        text: 'Create your account now, and start your brand book once it opens. The tools for X work today, through the Xomoni extension.',
      };
}
