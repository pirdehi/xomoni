'use client';
// The dashboard's frame (#245, docs/reports/2026-11/DASHBOARD-PLAN-2026-11-19.md): every place in a sidebar on a
// computer, a bottom bar on a phone, and the account and period pickers on every page, kept in the address. While the
// brand book is on, My Brand Book comes first in every menu, and its pages sit in the same menus (#544). On Fluent UI
// (ADR-0019).
import {
  Badge,
  Button,
  Menu,
  MenuItemLink,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Select,
  makeStyles,
  mergeClasses,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import {
  Comment20Regular,
  DataTrending20Regular,
  DocumentBulletList20Regular,
  DocumentText20Regular,
  type FluentIcon,
  Heart20Regular,
  History20Regular,
  Home20Regular,
  Laptop20Regular,
  Library20Regular,
  MoreHorizontal20Regular,
  People20Regular,
  Search20Regular,
  Settings20Regular,
  ShieldCheckmark20Regular,
  Sparkle20Regular,
} from '@fluentui/react-icons';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { MY_BRAND_BOOK } from '@/modules/brand/ui/menu-entry';
import { PERIODS, type Period, type Scope, parseScope, scopeQuery } from '../domain/scope';
import { GROUPS, SECTIONS, type Section, type SectionId, sectionHref } from '../domain/sections';

/** Each place's icon. */
export const SECTION_ICON: Record<SectionId, FluentIcon> = {
  overview: Home20Regular,
  audience: People20Regular,
  content: DocumentText20Regular,
  engagement: Heart20Regular,
  reports: DocumentBulletList20Regular,
  reach: DataTrending20Regular,
  library: Library20Regular,
  comments: Comment20Regular,
  cleanup: Sparkle20Regular,
  watch: Search20Regular,
  activity: History20Regular,
  health: ShieldCheckmark20Regular,
  browsers: Laptop20Regular,
  settings: Settings20Regular,
};

/** The phone's bottom bar: the three places people open most, and *More* for the rest. */
const PHONE_BAR: readonly { id: SectionId; label: string; icon: FluentIcon }[] = [
  { id: 'overview', label: 'Overview', icon: Home20Regular },
  { id: 'audience', label: 'Insights', icon: DataTrending20Regular },
  { id: 'comments', label: 'Comments', icon: Comment20Regular },
];

/** Wide enough for the sidebar beside the page. */
const WIDE = '@media (min-width: 1024px)';
/** Narrower than that: a phone or a small tablet, with the bottom bar. */
const NARROW = '@media (max-width: 1023.98px)';
/** A phone: the pickers share a row under the live state. */
const PHONE = '@media (max-width: 639.98px)';
// Every style that differs by width is set only inside these queries, never as a base value a query overrides. Fluent's
// atomic classes are shared across the site, and a shared `display: none` inserted again after the queries would win
// over them: in a production build after a client-side navigation, the sidebar stayed hidden that way (#245).

const useStyles = makeStyles({
  frame: {
    boxSizing: 'border-box',
    display: 'grid',
    width: '100%',
    // The header's width and side padding, so the sidebar lines up with the logo.
    maxWidth: '1152px',
    margin: '0 auto',
    [PHONE]: { padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalL} 96px` },
    '@media (min-width: 640px) and (max-width: 1023.98px)': {
      padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalXXL} 96px`,
    },
    [NARROW]: { gridTemplateColumns: 'minmax(0, 1fr)', rowGap: tokens.spacingVerticalXXL },
    [WIDE]: {
      gridTemplateColumns: '200px minmax(0, 1fr)',
      columnGap: '40px',
      padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXL}`,
    },
  },
  sidebar: {
    [NARROW]: { display: 'none' },
    [WIDE]: {
      display: 'flex',
      flexDirection: 'column',
      rowGap: tokens.spacingVerticalL,
      position: 'sticky',
      top: '88px',
      alignSelf: 'start',
    },
  },
  group: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS, margin: 0, padding: 0 },
  groupLabel: {
    ...typographyStyles.caption1Strong,
    margin: `0 0 ${tokens.spacingVerticalXS}`,
    paddingInline: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground3,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  item: { listStyleType: 'none' },
  link: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalSNudge} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground2,
    textDecorationLine: 'none',
    ...typographyStyles.body1,
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover, color: tokens.colorNeutralForeground1 },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  current: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontWeight: tokens.fontWeightSemibold,
    ':hover': { backgroundColor: tokens.colorBrandBackground2Hover, color: tokens.colorBrandForeground2 },
  },
  linkLabel: { flexGrow: 1 },
  main: { minWidth: 0, display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXL },
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalL,
  },
  heading: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS, minWidth: 0 },
  title: { ...typographyStyles.title2, margin: 0, color: tokens.colorNeutralForeground1 },
  summary: { ...typographyStyles.body1, margin: 0, color: tokens.colorNeutralForeground3 },
  // On a phone the two pickers share a row, each half of it, under the live state.
  pickers: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    [PHONE]: { width: '100%' },
  },
  picker: { [PHONE]: { flex: '1 1 140px' } },
  live: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    ...typographyStyles.caption1,
    color: tokens.colorNeutralForeground3,
  },
  dot: {
    width: '8px',
    height: '8px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralForeground4,
  },
  dotOn: { backgroundColor: tokens.colorPaletteGreenForeground1 },
  liveRow: { [PHONE]: { flexBasis: '100%' } },
  // On a phone, the other places of the current group, as a row of links above the page.
  tabs: {
    gap: tokens.spacingHorizontalS,
    overflowX: 'auto',
    margin: 0,
    padding: 0,
    [NARROW]: { display: 'flex' },
    [WIDE]: { display: 'none' },
  },
  tab: {
    flexShrink: 0,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusCircular,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground2,
    textDecorationLine: 'none',
    ...typographyStyles.caption1Strong,
  },
  tabCurrent: {
    backgroundColor: tokens.colorBrandBackground2,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke2}`,
    color: tokens.colorBrandForeground2,
  },
  phoneBar: {
    position: 'fixed',
    insetInline: 0,
    bottom: 0,
    zIndex: 20,
    gridTemplateColumns: 'repeat(4, 1fr)',
    paddingBottom: 'env(safe-area-inset-bottom)',
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    [NARROW]: { display: 'grid' },
    [WIDE]: { display: 'none' },
  },
  phoneItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '2px',
    minHeight: '56px',
    border: 'none',
    background: 'none',
    color: tokens.colorNeutralForeground3,
    textDecorationLine: 'none',
    ...typographyStyles.caption2,
    cursor: 'pointer',
  },
  phoneCurrent: { color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold },
  // With My Brand Book first, the bar has five items.
  phoneBarFive: { gridTemplateColumns: 'repeat(5, 1fr)' },
});

