/**
 * The words on xomoni.com's share cards (#513): the picture LinkedIn, Facebook, X, WhatsApp, Telegram, Slack, Discord,
 * iMessage, Bluesky and Mastodon show under a shared link. Each card's words come from its page, so a card never says
 * more than the page does, with the brand book switched on or off (the home card is the home page's title and its
 * hero's four questions, the risks card `@xomoni/consent`'s title and section titles, which tests check);
 * `shared/ui/share-card.tsx` draws them.
 */
import { SITE_CARD_ALT } from './page-metadata';

/** One card's words. */
export interface ShareCardText {
  /** The page's name in a small label above the headline; none on the home page, whose headline is the product. */
  label?: string;
  /** The headline's first line. */
  headline: string;
  /** The headline's second line. */
  accent: string;
  /**
   * One or two short sentences under the headline, in at most two lines: each `\n` starts the second line, so a card
   * never leaves one word alone on a line.
   */
  subline: string;
  /** One to three short facts under the subline, each true today; together they fit the middle square. */
  facts: readonly string[];
  /** The card's text alternative (`og:image:alt`, `twitter:image:alt`): what it says, for people who can't see it. */
  alt: string;
}

/**
 * The cards with words of their own: the home page's (also the site's), the four pages people share most, and the
 * services' hub and its four services (#638, Discovery since #688), each named by its page's id under `/services/`.
 */
export type ShareCardName =
  | 'home'
  | 'install'
  | 'risks'
  | 'privacy'
  | 'terms'
  | 'services'
  | 'discovery'
  | 'brand-book'
  | 'footprint'
  | 'planning';

/** The cards of the four services' pages, by the id in their address (`/services/<id>`). */
export const SERVICE_CARD_NAMES = [
  'discovery',
  'brand-book',
  'footprint',
  'planning',
] as const satisfies readonly ShareCardName[];

/** The card of `/services/<id>`, or `undefined` for an id that names no service. */
export function serviceCard(id: string): ShareCardText | undefined {
  return (SERVICE_CARD_NAMES as readonly string[]).includes(id) ? SHARE_CARDS[id as ShareCardName] : undefined;
}

/** The alt text of a card that has a label: the page and what the card says, with the site's name. */
const altOf = (label: string, words: string) => `Xomoni · ${label}: ${words}`;

/** Every card's words, from what its page says. */
export const SHARE_CARDS: Readonly<Record<ShareCardName, ShareCardText>> = {
  home: {
    headline: 'Your Brand',
    accent: 'Management System',
    subline: 'Who am I? What’s my purpose?\nWhat are my core values? What’s my legacy?',
    facts: ['Your brand book first', 'Free and open source'],
    alt: SITE_CARD_ALT,
  },
  install: {
    label: 'Install',
    headline: 'Install Xomoni',
    accent: 'in your browser',
    subline: 'Xomoni runs as an extension\nin your own browser, on your own computer.',
    facts: ['Chrome, Edge or Brave', 'Free and open source'],
    alt: altOf(
      'Install',
      'install Xomoni in your browser. Xomoni runs as an extension in your own browser, on your own computer. Chrome, Edge or Brave. Free and open source.',
    ),
  },
  risks: {
    label: 'Risks',
    headline: 'Before you start:',
    accent: 'the risks',
    subline: 'What to know before Xomoni\nacts on your X account.',
    facts: ['Deletions are permanent', 'At your own risk'],
    alt: altOf(
      'Risks',
      'before you start, the risks. What to know before Xomoni acts on your X account. Deletions are permanent, and you use it at your own risk.',
    ),
  },
  privacy: {
    label: 'Privacy Policy',
    headline: 'Your posts and likes',
    accent: 'stay on your computer',
    subline: 'An account is optional.\nWithout one, nothing is sent to us at all.',
    facts: ['No ads', 'No selling of data', 'No tracking cookies'],
    alt: altOf(
      'Privacy Policy',
      'your posts and likes stay on your computer. An account is optional, and without one nothing is sent to us at all. No ads, no selling of data, no tracking cookies.',
    ),
  },
  terms: {
    label: 'Terms of Use',
    headline: 'Use it on your',
    accent: 'own account',
    subline: 'You decide what to delete and when.\nXomoni comes with no warranty.',
    facts: ['Free and open source', 'MIT license'],
    alt: altOf(
      'Terms of Use',
      'use it on your own account. You decide what to delete and when, and Xomoni comes with no warranty. Free and open source, MIT license.',
    ),
  },
  // The services' cards (#638): each page's own headline and its parts, or its closing heading where the headline is
  // too wide for the middle square (Footprint), and facts its page says with the brand book on or off. The hub's four
  // names don't fit the middle square side by side, so its facts are its own headings' words (#688).
  services: {
    label: 'Services',
    headline: 'Four services,',
    accent: 'one brand.',
    subline: 'What drives you, who you are, what you’ve\nleft behind, and how you show up next.',
    facts: ['Four services', 'One journey'],
    alt: altOf(
      'Services',
      'four services, one brand. What drives you, who you are, what you’ve left behind, and how you show up next. Four services, one journey.',
    ),
  },
  discovery: {
    label: 'Discovery',
    headline: 'Know yourself first,',
    accent: 'then your brand.',
    subline: 'Five tests on your personality, values,\nstrengths, archetype and how you’re seen.',
    facts: ['Five tests', 'A free basic level'],
    alt: altOf(
      'Discovery',
      'know yourself first, then your brand. Five tests on your personality, values, strengths, archetype and how you’re seen. Five tests, with a free basic level.',
    ),
  },
  'brand-book': {
    label: 'Brand book',
    headline: 'Know who you are,',
    accent: 'in words you can use.',
    subline: 'Short tests and an interview become\na brand book in 20 sections.',
    facts: ['20 sections', 'Yours to edit'],
    alt: altOf(
      'Brand book',
      'know who you are, in words you can use. Short tests and an interview become a brand book in 20 sections, yours to edit.',
    ),
  },
  footprint: {
    label: 'Footprint',
    headline: 'Make your past say',
    accent: 'who you are now.',
    subline: 'Review years of posts and likes on X\nand tidy what no longer fits.',
    facts: ['Available on X today', 'All in your own browser'],
    alt: altOf(
      'Footprint',
      'make your past say who you are now. Review years of posts and likes on X and tidy what no longer fits. Available on X today, all in your own browser.',
    ),
  },
  planning: {
    label: 'Planning',
    headline: 'Show up on purpose,',
    accent: 'not by accident.',
    subline: 'Your brand book turned into a plan:\nchannels, pillars and key messages.',
    facts: ['From your brand book', 'Nothing is posted for you'],
    alt: altOf(
      'Planning',
      'show up on purpose, not by accident. Your brand book turned into a plan: channels, pillars and key messages. From your brand book, and nothing is posted for you.',
    ),
  },
};
