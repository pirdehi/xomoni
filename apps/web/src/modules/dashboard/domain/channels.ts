// My Channels (#676, the founder's sketch of 2026-12-12): the dashboard's places in the menu while the brand book is on,
// after the person's own brand. First **Report**, one report across every channel (today the dashboard's Reports, as
// only X has data); then **X**, a disclosure that holds X's own places; then the channels coming, LinkedIn and
// Instagram, whose pages are `modules/brand`'s. Then **Account**: the browsers Xomoni works in and its settings. Every
// place keeps its address; only the groups change. While the brand book is off, the menu is `GROUPS`, as before. Pure.
import type { Section, SectionId } from './sections';

/** The group's heading in the menus. */
export const MY_CHANNELS_LABEL = 'My Channels';

/**
 * The report across every channel, first in *My Channels*: the dashboard's Reports place, at its own address
 * (`/dashboard/reports`), with words that say it covers every channel and that only X has data today.
 */
export const CHANNELS_REPORT = {
  section: 'reports',
  label: 'Report',
  /** Beside its name in the menus: whose report it is. */
  hint: 'All channels',
  summary: 'One report across all your channels, to keep or share. Today only X has data, so it reports on X.',
} as const satisfies { section: SectionId; label: string; hint: string; summary: string };

/** X in *My Channels*: the name of its disclosure. */
export const X_CHANNEL_LABEL = 'X';

/**
 * X's places, under its disclosure in *My Channels*, in the dashboard's order: every place about X but the report,
 * which leads the group for every channel.
 */
export const X_PLACES: readonly SectionId[] = [
  'overview',
  'audience',
  'content',
  'engagement',
  'reach',
  'library',
  'comments',
  'cleanup',
  'watch',
  'activity',
  'health',
];

/** *Account*, after *My Channels*: the browsers Xomoni works in and its settings, then the account page. */
export const ACCOUNT_GROUP = {
  label: 'Account',
  sections: ['browsers', 'settings'],
} as const satisfies { label: string; sections: readonly SectionId[] };

/** Every dashboard place of the brand-first menu, in its order: the report, X's places, then the account's. */
export const BRAND_FIRST_SECTIONS: readonly SectionId[] = [
  CHANNELS_REPORT.section,
  ...X_PLACES,
  ...ACCOUNT_GROUP.sections,
];

/** Whether a place is one of X's, under its disclosure: what opens it when the page is one of them. */
export function isXPlace(id: SectionId): boolean {
  return X_PLACES.includes(id);
}

/**
 * A place's heading and sentence while the brand book is on: the report says it covers every channel; every other
 * place keeps its own. While the brand book is off, every place keeps its own, Reports included.
 */
export function brandFirstWords(section: Section): { label: string; summary: string } {
  if (section.id === CHANNELS_REPORT.section) return { label: CHANNELS_REPORT.label, summary: CHANNELS_REPORT.summary };
  return { label: section.label, summary: section.summary };
}
