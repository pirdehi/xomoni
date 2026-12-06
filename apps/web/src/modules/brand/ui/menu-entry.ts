// The person's brand in the dashboard's menus (#544, #565): while the brand book is on, the menu's *My brand* group
// comes first, with the roadmap, the brand book, the tests, the analyses and the coach, and the phone's bottom bar
// holds the roadmap, the brand book and the coach. The dashboard imports them from here, so the brand's own names stay
// in this module. A place whose page this build lacks is never a link (`brandTabs`).
import {
  BookStar20Regular,
  ChatSparkle20Regular,
  ClipboardTaskListLtr20Regular,
  DataPie20Regular,
  type FluentIcon,
  Map20Regular,
} from '@fluentui/react-icons';
import { type BrandTabId, brandTabs } from '../domain/journey';

export type { BrandCard, BrandTabId, NextStep } from '../domain/journey';

/** The menu's group for the person's brand, first while the brand book is on. */
export const MY_BRAND_GROUP = 'My brand';

/** One place of the person's brand in the menus. */
export interface BrandPlace {
  readonly id: BrandTabId;
  readonly label: string;
  /** Its page, or null while this build lacks it: shown, never a link. */
  readonly href: string | null;
  readonly icon: FluentIcon;
}

const ICONS: Readonly<Record<BrandTabId, FluentIcon>> = {
  roadmap: Map20Regular,
  book: BookStar20Regular,
  tests: ClipboardTaskListLtr20Regular,
  analyses: DataPie20Regular,
  coach: ChatSparkle20Regular,
};

/** The *My brand* group's places, in order: Roadmap, Brand book, Tests, Analyses, Coach. */
export const BRAND_PLACES: readonly BrandPlace[] = brandTabs().map((tab) => ({ ...tab, icon: ICONS[tab.id] }));

/** The places in the phone's bottom bar, before *More*: Roadmap, Brand book and Coach (#565). */
export const BRAND_PHONE_BAR: readonly BrandPlace[] = BRAND_PLACES.filter((place) =>
  (['roadmap', 'book', 'coach'] as const).some((id) => id === place.id),
);
