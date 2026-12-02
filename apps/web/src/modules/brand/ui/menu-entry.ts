// My Brand Book in the dashboard's menus (#544): its words, its address and its icon, for the dashboard's sidebar,
// bottom bar and *More* menu, which show it first while the brand book is on. The dashboard imports it from here, so
// the brand book's own names stay in this module.
import { BookStar20Regular, type FluentIcon } from '@fluentui/react-icons';
import { BRAND_ROUTES } from '../domain/routes';

export type { BrandCard, NextStep } from '../domain/journey';

/** My Brand Book as a place of the dashboard. */
export const MY_BRAND_BOOK: {
  readonly label: string;
  /** The phone's bottom bar has room for one short word. */
  readonly shortLabel: string;
  readonly href: string;
  readonly icon: FluentIcon;
} = {
  label: 'My Brand Book',
  shortLabel: 'Brand',
  href: BRAND_ROUTES.root,
  icon: BookStar20Regular,
};
