// Xomoni's services (#638, the founder's request of 2026-12-11): what Xomoni does for a person, told as four services,
// each with its own landing page under `/services`. The four follow one journey: what drives you (*Discovery*, the five
// tests, first since #688), who you are (the brand book), what you've left behind (the digital footprint), and how you
// show up next (*Planning*: the media strategy, the name that replaces *content strategy*). Every promise carries where
// it stands, by the home page's own rule (`statusOf` in `home.ts`): what opens with the brand book is open only while its
// switch is on, what opens with the five tests only while theirs is on too, what comes after it says *Coming next*, and
// the footprint tools work on X today. No prices: they live on `/pricing` alone. Pure: the words and the rules, no React.
import { type Opens, type ServiceStatus, statusOf } from './home';

/** The address of the services' hub page. */
export const SERVICES_PATH = '/services';

/** The four services, in the journey's order. Each is also its page's address under `/services/`. */
export const SERVICE_IDS = ['discovery', 'brand-book', 'footprint', 'planning'] as const;

/** One service's id, the last part of its page's address. */
export type ServiceId = (typeof SERVICE_IDS)[number];

/** A title with an italic ending, as the home page's headings are: the italic part is only a look. */
export interface Headline {
  lead: string;
  em: string;
}

/** A short point with its explanation: a pain, a step or a question's answer. */
export interface Point {
  title: string;
  body: string;
  /** A page to read more on, after the body, such as the risks of a cleanup on X. */
  link?: { label: string; href: string };
}

/** A question on a service's page, with its answer while the five brand tests are on where it differs (#680). */
export interface Question extends Point {
  /** The answer while `BRAND_TESTS_V2` is on: the brand book's five tests (#617), not the four. */
  fiveTests?: string;
}

/** Something the service gives, with when it opens. */
export interface Deliverable extends Point {
  opens: Opens;
}

/** One level of a service, such as its free level or what comes next, with when it opens. */
export interface Level {
  title: string;
  items: readonly string[];
  opens: Opens;
}

/**
 * The hour of Sky material's day a service is painted in (ADR-0064): its wash and deep tone on its cards. Discovery's
 * dawn comes with Sky material's next tokens (#687); its page asks for them with fallbacks until then.
 */
export type ServiceHour = 'dawn' | 'morning' | 'dusk' | 'noon';

/** One service, everything its landing page and the hub say about it. */
export interface Service {
  id: ServiceId;
  /** Its name, as the header's menu and the cards say it. */
  name: string;
  /** One line under its name in the header's menu and on the hub. */
  tagline: string;
  /** Its place in the journey, as the hub tells it. */
  journey: string;
  /** When the service as a whole is open, for its page's chip. */
  opens: Opens;
  /** Its hour of the day, the colour of its emblem. */
  hour: ServiceHour;
  headline: Headline;
  subline: string;
  /** The three problems it answers. */
  pains: readonly Point[];
  /** What it gives, each with when it opens. */
  gets: { intro: string; items: readonly Deliverable[] };
  /** How it works, in three steps. */
  steps: readonly Point[];
  /** Its levels: the free one and the Advanced one, or what works today and what comes next. No prices. */
  levels: { heading: string; intro: string; items: readonly [Level, Level] };
  /** What happens to the person's data. */
  privacy: readonly string[];
  faq: readonly Question[];
  /** The closing section's heading. */
  closing: Headline;
  /** The page's `<title>`, before the site's own suffix. */
  title: string;
  /** The page's description for search results and link previews, under 160 characters. */
  description: string;
}

