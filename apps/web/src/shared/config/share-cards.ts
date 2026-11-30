/**
 * The words on xomoni.com's share cards (#513): the picture LinkedIn, Facebook, X, WhatsApp, Telegram, Slack, Discord,
 * iMessage, Bluesky and Mastodon show under a shared link. Each card's words come from its page, so a card never says
 * more than the page does (the risks card is `@xomoni/consent`'s title, which a test checks); `shared/ui/share-card.tsx`
 * draws them.
 */
import { SITE_CARD_ALT } from './page-metadata';

/** One card's words. */
export interface ShareCardText {
  /** The page's name in a small label above the headline; none on the home page, whose headline is the product. */
  label?: string;
  /** The headline's first line, in the text color. */
  headline: string;
  /** The headline's second line, in Xomoni's blue. */
  accent: string;
  /** One or two short sentences under the headline. */
  subline: string;
  /** Two or three short facts under the subline, each true today; together they fit the middle square. */
  facts: readonly string[];
  /** Whether the dashboard's numbers show at the card's foot, under the facts. */
  dashboard: boolean;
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
    subline: 'Starting with X: find, understand and clean up what you have posted.',
    facts: ['No X password', 'Free and open source'],
    dashboard: true,
    alt: SITE_CARD_ALT,
  },
  install: {
    label: 'Install',
    headline: 'Install Xomoni',
    accent: 'in your browser',
    subline: 'It runs as an extension in Chrome, Edge or Brave, on your own computer.',
    facts: ['No X password', 'Free and open source'],
    dashboard: true,
    alt: altOf(
      'Install',
      'install Xomoni in your browser. It runs as an extension in Chrome, Edge or Brave, on your own computer. No X password. Free and open source.',
    ),
  },
  risks: {
    label: 'Risks',
    headline: 'Before you start:',
    accent: 'the risks',
    subline:
      'What to know before Xomoni acts on your X account: X’s rules, the risk that remains, and what Xomoni never does.',
    facts: ['You approve every deletion', 'Deletions on X are permanent'],
    dashboard: false,
    alt: altOf(
      'Risks',
      'before you start, the risks. What to know before Xomoni acts on your X account: X’s rules, the risk that remains, and what Xomoni never does. You approve every deletion, and deletions on X are permanent.',
    ),
  },
  privacy: {
    label: 'Privacy Policy',
    headline: 'Your posts and likes',
    accent: 'stay on your computer',
    subline: 'An account is optional. Without one, nothing is sent to us at all.',
    facts: ['No ads', 'No selling of data', 'No tracking cookies'],
    dashboard: false,
    alt: altOf(
      'Privacy Policy',
      'your posts and likes stay on your computer. An account is optional, and without one nothing is sent to us at all. No ads, no selling of data, no tracking cookies.',
    ),
  },
  terms: {
    label: 'Terms of Use',
    headline: 'Use it on your',
    accent: 'own account',
    subline: 'You decide what to delete and when. Deletions on X are permanent, and Xomoni comes with no warranty.',
    facts: ['Free and open source', 'MIT license'],
    dashboard: false,
    alt: altOf(
      'Terms of Use',
      'use it on your own account. You decide what to delete and when. Deletions on X are permanent, and Xomoni comes with no warranty. Free and open source, MIT license.',
    ),
  },
};
