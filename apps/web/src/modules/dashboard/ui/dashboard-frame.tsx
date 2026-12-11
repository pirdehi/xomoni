'use client';
// The dashboard's frame (#245, docs/reports/2026-11/DASHBOARD-PLAN-2026-11-19.md): every place in a sidebar on a
// computer, a bottom bar on a phone, and the account and period pickers on every page, kept in the address. While the
// brand book is on, the menus are brand first (#565, #630): the roadmap and the brand coach, then *My brand* (My Brand
// Book, My Tests, My Analyses, My Calendar and My Content, the last two coming), then *Tools for X* with every place
// about X, then *Account*; the phone's bar holds Roadmap, My Brand Book, My Tests, My Analyses and More, and the brand's
// pages sit in the same menus. While it is off, the menus are as they were. On Fluent UI (ADR-0019).
import {
  Badge,
  Button,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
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
  PersonCircle20Regular,
  Search20Regular,
  Settings20Regular,
  ShieldCheckmark20Regular,
  Sparkle20Regular,
} from '@fluentui/react-icons';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useBrandPlaces } from '@/modules/brand/ui/brand-menu';
import {
  type BrandPlace,
  type BrandTabId,
  COMING_LABEL,
  MY_BRAND_GROUP,
  SOON_LABEL,
} from '@/modules/brand/ui/menu-entry';
import { PERIODS, type Period, type Scope, parseScope, scopeQuery } from '../domain/scope';
import { BRAND_FIRST_GROUPS, GROUPS, SECTIONS, type Section, type SectionId, sectionHref } from '../domain/sections';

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