// Discovery (#688): the five tests of Phase 23 as a service, first in the journey. Every fact is the tests' own: their
// five keys and names (`modules/brand`'s `FIVE_TEST_NAMES`), a basic level of about 35 minutes for all five and an
// advanced one of about two hours that asks only what basic didn't (`START_LEAD_V2`, ADR-0060), the personality test's
// public-domain items with published norms and its type lens, each test's sources on its results, the opt-in sections
// for people 18 or over with a mood check (ADR-0063), and 3 to 10 raters by link, shown pooled once three answered
// (ADR-0061). The advanced level is *Coming next* until its paid level is set up (#620).
const DISCOVERY: Service = {
  id: 'discovery',
  name: 'Discovery',
  tagline: 'Five tests to know yourself first',
  journey: 'What drives you',
  opens: 'with-five-tests',
  hour: 'dawn',
  headline: { lead: 'Know yourself first,', em: 'then your brand.' },
  subline:
    'Five tests on your personality, your values, your strengths, your archetype and how other people see you. A self-reflection, and the first step of your brand.',
  pains: [
    {
      title: 'You reach for a job title',
      body: 'Asked who you are, you say what you do. What drives you, and how you work best, rarely gets put into words.',
    },
    {
      title: 'You only see yourself from the inside',
      body: 'How you think you come across and how other people see you are not always the same.',
    },
    {
      title: 'A label is not a plan',
      body: 'Online quizzes give you a type for a day. They rarely say where it came from, or what to do with it.',
    },
  ],
  gets: {
    intro:
      'Five tests, each with a free basic level and a deeper advanced one. Every test lists its scientific and research sources with your results.',
    items: [
      {
        title: 'Personality',
        body: 'The Big Five, from a public-domain set of questions, against published norms and against yourself, with a type lens read from your answers.',
        opens: 'with-five-tests',
      },
      {
        title: 'Values and why',
        body: 'What matters most to you and the meaning behind your work, and at the advanced level, the life you haven’t lived yet.',
        opens: 'with-five-tests',
      },
      {
        title: 'Strengths and career',
        body: 'What you are good at, what you are drawn to, and the paths where the two meet.',
        opens: 'with-five-tests',
      },
      {
        title: 'Archetype and shadow',
        body: 'The archetypes that shape how people read you, and at the advanced level, their shadow side.',
        opens: 'with-five-tests',
      },
      {
        title: 'Brand perception',
        body: 'How other people see you: 3 to 10 people who know your work answer by a personal link, with no account.',
        opens: 'with-five-tests',
      },
    ],
  },
  steps: [
    {
      title: 'Take the basic level',
      body: 'About 35 minutes for all five tests. Every answer is saved as you give it, so you can stop at any time.',
    },
    {
      title: 'Ask the people who know you',
      body: 'Send your links yourself. Nothing they say is shown until at least three have answered, and then only pooled.',
    },
    {
      title: 'Go deeper when you like',
      body: 'The advanced level asks only what the basic level didn’t: about two hours for all five.',
    },
  ],
  levels: {
    heading: 'Basic, and Advanced',
    intro:
      'Every test has a free basic level. The advanced level goes on from it and never asks again what you answered.',
    items: [
      {
        title: 'Basic',
        items: ['All five tests, about 35 minutes', 'Your results, with their sources', 'Free'],
        opens: 'with-five-tests',
      },
      {
        title: 'Advanced',
        items: [
          'Deeper questions in every test',
          'Your shadow, your strengths and weaknesses',
          'The unlived life, in an opt-in section',
        ],
        opens: 'later',
      },
    ],
  },
  privacy: [
    'Your answers and results are kept on Xomoni’s server, and go to our AI processor only to write your analyses and your brand book. Never sold, never used for ads.',
    'The sections on the shadow and the unlived life are opt-in, for people 18 or over, with a check on how you feel before and after.',
    'The people you invite answer with no account. You never see what one person said.',
    'Download or delete your answers and results at any time from your account.',
  ],
  faq: [
    {
      title: 'Is it a psychological test?',
      body: 'No. It is a self-reflection tool for your brand, for people 18 or over: brand insight, not a psychological assessment or a diagnosis.',
    },
    {
      title: 'How long does it take?',
      body: 'About 35 minutes for the basic level of all five tests, and about two hours for the advanced level. Everything is saved as you go.',
    },
    {
      title: 'Where do the questions come from?',
      body: 'Most are Xomoni’s own. The personality test uses a public-domain set of questions, credited with its results, and every test lists its sources.',
    },
    {
      title: 'Is it free?',
      body: 'The basic level of every test is free. The advanced level, which goes deeper, is coming next.',
    },
  ],
  closing: { lead: 'Start with', em: 'what drives you.' },
  title: 'Discovery: five tests to know yourself first',
  description:
    'Five tests on your personality, values, strengths, archetype and how others see you: a free basic level, and an advanced one that goes deeper.',
};

