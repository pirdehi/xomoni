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

/** The cards with words of their own: the home page's (also the site's) and the four pages people share most. */
export type ShareCardName = 'home' | 'install' | 'risks' | 'privacy' | 'terms';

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
};
