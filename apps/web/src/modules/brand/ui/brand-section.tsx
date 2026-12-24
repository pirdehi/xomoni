'use client';
// The person's brand as the first section of the dashboard (#544, #565, #630): its pages sit in the dashboard's own
// menus, brand first, with the page's place marked current, and, on a phone or a small tablet, where the sidebar isn't
// shown, the *My brand* group's places as tabs above the page (Brand Book, Discovery, Analysis, Calendar, Content
// and Cloud, Calendar and Content marked *Coming*), each at least 44 px tall. A place whose page isn't
// in this build yet is shown, as *Soon*, but is never a link. The start page, a test in progress and the interview keep their own focused page,
// without the menus. The pages of the channels coming in *My Channels* (#676) sit in the same menus with their channel
// marked current, without My brand's tabs, as they aren't My brand's. On Fluent UI (ADR-0019).
import { Badge, makeStyles, mergeClasses, tokens, typographyStyles } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { DashboardLayout } from '@/modules/dashboard/ui/dashboard-frame';
import { DashboardMain } from '@/modules/dashboard/ui/dashboard-shell';
import type { BrandTabId, ComingChannelId } from '../domain/menu';
import { useBrandPlaces } from './brand-menu';
import { COMING_LABEL, SOON_LABEL } from './menu-entry';
import { PlaceLink } from './place-link';

/** Wide enough for the dashboard's sidebar, which lists the same places: the tabs are only for narrower screens. */
const WIDE = '@media (min-width: 1024px)';

/** Narrower than `WIDE`: where the tabs show. */
const NARROW = '@media (max-width: 1023.98px)';

const useStyles = makeStyles({
  // Each `display` sits in its own media query, never one outside them: after a move between pages, Griffel adds a
  // page's new rules to the document's head, before the styles the server sent in its body, so a `display: flex` of
  // those would outrank a later `display: none` for wide screens and show the tabs beside the sidebar (#617).
  tabs: {
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
    margin: 0,
    padding: 0,
    [NARROW]: { display: 'flex' },
    [WIDE]: { display: 'none' },
  },
  item: { listStyleType: 'none' },
  tab: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    boxSizing: 'border-box',
    minHeight: '44px',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalL}`,
    borderRadius: tokens.borderRadiusCircular,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground2,
    textDecorationLine: 'none',
    ...typographyStyles.body1Strong,
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  link: {
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover, color: tokens.colorNeutralForeground1 },
  },
  current: {
    backgroundColor: tokens.colorBrandBackground2,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke2}`,
    color: tokens.colorBrandForeground2,
  },
  soon: {
    color: tokens.colorNeutralForeground3,
    border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke2}`,
  },
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXL,
    minWidth: 0,
    maxWidth: '800px',
  },
  // Your brand book's outline (#760): the steps in a row and the book open on two pages need more than a column.
  wide: { maxWidth: '1120px' },
});

/**
 * The *My brand* group's places as tabs, on a phone or a small tablet: links to their pages (a coming place's says what
 * it will hold, and is marked *Coming*), *Soon* for a page this build lacks, the current one marked: as the page
 * itself, or (`within`) as the tab of a page under it. The roadmap and the brand coach are in the phone's bar and its
 * *More*.
 */
function BrandTabs({ current, within }: { current: BrandTabId; within: boolean }) {
  const s = useStyles();
  const { places } = useBrandPlaces();
  return (
    <nav aria-label="My brand" data-print="hide">
      <ul className={s.tabs}>
        {places.map((tab) =>
          tab.href ? (
            <li key={tab.id} className={s.item}>
              <PlaceLink
                href={tab.href}
                reload={tab.reload}
                className={mergeClasses(s.tab, s.link, tab.id === current && s.current)}
                aria-current={tab.id === current ? (within ? 'true' : 'page') : undefined}
              >
                {tab.label}
                {tab.status === 'coming' && (
                  <Badge appearance="tint" color="informative" size="small">
                    {COMING_LABEL}
                  </Badge>
                )}
              </PlaceLink>
            </li>
          ) : (
            <li key={tab.id} className={s.item}>
              <span className={mergeClasses(s.tab, s.soon)}>
                {tab.label}
                <Badge appearance="tint" color="informative" size="small">
                  {SOON_LABEL}
                </Badge>
              </span>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

/**
 * A page of the person's brand inside the dashboard: the dashboard's `<main>` and brand-first menus with `tab`'s place
 * current, the tabs on a phone with `tab` current, and the page, which brings its own heading. `within` is for a page
 * under a place that isn't the place's own page, such as a test's results under Analysis, or the four tests under
 * Discovery while it leads to the five. Where each place leads comes from the nearest `BrandMenuProvider`.
 */
export function MyBrandBookSection({
  tab,
  within = false,
  tabs = true,
  wide = false,
  children,
}: {
  tab: BrandTabId;
  within?: boolean;
  /** Whether the page may be wider than the brand pages' column: your brand book's page (#760), for its outline. */
  wide?: boolean;
  /**
   * Whether the phone's tabs show above the page. Your journey leaves them out (#736): its map comes first on a phone,
   * as the founder approved it, and the same places are in the phone's bar and its *More*.
   */
  tabs?: boolean;
  children: ReactNode;
}) {
  const s = useStyles();
  return (
    <DashboardMain>
      <DashboardLayout current={{ brand: tab, within }} brandBook>
        {tabs && <BrandTabs current={tab} within={within} />}
        <div className={mergeClasses(s.page, wide && s.wide)}>{children}</div>
      </DashboardLayout>
    </DashboardMain>
  );
}

/**
 * The page of a channel coming in *My Channels* (#676), LinkedIn or Instagram, inside the dashboard: the dashboard's
 * `<main>` and brand-first menus with `channel` current, and the page, which brings its own heading. No My brand tabs
 * on a phone: the channel is in *More*, under *My Channels*.
 */
export function ChannelSection({ channel, children }: { channel: ComingChannelId; children: ReactNode }) {
  const s = useStyles();
  return (
    <DashboardMain>
      <DashboardLayout current={{ channel }} brandBook>
        <div className={s.page}>{children}</div>
      </DashboardLayout>
    </DashboardMain>
  );
}
