// The person's brand in the dashboard's menus (#544, #565, #630): while the brand book is on, the menu opens with the
// journey, then the *My brand* group (My Brand Book, My Discovery, My Analyses, My Calendar, My Content
// and My Cloud, Calendar and Content coming), and the phone's bottom bar holds the roadmap, the brand book, the tests
// and the analyses. The dashboard imports them from here, so the brand's own names stay in this module. Where each place leads
// is the domain's (`brandMenu`), for the server's switches; a place whose page this build lacks is never a link. The
// channels coming in the dashboard's *My Channels* group (#676), LinkedIn and Instagram, come from here too, as their
// pages are this module's.
import {
  BookStar20Regular,
  Briefcase20Regular,
  Camera20Regular,
  CalendarLtr20Regular,
  ChatSparkle20Regular,
  ClipboardTaskListLtr20Regular,
  Cloud20Regular,
  Compose20Regular,
  DataPie20Regular,
  type FluentIcon,
  Map20Regular,
} from '@fluentui/react-icons';
import {
  type BrandMenuSwitches,
  type BrandTab,
  type BrandTabId,
  type ComingChannel,
  type ComingChannelId,
  SWITCHES_OFF,
  brandMenu,
} from '../domain/menu';

export type { BrandCard, NextStep } from '../domain/journey';
export type { BrandMenuSwitches, BrandPlaceStatus, BrandTabId, ComingChannelId } from '../domain/menu';

/** The menu's group for the person's brand, first while the brand book is on. */
export const MY_BRAND_GROUP = 'My brand';

/** The mark beside a place that is coming: its page says what it will hold. */
export const COMING_LABEL = 'Coming';

/**
 * The mark beside a place that isn't open: a channel coming in *My Channels* (#676), which links to its page that says
 * so, or a place of My brand whose page this build lacks, shown and never a link.
 */
export const SOON_LABEL = 'Soon';

/** One place of the person's brand in the menus, with its icon. */
export interface BrandPlace extends BrandTab {
  readonly icon: FluentIcon;
}

/** A channel coming in *My Channels* (#676), with its icon: a plain picture, never the platform's logo. */
export interface ChannelPlace extends ComingChannel {
  readonly icon: FluentIcon;
}

/** The person's brand in the menus: the guides, the *My brand* group, and the phone's bar. */
export interface BrandPlaces {
  /** Journey, before the group (Xomoni, the brand agent, is its round button since #748). */
  readonly guides: readonly BrandPlace[];
  /** The *My brand* group, in the founder's order. */
  readonly places: readonly BrandPlace[];
  /** The phone's bottom bar, before *More*: Roadmap, My Brand Book, My Discovery and My Analyses. */
  readonly phoneBar: readonly BrandPlace[];
  /** LinkedIn and Instagram, marked *Soon*, last in the dashboard's *My Channels* group (#676). */
  readonly channels: readonly ChannelPlace[];
}

const ICONS: Readonly<Record<BrandTabId, FluentIcon>> = {
  roadmap: Map20Regular,
  coach: ChatSparkle20Regular,
  book: BookStar20Regular,
  tests: ClipboardTaskListLtr20Regular,
  analyses: DataPie20Regular,
  calendar: CalendarLtr20Regular,
  content: Compose20Regular,
  cloud: Cloud20Regular,
};

/** The channels' icons: plain pictures, as the site shows no platform's logo. */
const CHANNEL_ICONS: Readonly<Record<ComingChannelId, FluentIcon>> = {
  linkedin: Briefcase20Regular,
  instagram: Camera20Regular,
};

/** The places in the phone's bottom bar, in order: the ones a person opens most. */
const PHONE_BAR: readonly BrandTabId[] = ['roadmap', 'book', 'tests', 'analyses'];

/** The person's brand in the menus for the server's `switches`, each place with its icon. */
export function brandPlaces(switches: BrandMenuSwitches = SWITCHES_OFF): BrandPlaces {
  const menu = brandMenu(switches);
  const withIcon = (tab: BrandTab): BrandPlace => ({ ...tab, icon: ICONS[tab.id] });
  const guides = menu.guides.map(withIcon);
  const places = menu.places.map(withIcon);
  const all = [...guides, ...places];
  return {
    guides,
    places,
    phoneBar: PHONE_BAR.flatMap((id) => all.filter((place) => place.id === id)),
    channels: menu.channels.map((channel) => ({ ...channel, icon: CHANNEL_ICONS[channel.id] })),
  };
}
