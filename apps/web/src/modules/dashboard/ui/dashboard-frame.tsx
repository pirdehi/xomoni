'use client';
// The dashboard's frame (#245, docs/reports/2026-11/DASHBOARD-PLAN-2026-11-19.md): every place in a sidebar on a
// computer, a bottom bar on a phone, and the account and period pickers on every page, kept in the address. While the
// brand book is on, the menus are brand first (#565, #630, #676): the roadmap and the brand coach, then *My brand* (My
// Brand Book, My Discovery, My Analyses, My Calendar, My Content and My Cloud, Calendar and Content coming), then *My Channels* (Report across
// every channel, X as a disclosure that holds X's places, then LinkedIn and Instagram, marked *Soon*), then *Account*;
// *My brand* and *My Channels* fold under their headings, *My brand* open and *My Channels* and X closed until the
// person changes them (`menu-folds.ts`);
// the phone's bar holds Roadmap, My Brand Book, My Discovery, My Analyses and More, and the brand's pages sit in the same
// menus. While it is off, the menus are as they were. On Fluent UI (ADR-0019).
import {
  Badge,
  Button,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItem,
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
  Chat20Regular,
  ChevronDown16Regular,
  ChevronDown20Regular,
  ChevronRight16Regular,
  ChevronRight20Regular,
  Comment20Regular,
  DataBarVertical20Regular,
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
import { type ReactNode, useId } from 'react';
import { useBrandPlaces } from '@/modules/brand/ui/brand-menu';
import { PlaceLink } from '@/modules/brand/ui/place-link';
import {
  type BrandPlace,
  type BrandTabId,
  COMING_LABEL,
  type ChannelPlace,
  type ComingChannelId,
  MY_BRAND_GROUP,
  SOON_LABEL,
} from '@/modules/brand/ui/menu-entry';
import {
  ACCOUNT_GROUP,
  CHANNELS_REPORT,
  MY_CHANNELS_LABEL,
  X_CHANNEL_LABEL,
  X_PLACES,
  brandFirstWords,
  isXPlace,
} from '../domain/channels';
import { PERIODS, type Period, type Scope, parseScope, scopeQuery } from '../domain/scope';
import { GROUPS, SECTIONS, type Section, type SectionId, sectionHref } from '../domain/sections';
import { useMenuFold } from './menu-folds';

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
  // Brand first (#630): five columns, Roadmap, My Brand Book, My Discovery, My Analyses and More, whose names may take two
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
  // My Channels (#676): X's disclosure, a button that looks like the links around it.
  disclosure: {
    width: '100%',
    border: 'none',
    backgroundColor: 'transparent',
    cursor: 'pointer',
    textAlign: 'start',
    fontFamily: 'inherit',
  },
  // X open: the open channel, as the sketch's blue, quieter than the current page's.
  disclosureOpen: {
    backgroundColor: tokens.colorSubtleBackgroundSelected,
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
  },
  // X holds the current page: its name in the brand's colour, open or closed.
  disclosureHolds: { color: tokens.colorBrandForeground2, fontWeight: tokens.fontWeightSemibold },
  // X's places, indented under it along a thin line.
  nested: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    margin: `${tokens.spacingVerticalXXS} 0 0 18px`,
    padding: `0 0 0 ${tokens.spacingHorizontalS}`,
    borderInlineStartWidth: tokens.strokeWidthThin,
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: tokens.colorNeutralStroke2,
  },
  // Beside Report's name: whose report it is.
  hint: { ...typographyStyles.caption1, color: tokens.colorNeutralForeground3 },
  // In More, on a phone: X's places, indented under it.
  menuNested: { paddingInlineStart: '40px' },
  // A group's heading that folds it: the heading's own look, as a button the width of the sidebar, with a chevron.
  foldHeading: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    width: '100%',
    paddingBlock: tokens.spacingVerticalXXS,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    textAlign: 'start',
    fontFamily: 'inherit',
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover, color: tokens.colorNeutralForeground1 },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  // A folded group that holds the current page: its heading in the brand's colour, so the person sees where they are.
  foldHolds: { color: tokens.colorBrandForeground2 },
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
 * The place a page of the dashboard's frame shows: one of the dashboard's own; one of the person's brand (#544, #565),
 * as the page itself or, with `within`, as a page under it, such as a test's result under Tests; or a channel coming in
 * *My Channels* (#676), LinkedIn or Instagram.
 */
export type FramePlace =
  SectionId | { readonly brand: BrandTabId; readonly within?: boolean } | { readonly channel: ComingChannelId };

/** The brand place `current` names, if it names one. */
function brandPlaceOf(current: FramePlace): { readonly brand: BrandTabId; readonly within?: boolean } | null {
  return typeof current === 'object' && 'brand' in current ? current : null;
}

/** `aria-current` for a channel coming in *My Channels* (#676): its own page. */
function channelCurrent(current: FramePlace, id: ComingChannelId): 'page' | undefined {
  return typeof current === 'object' && 'channel' in current && current.channel === id ? 'page' : undefined;
}

/** Whether the page is one of X's places (#676), which X's disclosure holds. */
function holdsX(current: FramePlace): boolean {
  return typeof current === 'string' && isXPlace(current);
}

/** Whether the page is one *My Channels* holds: the report, one of X's places, or a channel coming. */
function holdsChannel(current: FramePlace): boolean {
  return (
    current === CHANNELS_REPORT.section || holdsX(current) || (typeof current === 'object' && 'channel' in current)
  );
}

/**
 * A group's heading that folds it (founder, 2026-12-13): a native button, so a click, Enter or Space opens or closes
 * the group in place. Closed while it holds the current page, it shows in the brand's colour.
 */
function FoldHeading({
  label,
  open,
  holdsCurrent,
  controls,
  onToggle,
}: {
  label: string;
  open: boolean;
  holdsCurrent: boolean;
  controls: string;
  onToggle: () => void;
}) {
  const s = useStyles();
  return (
    <button
      type="button"
      className={mergeClasses(s.groupLabel, s.foldHeading, !open && holdsCurrent && s.foldHolds)}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      <span className={s.linkLabel}>{label}</span>
      {open ? <ChevronDown16Regular aria-hidden /> : <ChevronRight16Regular aria-hidden />}
    </button>
  );
}

/** `aria-current` for a brand place: the page itself, or `true` for a page under it. */
function brandCurrent(current: FramePlace, id: BrandTabId): 'page' | 'true' | undefined {
  const brand = brandPlaceOf(current);
  if (brand?.brand !== id) return undefined;
  return brand.within ? 'true' : 'page';
}

/**
 * One dashboard place as a sidebar link, keeping the account and period (`query`); `bare` leaves out its icon, for X's
 * places under X's disclosure (#676).
 */
function SectionLink({
  item,
  current,
  query,
  bare = false,
}: {
  item: Section;
  current: FramePlace;
  query: string;
  bare?: boolean;
}) {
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
        {!bare && <Icon aria-hidden />}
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
        <PlaceLink
          href={place.href}
          reload={place.reload}
          className={mergeClasses(s.link, mark && s.current)}
          aria-current={mark}
        >
          <Icon aria-hidden />
          <span className={s.linkLabel}>{place.label}</span>
          {place.status === 'coming' && (
            <Badge appearance="tint" color="informative" size="small">
              {COMING_LABEL}
            </Badge>
          )}
        </PlaceLink>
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

/** The dashboard places `ids` names, in that order. */
function sectionsOf(ids: readonly SectionId[]): Section[] {
  return ids.flatMap((id) => SECTIONS.filter((section) => section.id === id));
}

/**
 * *My Channels* in the sidebar (#676), folded under its heading and closed until the person opens it: Report, across
 * every channel; X, a disclosure button that shows X's places indented under it (closed until the person opens it,
 * toggled by a click, Enter or Space, never leaving the page); then the channels coming, LinkedIn and Instagram, marked
 * *Soon*, each linking to its page. Both folds keep the person's choice for the tab (`menu-folds.ts`).
 */
function ChannelsGroup({
  current,
  query,
  channels,
}: {
  current: FramePlace;
  query: string;
  channels: readonly ChannelPlace[];
}) {
  const s = useStyles();
  const group = useMenuFold('channels');
  const x = useMenuFold('x');
  const xHolds = holdsX(current);
  const groupId = useId();
  const placesId = useId();
  const reportCurrent = current === CHANNELS_REPORT.section;
  return (
    <div>
      <FoldHeading
        label={MY_CHANNELS_LABEL}
        open={group.open}
        holdsCurrent={holdsChannel(current)}
        controls={groupId}
        onToggle={group.toggle}
      />
      {/* Hidden by the attribute alone: a class's `display` would show it again. */}
      <ul id={groupId} className={group.open ? s.group : undefined} hidden={!group.open}>
        <li className={s.item}>
          <Link
            href={sectionHref(CHANNELS_REPORT.section, query)}
            className={mergeClasses(s.link, reportCurrent && s.current)}
            aria-current={reportCurrent ? 'page' : undefined}
          >
            <DataBarVertical20Regular aria-hidden />
            <span className={s.linkLabel}>
              {CHANNELS_REPORT.label} <span className={s.hint}>{CHANNELS_REPORT.hint}</span>
            </span>
          </Link>
        </li>
        <li className={s.item}>
          <button
            type="button"
            className={mergeClasses(s.link, s.disclosure, x.open && s.disclosureOpen, xHolds && s.disclosureHolds)}
            aria-expanded={x.open}
            aria-controls={placesId}
            onClick={x.toggle}
          >
            <Chat20Regular aria-hidden />
            <span className={s.linkLabel}>{X_CHANNEL_LABEL}</span>
            {x.open ? <ChevronDown20Regular aria-hidden /> : <ChevronRight20Regular aria-hidden />}
          </button>
          {/* Hidden by the attribute alone: a class's `display` would show it again. */}
          <ul id={placesId} className={x.open ? s.nested : undefined} hidden={!x.open}>
            {sectionsOf(X_PLACES).map((item) => (
              <SectionLink key={item.id} item={item} current={current} query={query} bare />
            ))}
          </ul>
        </li>
        {channels.map((channel) => {
          const Icon = channel.icon;
          const mark = channelCurrent(current, channel.id);
          return (
            <li key={channel.id} className={s.item}>
              <Link href={channel.href} className={mergeClasses(s.link, mark && s.current)} aria-current={mark}>
                <Icon aria-hidden />
                <span className={s.linkLabel}>{channel.label}</span>
                <Badge appearance="tint" color="informative" size="small">
                  {SOON_LABEL}
                </Badge>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * *My Channels* in the phone's *More* (#676), in the sidebar's order: Report; X, an item that shows or hides X's places
 * under it without closing the menu (the sidebar's X fold: closed until the person opens it); then LinkedIn and
 * Instagram, marked *Soon*.
 */
function ChannelsMenuGroup({
  current,
  query,
  channels,
}: {
  current: FramePlace;
  query: string;
  channels: readonly ChannelPlace[];
}) {
  const s = useStyles();
  const x = useMenuFold('x');
  const placesId = useId();
  return (
    <MenuGroup>
      <MenuDivider />
      <MenuGroupHeader>{MY_CHANNELS_LABEL}</MenuGroupHeader>
      <MenuItemLink
        href={sectionHref(CHANNELS_REPORT.section, query)}
        icon={<DataBarVertical20Regular />}
        className={s.menuTouch}
        aria-current={current === CHANNELS_REPORT.section ? 'page' : undefined}
        secondaryContent={CHANNELS_REPORT.hint}
      >
        {CHANNELS_REPORT.label}
      </MenuItemLink>
      <MenuItem
        persistOnClick
        icon={<Chat20Regular />}
        className={s.menuTouch}
        aria-expanded={x.open}
        aria-controls={placesId}
        onClick={x.toggle}
        secondaryContent={x.open ? <ChevronDown20Regular aria-hidden /> : <ChevronRight20Regular aria-hidden />}
      >
        {X_CHANNEL_LABEL}
      </MenuItem>
      <MenuGroup id={placesId} aria-label={X_CHANNEL_LABEL}>
        {x.open &&
          sectionsOf(X_PLACES).map((item) => (
            <MenuItemLink
              key={item.id}
              href={sectionHref(item.id, query)}
              className={mergeClasses(s.menuTouch, s.menuNested)}
              aria-current={item.id === current ? 'page' : undefined}
            >
              {item.label}
            </MenuItemLink>
          ))}
      </MenuGroup>
      {channels.map((channel) => {
        const Icon = channel.icon;
        return (
          <MenuItemLink
            key={channel.id}
            href={channel.href}
            icon={<Icon />}
            className={s.menuTouch}
            aria-current={channelCurrent(current, channel.id)}
            secondaryContent={SOON_LABEL}
          >
            {channel.label}
          </MenuItemLink>
        );
      })}
    </MenuGroup>
  );
}

/**
 * The brand-first menus (#565, #630, #676). In the sidebar: the roadmap and the brand coach; *My brand* (My Brand Book,
 * My Discovery, My Analyses, My Calendar, My Content and My Cloud, Calendar and Content marked *Coming*), open until folded; *My Channels*
 * (Report, X with its places, LinkedIn and Instagram), closed until opened; then *Account* (Browsers, Settings and the
 * account page). On a phone, the bar holds
 * Roadmap, My Brand Book, My Discovery and My Analyses, and *More* everything else by the same groups, its current place
 * marked, and *More* itself marked while the page is one it holds. Where each brand place leads is the server's
 * switches' (`useBrandPlaces`).
 */
function BrandFirstMenus({ current, query }: { current: FramePlace; query: string }) {
  const s = useStyles();
  const { guides, places, phoneBar, channels } = useBrandPlaces();
  const inBar = phoneBar.some((place) => brandCurrent(current, place.id));
  const inMore = [...guides, ...places].filter((place) => place.href && !phoneBar.some((bar) => bar.id === place.id));
  const brand = useMenuFold('brand');
  const brandId = useId();
  const brandHolds = places.some((place) => brandCurrent(current, place.id));
  return (
    <>
      <nav className={mergeClasses(s.sidebar, s.sidebarScroll)} aria-label="Dashboard" data-print="hide">
        <ul className={s.group}>
          {guides.map((place) => (
            <BrandLink key={place.id} place={place} current={current} />
          ))}
        </ul>
        <div>
          <FoldHeading
            label={MY_BRAND_GROUP}
            open={brand.open}
            holdsCurrent={brandHolds}
            controls={brandId}
            onToggle={brand.toggle}
          />
          <ul id={brandId} className={brand.open ? s.group : undefined} hidden={!brand.open}>
            {places.map((place) => (
              <BrandLink key={place.id} place={place} current={current} />
            ))}
          </ul>
        </div>
        <ChannelsGroup current={current} query={query} channels={channels} />
        <div>
          <p className={s.groupLabel}>{ACCOUNT_GROUP.label}</p>
          <ul className={s.group}>
            {sectionsOf(ACCOUNT_GROUP.sections).map((item) => (
              <SectionLink key={item.id} item={item} current={current} query={query} />
            ))}
            <li className={s.item}>
              <Link href={ACCOUNT_PAGE.href} className={s.link}>
                <PersonCircle20Regular aria-hidden />
                <span className={s.linkLabel}>{ACCOUNT_PAGE.label}</span>
              </Link>
            </li>
          </ul>
        </div>
      </nav>
      <nav className={mergeClasses(s.phoneBar, s.phoneBarFive)} aria-label="Dashboard, on a phone" data-print="hide">
        {phoneBar.map((place) => {
          const Icon = place.icon;
          const mark = brandCurrent(current, place.id);
          return place.href ? (
            <PlaceLink
              key={place.id}
              href={place.href}
              reload={place.reload}
              className={mergeClasses(s.phoneItem, s.phoneItemWrap, mark && s.phoneCurrent)}
              aria-current={mark}
            >
              <Icon aria-hidden />
              {place.label}
            </PlaceLink>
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
              <ChannelsMenuGroup current={current} query={query} channels={channels} />
              <MenuGroup>
                <MenuDivider />
                <MenuGroupHeader>{ACCOUNT_GROUP.label}</MenuGroupHeader>
                {sectionsOf(ACCOUNT_GROUP.sections).map((item) => {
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
                <MenuItemLink href={ACCOUNT_PAGE.href} icon={<PersonCircle20Regular />} className={s.menuTouch}>
                  {ACCOUNT_PAGE.label}
                </MenuItemLink>
              </MenuGroup>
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
 * Links keep the account and period. While the brand book is on (`brandBook`), the menus are brand first (#565), the
 * row of places on a phone has touch targets of at least 44 px, and Reports is *Report*, across every channel (#676),
 * with no row of places and in none of X's.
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
  // Brand first (#676), the report is no place of X's: it has no row of its own, and X's rows leave it out.
  const siblings = SECTIONS.filter(
    (other) => other.group === section.group && !(brandBook && (other.id === 'reports' || section.id === 'reports')),
  );
  const words = brandBook ? brandFirstWords(section) : section;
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
          <h1 className={s.title}>{words.label}</h1>
          <p className={s.summary}>{words.summary}</p>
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
