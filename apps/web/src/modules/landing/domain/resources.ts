// Resources (#688): the landing page at `/resources` for what Xomoni publishes on knowing a brand and showing it, in
// three channels, the blog, the podcast and videos. Nothing is published yet, so each channel's list is empty and says
// so honestly, and nothing is invented to fill it. A post, an episode or a video is added to its channel's list here,
// newest first; the page then shows it in place of the empty state. Pure: the words, the lists and the rules, no React.

/** The page's address. */
export const RESOURCES_PATH = '/resources';

/** The three channels, in the page's order. Each is also its section's anchor on the page (`/resources#blog`). */
export const RESOURCE_CHANNEL_IDS = ['blog', 'podcast', 'videos'] as const;

/** One channel's id. */
export type ResourceChannelId = (typeof RESOURCE_CHANNEL_IDS)[number];

/** One published piece: an article, an episode or a video. */
export interface ResourceItem {
  title: string;
  /** One or two sentences on what it gives the reader. */
  summary: string;
  /** Where it is read, heard or watched: a page of xomoni.com, or an `https:` address. */
  href: string;
  /** When it was published, as an ISO 8601 date (`2027-01-15`). */
  published: string;
}

/** What a channel says while it has nothing yet. */
export interface EmptyState {
  /** The first sentence, said strongly. */
  title: string;
  /** What comes, and where. */
  body: string;
}

/** One channel of the page: its card, its section and its list. */
export interface ResourceChannel {
  id: ResourceChannelId;
  name: string;
  /** One line on the channel's card. */
  line: string;
  empty: EmptyState;
  /** What is published, newest first. Empty until the first piece is out. */
  items: readonly ResourceItem[];
}

/** The page's own words. */
export const RESOURCES_PAGE = {
  kicker: 'Resources',
  title: 'Learn to build your brand',
  lead: 'Articles, conversations and videos on knowing your brand and showing it: on LinkedIn, on X and wherever you work.',
  /** The chip on a channel with nothing published yet. */
  soon: 'Coming soon',
  /** The page's `<title>`, before the site's own suffix. */
  metaTitle: 'Resources',
  /** The page's description for search results and link previews, under 160 characters. */
  description:
    'Xomoni’s blog, podcast and videos on knowing your brand and showing it, on LinkedIn, on X and wherever you work. The first ones are on their way.',
} as const;

/** The three channels, each empty until its first piece is published. */
export const RESOURCE_CHANNELS: readonly ResourceChannel[] = [
  {
    id: 'blog',
    name: 'Blog',
    line: 'Short, practical articles you can use the same day.',
    empty: {
      title: 'The first articles are being written.',
      body: 'They will appear here, newest first.',
    },
    items: [],
  },
  {
    id: 'podcast',
    name: 'Podcast',
    line: 'Conversations with people who built a name of their own.',
    empty: {
      title: 'The first episodes are being recorded.',
      body: 'Listen here or in your podcast app.',
    },
    items: [],
  },
  {
    id: 'videos',
    name: 'Videos',
    line: 'Walkthroughs of Xomoni and of the ideas behind it.',
    empty: {
      title: 'The first videos are being made.',
      body: 'Watch them here, with captions.',
    },
    items: [],
  },
];

/** Whether a channel has published anything yet: until it has, its card says *Coming soon* and its section says why. */
export function channelLive(channel: Pick<ResourceChannel, 'items'>): boolean {
  return channel.items.length > 0;
}

/**
 * A channel's pieces as the page lists them: newest first, and only those whose address is a page of xomoni.com or an
 * `https:` address, so a mistyped entry never becomes a link to a script or another scheme.
 */
export function channelItems(channel: Pick<ResourceChannel, 'items'>): ResourceItem[] {
  return channel.items
    .filter((item) => /^\/(?!\/)/.test(item.href) || /^https:\/\/[^/\s]+/.test(item.href))
    .sort((a, b) => b.published.localeCompare(a.published));
}