/** The account page (`modules/auth`'s `/account`), last in the brand-first menu's *Account* group (#565). */
const ACCOUNT_PAGE = { label: 'Your account', href: '/account' } as const;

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
  // Brand first (#630): five columns, Roadmap, My Brand Book, My Tests, My Analyses and More, whose names may take two
  // lines on a narrow phone.
  phoneBarFive: { gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' },
  phoneItemWrap: { minWidth: 0, textAlign: 'center', paddingInline: '2px', overflowWrap: 'anywhere' },
  // Brand first (#565): a place whose page this build lacks is shown, never a link.
  soonLink: { color: tokens.colorNeutralForeground3, ':hover': { backgroundColor: 'transparent' } },
  // Brand first (#565): touch targets of at least 44 px on a phone, the row of places and More's items.
  tabTouch: { [NARROW]: { display: 'inline-flex', alignItems: 'center', minHeight: '44px', boxSizing: 'border-box' } },
  menuTouch: { [NARROW]: { minHeight: '44px' } },
  // Brand first (#565): the sidebar's three groups can be taller than a laptop's screen; it scrolls on its own.
  sidebarScroll: {
    [WIDE]: { maxHeight: 'calc(100vh - 104px)', overflowY: 'auto', paddingBottom: tokens.spacingVerticalL },
  },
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

/**
 * The place a page of the dashboard's frame shows: one of the dashboard's own, or one of the person's brand (#544,
 * #565), as the page itself or, with `within`, as a page under it, such as a test's result under Tests.
 */
export type FramePlace = SectionId | { readonly brand: BrandTabId; readonly within?: boolean };

/** The brand place `current` names, if it names one. */
function brandPlaceOf(current: FramePlace): { readonly brand: BrandTabId; readonly within?: boolean } | null {
  return typeof current === 'object' ? current : null;
}

/** `aria-current` for a brand place: the page itself, or `true` for a page under it. */
function brandCurrent(current: FramePlace, id: BrandTabId): 'page' | 'true' | undefined {
  const brand = brandPlaceOf(current);
  if (brand?.brand !== id) return undefined;
  return brand.within ? 'true' : 'page';
}

/** One dashboard place as a sidebar link, keeping the account and period (`query`). */
function SectionLink({ item, current, query }: { item: Section; current: FramePlace; query: string }) {
  const s = useStyles();
  const Icon = SECTION_ICON[item.id];
  const isCurrent = item.id === current;
  return (
    <li className={s.item}>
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
}

/**
 * One place of the person's brand as a sidebar link, marked *Coming* when its page says what it will hold (#630), or,
 * while this build lacks its page, its name marked *Soon*, never a link.
 */
function BrandLink({ place, current }: { place: BrandPlace; current: FramePlace }) {
  const s = useStyles();
  const Icon = place.icon;
  const mark = brandCurrent(current, place.id);
  return (
    <li className={s.item}>
      {place.href ? (
        <Link href={place.href} className={mergeClasses(s.link, mark && s.current)} aria-current={mark}>
          <Icon aria-hidden />
          <span className={s.linkLabel}>{place.label}</span>
          {place.status === 'coming' && (
            <Badge appearance="tint" color="informative" size="small">
              {COMING_LABEL}
            </Badge>
          )}
        </Link>
      ) : (
        <span className={mergeClasses(s.link, s.soonLink)}>
          <Icon aria-hidden />
          <span className={s.linkLabel}>{place.label}</span>
          <Badge appearance="tint" color="informative" size="small">
            {SOON_LABEL}
          </Badge>
        </span>
      )}
    </li>
  );
}

/** The menus as they were before the brand book, and while it is off: the dashboard's four groups (#245). */
function DashboardMenus({ current, query }: { current: FramePlace; query: string }) {
  const s = useStyles();
  const currentGroup = SECTIONS.find((x) => x.id === current)?.group ?? null;
  return (
    <>
      <nav className={s.sidebar} aria-label="Dashboard" data-print="hide">
        {GROUPS.map((group) => (
          <div key={group.id}>
            {group.id !== 'overview' && <p className={s.groupLabel}>{group.label}</p>}
            <ul className={s.group}>
              {SECTIONS.filter((item) => item.group === group.id).map((item) => (
                <SectionLink key={item.id} item={item} current={current} query={query} />
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <nav className={s.phoneBar} aria-label="Dashboard, on a phone" data-print="hide">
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
    </>
  );
}

/**
 * The brand-first menus (#565, #630). In the sidebar: the roadmap and the brand coach; *My brand* (My Brand Book, My
 * Tests, My Analyses, My Calendar and My Content, the last two marked *Coming*); *Tools for X* with every place about
 * X; then *Account* (Browsers, Settings and the account page). On a phone, the bar holds Roadmap, My Brand Book, My
 * Tests and My Analyses, and *More* everything else by the same groups, its current place marked, and *More* itself
 * marked while the page is one it holds. Where each brand place leads is the server's switches' (`useBrandPlaces`).
 */
function BrandFirstMenus({ current, query }: { current: FramePlace; query: string }) {
  const s = useStyles();
  const { guides, places, phoneBar } = useBrandPlaces();
  const inBar = phoneBar.some((place) => brandCurrent(current, place.id));
  const inMore = [...guides, ...places].filter((place) => place.href && !phoneBar.some((bar) => bar.id === place.id));
  const sectionsOf = (ids: readonly SectionId[]) =>
    ids.flatMap((id) => SECTIONS.filter((section) => section.id === id));
  return (
    <>
      <nav className={mergeClasses(s.sidebar, s.sidebarScroll)} aria-label="Dashboard" data-print="hide">
        <ul className={s.group}>
          {guides.map((place) => (
            <BrandLink key={place.id} place={place} current={current} />
          ))}
        </ul>
        <div>
          <p className={s.groupLabel}>{MY_BRAND_GROUP}</p>
          <ul className={s.group}>
            {places.map((place) => (
              <BrandLink key={place.id} place={place} current={current} />
            ))}
          </ul>
        </div>
        {BRAND_FIRST_GROUPS.map((group) => (
          <div key={group.id}>
            <p className={s.groupLabel}>{group.label}</p>
            <ul className={s.group}>
              {sectionsOf(group.sections).map((item) => (
                <SectionLink key={item.id} item={item} current={current} query={query} />
              ))}
              {group.id === 'account' && (
                <li className={s.item}>
                  <Link href={ACCOUNT_PAGE.href} className={s.link}>
                    <PersonCircle20Regular aria-hidden />
                    <span className={s.linkLabel}>{ACCOUNT_PAGE.label}</span>
                  </Link>
                </li>
              )}
            </ul>
          </div>
        ))}
      </nav>
      <nav className={mergeClasses(s.phoneBar, s.phoneBarFive)} aria-label="Dashboard, on a phone" data-print="hide">
        {phoneBar.map((place) => {
          const Icon = place.icon;
          const mark = brandCurrent(current, place.id);
          return place.href ? (
            <Link
              key={place.id}
              href={place.href}
              className={mergeClasses(s.phoneItem, s.phoneItemWrap, mark && s.phoneCurrent)}
              aria-current={mark}
            >
              <Icon aria-hidden />
              {place.label}
            </Link>
          ) : (
            <span key={place.id} className={mergeClasses(s.phoneItem, s.phoneItemWrap, s.soonLink)}>
              <Icon aria-hidden />
              {place.label}
            </span>
          );
        })}
        <Menu positioning={{ position: 'above', align: 'end', autoSize: 'height' }}>
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="transparent"
              className={mergeClasses(s.phoneItem, s.phoneItemWrap, !inBar && s.phoneCurrent)}
              icon={<MoreHorizontal20Regular />}
            >
              More
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuGroup>
                <MenuGroupHeader>{MY_BRAND_GROUP}</MenuGroupHeader>
                {inMore.map((place) => {
                  const Icon = place.icon;
                  return (
                    <MenuItemLink
                      key={place.id}
                      href={place.href ?? ''}
                      icon={<Icon />}
                      className={s.menuTouch}
                      aria-current={brandCurrent(current, place.id)}
                      secondaryContent={place.status === 'coming' ? COMING_LABEL : undefined}
                    >
                      {place.label}
                    </MenuItemLink>
                  );
                })}
              </MenuGroup>
              {BRAND_FIRST_GROUPS.map((group) => (
                <MenuGroup key={group.id}>
                  <MenuDivider />
                  <MenuGroupHeader>{group.label}</MenuGroupHeader>
                  {sectionsOf(group.sections).map((item) => {
                    const Icon = SECTION_ICON[item.id];
                    return (
                      <MenuItemLink
                        key={item.id}
                        href={sectionHref(item.id, query)}
                        icon={<Icon />}
                        className={s.menuTouch}
                        aria-current={item.id === current ? 'page' : undefined}
                      >
                        {item.label}
                      </MenuItemLink>
                    );
                  })}
                  {group.id === 'account' && (
                    <MenuItemLink href={ACCOUNT_PAGE.href} icon={<PersonCircle20Regular />} className={s.menuTouch}>
                      {ACCOUNT_PAGE.label}
                    </MenuItemLink>
                  )}
                </MenuGroup>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
      </nav>
    </>
  );
}

/**
 * The dashboard's menus around a page (#245, #565): every place in the sidebar on a computer and the bottom bar on a
 * phone. While the brand book is on (`brandBook`), the menus are brand first ({@link BrandFirstMenus}); while it is off,
 * as they were: four groups, and the bar's *Overview, Insights, Comments, More*. `current` marks the place shown, one
 * of the dashboard's or of the person's brand; `query` (the account and period, without `?`) rides on every link to a
 * place of the dashboard. The page itself is `children`, which brings its own heading. {@link DashboardFrame} puts a
 * dashboard place in it; the brand's pages use it as it is.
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
  return (
    <div className={s.frame}>
      {brandBook ? (
        <BrandFirstMenus current={current} query={query} />
      ) : (
        <DashboardMenus current={current} query={query} />
      )}
      <div className={s.main}>{children}</div>
    </div>
  );
}

/**
 * The frame around every place of the dashboard (#245), in {@link DashboardLayout}'s menus:
 * - the current group's places as a row of links on a phone;
 * - the place's title and purpose, the account and period pickers (kept in the address), and whether the page is
 *   live.
 * Links keep the account and period. While the brand book is on (`brandBook`), the menus are brand first (#565), and
 * the row of places on a phone has touch targets of at least 44 px.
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
  /** Whether the brand book is on: the menus brand first (#565). */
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
                  className={mergeClasses(s.tab, brandBook && s.tabTouch, item.id === section.id && s.tabCurrent)}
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
