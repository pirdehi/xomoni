'use client';
// My Brand Book as a section of the dashboard (#544): its pages sit in the dashboard's own menus, with My Brand Book
// marked as the current place, and its tabs (the overview, the brand book, the tests, the analyses and the coach) above
// the page.
// A tab whose page isn't in this build yet is shown, as *Soon*, but is never a link. The start page and a test in
// progress keep their own focused page, without the menus. On Fluent UI (ADR-0019).
import { Badge, makeStyles, mergeClasses, tokens, typographyStyles } from '@fluentui/react-components';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DashboardLayout } from '@/modules/dashboard/ui/dashboard-frame';
import { DashboardMain } from '@/modules/dashboard/ui/dashboard-shell';
import { type BrandTabId, brandTabs } from '../domain/journey';

const useStyles = makeStyles({
  tabs: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
    margin: 0,
    padding: 0,
  },
  item: { listStyleType: 'none' },
  tab: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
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
});

/**
 * My Brand Book's tabs: links to the pages in this build, *Soon* for the others, the current one marked: as the page
 * itself, or (`within`) as the tab of a page under it.
 */
function BrandTabs({ current, within }: { current: BrandTabId; within: boolean }) {
  const s = useStyles();
  return (
    <nav aria-label="My Brand Book" data-print="hide">
      <ul className={s.tabs}>
        {brandTabs().map((tab) =>
          tab.href ? (
            <li key={tab.id} className={s.item}>
              <Link
                href={tab.href}
                className={mergeClasses(s.tab, s.link, tab.id === current && s.current)}
                aria-current={tab.id === current ? (within ? 'true' : 'page') : undefined}
              >
                {tab.label}
              </Link>
            </li>
          ) : (
            <li key={tab.id} className={s.item}>
              <span className={mergeClasses(s.tab, s.soon)}>
                {tab.label}
                <Badge appearance="tint" color="informative" size="small">
                  Soon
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
 * A page of My Brand Book inside the dashboard: the dashboard's `<main>` and menus with My Brand Book current, the
 * section's tabs with `tab` current, and the page, which brings its own heading. `within` is for a page under a tab,
 * such as a test's result under Tests.
 */
export function MyBrandBookSection({
  tab,
  within = false,
  children,
}: {
  tab: BrandTabId;
  within?: boolean;
  children: ReactNode;
}) {
  const s = useStyles();
  return (
    <DashboardMain>
      <DashboardLayout current="brand" brandBook>
        <BrandTabs current={tab} within={within} />
        <div className={s.page}>{children}</div>
      </DashboardLayout>
    </DashboardMain>
  );
}