const BRAND_BOOK: Service = {
  id: 'brand-book',
  name: 'Brand book',
  tagline: 'Your brand, written down',
  journey: 'Who you are',
  opens: 'with-brand-book',
  hour: 'morning',
  headline: { lead: 'Know who you are,', em: 'in words you can use.' },
  subline:
    'Short tests and an interview become a 20-section brand book: your archetype, purpose, values, voice and story, yours to edit and download.',
  pains: [
    {
      title: 'You can do the work, but can’t say who you are',
      body: 'Asked what you do, the answer changes every time, and none of them quite sounds like you.',
    },
    {
      title: 'Every profile tells a different story',
      body: 'Your bio, your headline and your posts were written at different times, for different reasons.',
    },
    {
      title: 'The advice is generic',
      body: 'Templates tell everyone to post more. None of them starts from who you actually are.',
    },
  ],
  gets: {
    intro: 'A brand book in 20 sections, written from your own answers. Every section is yours to edit.',
    items: [
      {
        title: 'Your story and archetype',
        body: 'Where you come from, and the primary and secondary archetypes that shape how people read you.',
        opens: 'with-brand-book',
      },
      {
        title: 'Values, strengths and personality',
        body: 'What drives you and what you are good at, drawn from your own answers.',
        opens: 'with-brand-book',
      },
      {
        title: 'Audience, positioning and promise',
        body: 'Who you serve, what sets you apart, and the proof behind it.',
        opens: 'with-brand-book',
      },
      {
        title: 'Voice, messages and bios',
        body: 'How you sound, your elevator pitch, and bios and headlines ready to use.',
        opens: 'with-brand-book',
      },
    ],
  },
  steps: [
    { title: 'Take the short tests', body: 'Personality, values and archetype, saved as you go.' },
    { title: 'Talk it through', body: 'A short interview about your goals, your work and where you want to go.' },
    {
      title: 'Read and shape your book',
      body: 'Xomoni writes your 20 sections. Edit any of them, keep earlier versions and download it.',
    },
  ],
  levels: {
    heading: 'Free, and Advanced',
    intro: 'The basic brand book is free. The Advanced level goes deeper.',
    items: [
      {
        title: 'Basic',
        items: ['The short tests and the interview', 'Your 20-section brand book', 'Edit, keep versions and download'],
        opens: 'with-brand-book',
      },
      {
        title: 'Advanced',
        items: [
          'Deeper tests with fuller feedback',
          'An action plan from your results',
          'One purchase, valid six months',
        ],
        opens: 'later',
      },
    ],
  },
  privacy: [
    'What you tell the brand book, and what Xomoni makes from it, is kept on Xomoni’s server.',
    'Your answers go to our AI processor only to write your results. Never sold, never used for ads.',
    'Download or delete your brand data at any time from your account.',
  ],
  faq: [
    {
      title: 'Is it free?',
      body: 'The basic brand book is free. An Advanced level, with deeper tests and an action plan, is coming as one purchase valid for six months.',
    },
    {
      title: 'How long does it take?',
      body: 'About 25 minutes for the tests and the interview. Everything is saved as you go, so you can stop and come back.',
      fiveTests:
        'About 35 minutes for the five tests at their basic level, then a short interview. Everything is saved as you go, so you can stop and come back.',
    },
    {
      title: 'Who writes it?',
      body: 'Xomoni’s brand AI writes it from your answers. You read every section and change whatever doesn’t sound like you.',
    },
    { title: 'Can I change it later?', body: 'Yes. Edit any section at any time, and keep the earlier versions.' },
  ],
  closing: { lead: 'Start with', em: 'who you are.' },
  title: 'Brand book',
  description:
    'Short tests and an interview become your 20-section personal brand book: archetype, values, voice and story, yours to edit and download.',
};

