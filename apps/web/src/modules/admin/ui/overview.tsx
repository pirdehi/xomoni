'use client';

import { makeStyles, mergeClasses, tokens, typographyStyles } from '@fluentui/react-components';
import { ColumnChart } from '@/modules/dashboard/ui/charts';
import { formatNumber } from '../domain/format';
import type { BrandFunnel } from '../domain/brand-journey';
import { signupSeries, tierLabel, type Overview } from '../domain/overview';
import { BrandFunnelCard } from './brand-funnel';
import { ConsolePage, LoadFailed } from './page-frame';

/**
 * A paper card in Sky material (ADR-0064), with a 1 px soft edge rather than a shadow. Its corner is the class
 * `sky-squircle` from `sky.css`: the panel's 28 px as a squircle, or the round corner that draws the same weight where a
 * browser has no `corner-shape`, which a corner set here would outrank.
 */
const CARD = {
  boxShadow: '0 0 0 1px var(--sky-line-soft)',
  backgroundColor: tokens.colorNeutralBackground1,
} as const;

const useStyles = makeStyles({
  tiles: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
    gap: tokens.spacingHorizontalM,
    margin: 0,
  },
  tile: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXL}`,
    ...CARD,
  },
  tileLabel: { ...typographyStyles.caption1Strong, color: tokens.colorNeutralForeground2 },
  // Gloock, Sky material's display face: only ever at 32 px or more, and at its one weight.
  tileValue: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontFamily: 'var(--sky-font-display)',
    fontSize: '40px',
    fontWeight: 400,
    lineHeight: 1.1,
    fontVariantNumeric: 'tabular-nums',
  },
  tileNote: { ...typographyStyles.caption1, margin: 0, color: tokens.colorNeutralForeground3 },
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingHorizontalXL,
    ...CARD,
    minWidth: 0,
  },
  heading: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  columns: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: tokens.spacingHorizontalM,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    ...typographyStyles.body1,
    '& th, & td': {
      textAlign: 'start',
      padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    },
    '& td:last-child, & th:last-child': { textAlign: 'end', fontVariantNumeric: 'tabular-nums' },
  },
  muted: { margin: 0, color: tokens.colorNeutralForeground3 },
});

/** One number with its label and, below, what it is out of. */
function Tile({ label, value, note }: { label: string; value: number; note?: string }) {
  const s = useStyles();
  return (
    <div className={mergeClasses(s.tile, 'sky-squircle')} role="group" aria-label={label}>
      <span className={s.tileLabel}>{label}</span>
      <p className={s.tileValue} data-tile-value="">
        {formatNumber(value)}
      </p>
      {note && <p className={s.tileNote}>{note}</p>}
    </div>
  );
}

/** A small two-column table: a name and a count, with a heading and an empty state. */
function CountTable({
  title,
  head,
  rows,
  empty,
}: {
  title: string;
  head: readonly [string, string];
  rows: readonly (readonly [string, number])[];
  empty: string;
}) {
  const s = useStyles();
  return (
    <section className={mergeClasses(s.section, 'sky-squircle')} aria-label={title}>
      <h2 className={s.heading}>{title}</h2>
      {rows.length === 0 ? (
        <p className={s.muted}>{empty}</p>
      ) : (
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">{head[0]}</th>
              <th scope="col">{head[1]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, count]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{formatNumber(count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/**
 * The console's overview (#516): accounts, browsers, jobs and emails as tiles, the brand journey's funnel by stage
 * (#545, with its table view), sign-ups per day for the last 30 days as columns (the dashboard's chart, with its hover
 * and table view), and the Xomoni versions and plans in use. `overview` and `funnel` are null when the database
 * couldn't give them; each fails alone.
 */
export function ConsoleOverview({
  overview,
  funnel,
  today,
}: {
  overview: Overview | null;
  funnel: BrandFunnel | null;
  today: string;
}) {
  const s = useStyles();
  if (!overview) {
    return (
      <ConsolePage title="Overview">
        <LoadFailed what="the overview" />
        <BrandFunnelCard funnel={funnel} />
      </ConsolePage>
    );
  }
  const { users, devices, jobs, emails } = overview;
  return (
    <ConsolePage title="Overview" description="Xomoni accounts, their brand journeys, browsers and jobs, right now.">
      <div className={s.tiles}>
        <Tile label="Accounts" value={users.total} note={`${formatNumber(users.confirmed)} confirmed`} />
        <Tile label="New in 7 days" value={users.new7d} note={`${formatNumber(users.new30d)} in 30 days`} />
        <Tile label="Signed in, 30 days" value={users.signedIn30d} />
        <Tile label="With two-step verification" value={users.withMfa} />
        <Tile label="Suspended" value={users.banned} />
        <Tile
          label="Browsers connected"
          value={devices.total}
          note={`${formatNumber(devices.active7d)} active in 7 days`}
        />
        <Tile label="Jobs running" value={jobs.running} note={`${formatNumber(jobs.waiting)} waiting`} />
        <Tile label="Jobs finished, 7 days" value={jobs.finished7d} note={`${formatNumber(jobs.total)} in all`} />
        <Tile
          label="Weekly email"
          value={emails.weekly}
          note={`${formatNumber(emails.healthAlerts)} with X warnings`}
        />
      </div>
      <BrandFunnelCard funnel={funnel} />
      <section className={mergeClasses(s.section, 'sky-squircle')} aria-label="Sign-ups per day">
        <h2 className={s.heading}>Sign-ups per day, last 30 days</h2>
        <ColumnChart points={signupSeries(overview.signups, today)} label="Sign-ups" today={today} />
      </section>
      <div className={s.columns}>
        <CountTable
          title="Xomoni versions in use"
          head={['Version', 'Browsers']}
          rows={devices.versions.map((v) => [v.version, v.devices] as const)}
          empty="No browser connected yet."
        />
        <CountTable
          title="Plans"
          head={['Plan', 'Accounts']}
          rows={overview.plans.map((p) => [tierLabel(p.tier), p.accounts] as const)}
          empty="No plan yet."
        />
      </div>
    </ConsolePage>
  );
}
