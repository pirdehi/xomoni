// The tools for LinkedIn and X that help a person run their brand on the networks themselves (#548). Each has a status:
// *available on X today*, only for what the extension ships on X (the cleanup, the numbers and replies, the archive and
// the vault), or *coming*, which names no date. LinkedIn is coming, through its official export and APIs only. A tool
// that would post or reply in the person's name says that each one waits for their approval and goes out only through
// the network's official API. Pure.

/** Where a tool stands: shipped on X in the extension, or coming. */
export type ToolStatus = 'x-today' | 'coming';

/** Each status as its chip says it. */
export const TOOL_STATUS_LABEL: Readonly<Record<ToolStatus, string>> = {
  'x-today': 'Available on X today',
  coming: 'Coming',
};

/** One tool, as the home page lists it. */
export interface Tool {
  /** A stable key for the page, never shown. */
  id: 'history' | 'activity' | 'replies' | 'archive' | 'linkedin';
  title: string;
  body: string;
  status: ToolStatus;
}

/** The tools, what works on X today first. */
export const TOOLS: readonly Tool[] = [
  {
    id: 'history',
    title: 'Your post history',
    body: 'Find what you have posted on X, even past the 3,200 posts your profile shows, and clean up what no longer fits your brand: posts, replies, reposts or likes, by date and with keep rules, after a preview and a backup.',
    status: 'x-today',
  },
  {
    id: 'activity',
    title: 'Your activity, at a glance',
    body: 'Your numbers day by day, the replies you get and what is said about you: in the extension, and on xomoni.com if you choose.',
    status: 'x-today',
  },
  {
    id: 'archive',
    title: 'Your archive, kept safe',
    body: 'Ask X for your archive and keep X’s own files in a vault on your computer, with an export you can open without Xomoni. None of it reaches our servers.',
    status: 'x-today',
  },
  {
    id: 'replies',
    title: 'Replies, from one place',
    body: 'Answer the comments and replies you get from Xomoni. Each reply goes out only after you approve it, and only through the network’s official API.',
    status: 'coming',
  },
  {
    id: 'linkedin',
    title: 'LinkedIn',
    body: 'The same help on LinkedIn, only through LinkedIn’s official data export and APIs. Xomoni never runs on LinkedIn’s pages, and nothing is posted without your approval.',
    status: 'coming',
  },
];

/** Whether a tool works today, on X. */
export function isAvailableToday(tool: Tool): boolean {
  return tool.status === 'x-today';
}