const FOOTPRINT: Service = {
  id: 'footprint',
  name: 'Footprint',
  tagline: 'What your online past says today',
  journey: 'What you’ve left behind',
  opens: 'x-today',
  hour: 'dusk',
  headline: { lead: 'See what your past says,', em: 'and bring it in line.' },
  subline:
    'Years of posts, replies, reposts and likes still speak for you. On X, Xomoni’s browser extension lets you review them and tidy what no longer fits, from your own browser.',
  pains: [
    {
      title: 'Your old posts still speak for you',
      body: 'Someone deciding whether to hire, fund or follow you scrolls back further than you think.',
    },
    {
      title: 'Too much to review by hand',
      body: 'Thousands of posts and likes, one click at a time, is a weekend nobody has.',
    },
    {
      title: 'Handing over your account is a risk',
      body: 'Tools that sign in as you, or copy your history to their servers, put your account and your data in other hands.',
    },
  ],
  gets: {
    intro: 'What works today is on X, through the extension. The analysis comes next.',
    items: [
      {
        title: 'Review your past on X',
        body: 'Your posts, replies, reposts and likes, found and listed in your own browser.',
        opens: 'x-today',
      },
      {
        title: 'Tidy what no longer fits',
        body: 'Delete posts, undo reposts and remove likes, at a careful pace, with your say over every job.',
        opens: 'x-today',
      },
      {
        title: 'Analysis against your brand book',
        body: 'What in your history fits the person in your brand book, and what pulls against it.',
        opens: 'later',
      },
      {
        title: 'Your LinkedIn history',
        body: 'The same review for LinkedIn. We’ll say exactly how it works before it opens.',
        opens: 'later',
      },
    ],
  },
  steps: [
    { title: 'Install the extension', body: 'Add Xomoni to Chrome, Edge or Brave.' },
    { title: 'Choose what to tidy', body: 'Posts, replies, reposts or likes, on the X account you are signed in to.' },
    { title: 'Stay in charge', body: 'Watch it work, and pause or stop a job at any time.' },
  ],
  levels: {
    heading: 'Today, and next',
    intro: 'Review and cleanup work on X today. The analysis is the next step.',
    items: [
      {
        title: 'Today, on X',
        items: [
          'Find your posts, replies, reposts and likes',
          'Delete, undo and remove what no longer fits',
          'All in your own browser',
        ],
        opens: 'x-today',
      },
      {
        title: 'Next',
        items: ['Analysis against your brand book', 'Your LinkedIn history', 'What to keep, and why'],
        opens: 'later',
      },
    ],
  },
  privacy: [
    'Xomoni never asks for your X password or cookies.',
    'Your posts, replies and likes stay on your computer. They are never sent to Xomoni.',
    'Signed in, only job summaries and counts reach xomoni.com.',
  ],
  faq: [
    {
      title: 'Does Xomoni need my X password?',
      body: 'No. The extension works in the browser where you are already signed in to X, and never asks for your password.',
    },
    {
      title: 'Is it safe for my account?',
      body: 'Xomoni keeps a careful pace, but any automated cleanup carries some risk.',
      link: { label: 'Read the risks before you start.', href: '/risks' },
    },
    {
      title: 'Is the analysis available?',
      body: 'Not yet. Today the extension reviews and cleans up your history on X. The analysis against your brand book comes next.',
    },
    {
      title: 'What about LinkedIn?',
      body: 'It is coming. We will say exactly how it works, and what it reads, before it opens.',
    },
  ],
  closing: { lead: 'Make your past say', em: 'who you are now.' },
  title: 'Footprint: your digital past, in line with who you are',
  description:
    'Review years of posts, replies, reposts and likes on X and tidy what no longer fits, from your own browser. Analysis against your brand book is coming.',
};