/**
 * The scope in the address, and a function that changes it in place. A change is given the scope as the address holds
 * it at that moment, not as the page last drew it, and writes the address at once (#452): a second change made before
 * the page draws the first builds on it, so both land. The scope lives only in the browser (the server never reads
 * it), so the native history API is enough; Next.js's router follows it, and `useSearchParams` updates.
 */
export function useScope(): [Scope, (change: (current: Scope) => Scope) => void] {
  const params = useSearchParams();
  const scope = parseScope(new URLSearchParams(params.toString()));
  const change = (update: (current: Scope) => Scope) => {
    // A place's own answers in the address (such as Cleanup's plan, #235) stay; only the scope changes.
    const merged = new URLSearchParams(window.location.search);
    const next = update(parseScope(merged));
    merged.delete('account');
    merged.delete('period');
    for (const [key, value] of new URLSearchParams(scopeQuery(next))) merged.set(key, value);
    const query = merged.toString();
    const { pathname } = window.location;
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  return [scope, change];
}

/** The place a page of the dashboard's frame shows: one of the dashboard's own, or My Brand Book (#544). */
export type FramePlace = SectionId | 'brand';

/**
 * The dashboard's menus around a page (#245, #544): every place in the sidebar on a computer, in four groups, with
 * *Soon* on places not built yet, and the bottom bar on a phone (*Overview, Insights, Comments, More*). While the brand
 * book is on (`brandBook`), My Brand Book comes first in the sidebar, the bar and *More*, marked as the current place
 * (`aria-current="true"`) on any of its pages, whose own tabs mark the page. `current` marks the place shown;
 * `query` (the account and period, without `?`) rides on every link to a place of the dashboard. The page itself is
 * `children`, which brings its own heading. {@link DashboardFrame} puts a dashboard place in it; My Brand Book's pages
 * use it as it is.
 */
export function DashboardLayout({
  current,
  query = '',
  brandBook = false,
  children,
}: {
  current: FramePlace;
  query?: string;
  brandBook?: boolean;
  children: ReactNode;
}) {
  const s = useStyles();
  const currentGroup = current === 'brand' ? null : (SECTIONS.find((x) => x.id === current)?.group ?? null);
  const BrandIcon = MY_BRAND_BOOK.icon;
  const onBrand = current === 'brand';

  return (
    <div className={s.frame}>
      <nav className={s.sidebar} aria-label="Dashboard" data-print="hide">
        {brandBook && (
          <ul className={s.group}>
            <li className={s.item}>
              <Link
                href={MY_BRAND_BOOK.href}
                className={mergeClasses(s.link, onBrand && s.current)}
                aria-current={onBrand ? 'true' : undefined}
              >
                <BrandIcon aria-hidden />
                <span className={s.linkLabel}>{MY_BRAND_BOOK.label}</span>
              </Link>
            </li>
          </ul>
        )}
        {GROUPS.map((group) => (
          <div key={group.id}>
            {group.id !== 'overview' && <p className={s.groupLabel}>{group.label}</p>}
            <ul className={s.group}>
              {SECTIONS.filter((item) => item.group === group.id).map((item) => {
                const Icon = SECTION_ICON[item.id];
                const isCurrent = item.id === current;
                return (
                  <li key={item.id} className={s.item}>
                    <Link
                      href={sectionHref(item.id, query)}
                      className={mergeClasses(s.link, isCurrent && s.current)}
                      aria-current={isCurrent ? 'page' : undefined}
                    >
                      <Icon aria-hidden />
                      <span className={s.linkLabel}>{item.label}</span>
                      {!item.ready && (
                        <Badge appearance="tint" color="informative" size="small">
                          Soon
                        </Badge>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={s.main}>{children}</div>

      <nav
        className={mergeClasses(s.phoneBar, brandBook && s.phoneBarFive)}
        aria-label="Dashboard, on a phone"
        data-print="hide"
      >
        {brandBook && (
          <Link
            href={MY_BRAND_BOOK.href}
            className={mergeClasses(s.phoneItem, onBrand && s.phoneCurrent)}
            aria-current={onBrand ? 'true' : undefined}
          >
            <BrandIcon aria-hidden />
            {MY_BRAND_BOOK.shortLabel}
          </Link>
        )}
        {PHONE_BAR.map((item) => {
          const Icon = item.icon;
          const inGroup = SECTIONS.find((x) => x.id === item.id)?.group === currentGroup;
          return (
            <Link
              key={item.id}
              href={sectionHref(item.id, query)}
              className={mergeClasses(s.phoneItem, inGroup && s.phoneCurrent)}
              aria-current={item.id === current ? 'page' : undefined}
            >
              <Icon aria-hidden />
              {item.label}
            </Link>
          );
        })}
        <Menu positioning="above-end">
          <MenuTrigger disableButtonEnhancement>
            <Button appearance="transparent" className={s.phoneItem} icon={<MoreHorizontal20Regular />}>
              More
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {brandBook && (
                <MenuItemLink href={MY_BRAND_BOOK.href} icon={<BrandIcon />}>
                  {MY_BRAND_BOOK.label}
                </MenuItemLink>
              )}
              {SECTIONS.map((item) => {
                const Icon = SECTION_ICON[item.id];
                return (
                  <MenuItemLink key={item.id} href={sectionHref(item.id, query)} icon={<Icon />}>
                    {item.label}
                  </MenuItemLink>
                );
              })}
            </MenuList>
          </MenuPopover>
        </Menu>
      </nav>
    </div>
  );
}

/**
 * The frame around every place of the dashboard (#245), in {@link DashboardLayout}'s menus:
 * - the current group's places as a row of links on a phone;
 * - the place's title and purpose, the account and period pickers (kept in the address), and whether the page is
 *   live.
 * Links keep the account and period. While the brand book is on (`brandBook`), My Brand Book comes first in the menus
 * (#544).
 */
export function DashboardFrame({
  section,
  accounts,
  live,
  brandBook = false,
  children,
}: {
  section: Section;
  /** The X accounts to pick from. */
  accounts: readonly string[];
  /** Whether the live feed is connected. */
  live: boolean;
  /** Whether the brand book is on: My Brand Book first in every menu (#544). */
  brandBook?: boolean;
  children: ReactNode;
}) {
  const s = useStyles();
  const [scope, setScope] = useScope();
  const query = scopeQuery(scope);
  const siblings = SECTIONS.filter((other) => other.group === section.group);
  // An account the address names but no job here ran on (an old link, another device's) is still what the page
  // shows, so the picker names it rather than showing nothing.
  const choices =
    scope.account && !accounts.includes(scope.account)
      ? [...accounts, scope.account].sort((a, b) => a.localeCompare(b))
      : accounts;

  return (
    <DashboardLayout current={section.id} query={query} brandBook={brandBook}>
      {siblings.length > 1 && (
        <nav aria-label={GROUPS.find((g) => g.id === section.group)?.label} data-print="hide">
          <ul className={s.tabs}>
            {siblings.map((item) => (
              <li key={item.id} className={s.item}>
                <Link
                  href={sectionHref(item.id, query)}
                  className={mergeClasses(s.tab, item.id === section.id && s.tabCurrent)}
                  aria-current={item.id === section.id ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className={s.toolbar}>
        <div className={s.heading}>
          <h1 className={s.title}>{section.label}</h1>
          <p className={s.summary}>{section.summary}</p>
        </div>
        <div className={s.pickers} data-print="hide">
          <span className={mergeClasses(s.live, s.liveRow)} role="status">
            <span className={mergeClasses(s.dot, live && s.dotOn)} aria-hidden />
            {live ? 'Live' : 'Connecting…'}
          </span>
          <Select
            className={s.picker}
            aria-label="X account"
            value={scope.account ?? ''}
            onChange={(_, data) => setScope((current) => ({ ...current, account: data.value || null }))}
          >
            <option value="">All accounts</option>
            {choices.map((handle) => (
              <option key={handle} value={handle}>
                @{handle}
              </option>
            ))}
          </Select>
          <Select
            className={s.picker}
            aria-label="Period"
            value={scope.period}
            onChange={(_, data) => setScope((current) => ({ ...current, period: data.value as Period }))}
          >
            {PERIODS.map((period) => (
              <option key={period.id} value={period.id}>
                {period.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {children}
    </DashboardLayout>
  );
}