const PLANNING: Service = {
  id: 'planning',
  name: 'Planning',
  tagline: 'Where, what and how often you show up',
  journey: 'How you show up next',
  opens: 'with-brand-book',
  hour: 'noon',
  headline: { lead: 'Show up on purpose,', em: 'not by accident.' },
  subline:
    'Your brand book turned into a plan for LinkedIn and X: the channels, your content pillars and key messages, bios that match, and a 90-day plan to start.',
  pains: [
    {
      title: 'You don’t know what to post',
      body: 'A blank box every morning, and the feeling that everyone else has a plan.',
    },
    {
      title: 'Activity without direction',
      body: 'Bursts of posting, then weeks of silence, and nothing adds up to a reputation.',
    },
    {
      title: 'Every channel wants something else',
      body: 'LinkedIn and X reward different things, and guessing both is a second job.',
    },
  ],
  gets: {
    intro: 'Your strategy is written from your brand book, as sections of it you can edit.',
    items: [
      {
        title: 'Channel strategy',
        body: 'Where you show up, in which formats, and what each channel is for.',
        opens: 'with-brand-book',
      },
      {
        title: 'Content pillars and key messages',
        body: 'The few themes you own, and what you want people to remember.',
        opens: 'with-brand-book',
      },
      { title: 'Bios and headlines', body: 'In your voice, for each profile.', opens: 'with-brand-book' },
      { title: '90-day starter plan', body: 'Your first three months, step by step.', opens: 'with-brand-book' },
      {
        title: 'The brand coach',
        body: 'Ask about your brand and your plan. It answers about your brand, and nothing else.',
        opens: 'with-brand-book',
      },
      {
        title: 'A weekly publishing rhythm',
        body: 'What to share, where and when, week by week.',
        opens: 'later',
      },
      {
        title: 'Publishing with your approval',
        body: 'Posts scheduled through LinkedIn’s and X’s official APIs, each one only after you approve it.',
        opens: 'later',
      },
    ],
  },
  steps: [
    { title: 'Start with your brand book', body: 'Your strategy is written from it, so it sounds like you.' },
    {
      title: 'Get your plan',
      body: 'Channels, pillars, messages, bios and a 90-day plan, as sections of your book you can edit.',
    },
    { title: 'Keep the rhythm', body: 'A weekly rhythm and approval-based publishing come next.' },
  ],
  levels: {
    heading: 'Today, and next',
    intro: 'The plan opens with your brand book. The weekly rhythm comes after it.',
    items: [
      {
        title: 'With your brand book',
        items: ['Channels, pillars, messages and bios', 'A 90-day starter plan', 'The brand coach'],
        opens: 'with-brand-book',
      },
      {
        title: 'Next',
        items: ['A weekly publishing rhythm', 'Publishing with your approval', 'A plan renewed from your results'],
        opens: 'later',
      },
    ],
  },
  privacy: [
    'Your strategy is part of your brand book, kept on Xomoni’s server with it. Download or delete it at any time.',
    'Nothing is posted for you. When publishing opens, every post waits for your approval.',
    'Publishing will go only through LinkedIn’s and X’s official APIs.',
  ],
  faq: [
    {
      title: 'Is Planning about paid ads?',
      body: 'No. It is about your own presence: where you show up, what you say and how often. No ad buying.',
    },
    {
      title: 'Do I need the brand book first?',
      body: 'Yes. Your strategy is written from your brand book, so it opens with it.',
    },
    {
      title: 'Will Xomoni post for me?',
      body: 'Not today. Publishing is coming, and even then nothing goes out without your approval.',
    },
  ],
  closing: { lead: 'Turn your brand', em: 'into a plan.' },
  title: 'Planning: your media strategy for LinkedIn and X',
  description:
    'Your brand book turned into a plan for LinkedIn and X: channels, content pillars, key messages, bios and a 90-day starter plan.',
};

/** The four services, in the journey's order. */
export const SERVICES: readonly Service[] = [DISCOVERY, BRAND_BOOK, FOOTPRINT, PLANNING];

/** The hub page's words. */
export const SERVICES_HUB = {
  eyebrow: 'Services',
  headline: { lead: 'Four services,', em: 'one brand.' } satisfies Headline,
  subline:
    'Xomoni works on your personal brand in four parts: what drives you, who you are, what you’ve left behind, and how you show up next.',
  closing: { lead: 'Begin with', em: 'who you are.' } satisfies Headline,
  title: 'Services',
  description:
    'Xomoni’s services for your personal brand: five tests, a brand book, a review of your digital footprint, and a plan for LinkedIn and X.',
} as const;

/** Whether `value` names a service. */
export function isServiceId(value: unknown): value is ServiceId {
  return typeof value === 'string' && (SERVICE_IDS as readonly string[]).includes(value);
}

/** The service with `id`, or `null` for an address that names none. */
export function serviceById(id: string): Service | null {
  return SERVICES.find((service) => service.id === id) ?? null;
}

/** A service's page's address. */
export function servicePath(id: ServiceId): string {
  return `${SERVICES_PATH}/${id}`;
}

/** The services other than `id`, in the journey's order, for the end of its page. */
export function otherServices(id: ServiceId): Service[] {
  return SERVICES.filter((service) => service.id !== id);
}

/**
 * Where a service, a deliverable or a level stands, with the brand book's switch on or off and the five tests'
 * (`fiveTestsOn`, off unless given, #688): `home.ts`' own rule.
 */
export function serviceStatus(item: { opens: Opens }, brandBookOn: boolean, fiveTestsOn = false): ServiceStatus {
  return statusOf(item.opens, brandBookOn, fiveTestsOn);
}

/**
 * A service's questions as its page shows them, for the five brand tests' switch as the server read it (`fiveTests`,
 * `BRAND_TESTS_V2=on`, #680): each answer the five tests change says five, so the page never counts the four first
 * tests while the five are the brand book's.
 */
export function faqOf(service: Pick<Service, 'faq'>, fiveTests: boolean): Point[] {
  return service.faq.map(({ fiveTests: five, ...question }) =>
    fiveTests && five !== undefined ? { ...question, body: five } : question,
  );
}
