'use client';

import { Button, makeStyles, mergeClasses, tokens, typographyStyles } from '@fluentui/react-components';
import { DataLine16Regular, Table16Regular } from '@fluentui/react-icons';
import { useState } from 'react';
import { STAGE_LABELS } from '../domain/brand';
import { percentOf, type BrandFunnel } from '../domain/brand-journey';
import { formatNumber } from '../domain/format';
import { LoadFailed } from './page-frame';

const useStyles = makeStyles({
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingHorizontalXL,
    // A paper card with a soft 1 px edge; its 28 px squircle corner is the class `sky-squircle` (Sky material, ADR-0064).
    boxShadow: '0 0 0 1px var(--sky-line-soft)',
    backgroundColor: tokens.colorNeutralBackground1,
    minWidth: 0,
  },
  heading: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  note: { ...typographyStyles.caption1, margin: 0, color: tokens.colorNeutralForeground3 },
  bars: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, margin: 0, padding: 0 },
  row: {
    display: 'grid',
    gridTemplateColumns: 'minmax(120px, 220px) minmax(0, 1fr)',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    listStyleType: 'none',
    '@media (max-width: 600px)': { gridTemplateColumns: 'minmax(0, 1fr)', rowGap: tokens.spacingVerticalXXS },
  },
  label: { ...typographyStyles.body1, color: tokens.colorNeutralForeground1, overflowWrap: 'anywhere' },
  track: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, minWidth: 0 },
  // Sky material (ADR-0064): night bars on a soft-line track that stands for every account, Sky's 4 px corner on both.
  rail: {
    display: 'block',
    flex: '0 0 60%',
    height: '12px',
    overflow: 'hidden',
    backgroundColor: 'var(--sky-line-soft)',
    borderRadius: tokens.borderRadiusMedium,
  },
  bar: {
    display: 'block',
    height: '100%',
    backgroundColor: 'var(--sky-night)',
    borderRadius: tokens.borderRadiusMedium,
  },
  value: {
    ...typographyStyles.caption1,
    color: tokens.colorNeutralForeground2,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  tableBox: {
    overflowX: 'auto',
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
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
    '& td:not(:first-child), & th:not(:first-child)': { textAlign: 'end', fontVariantNumeric: 'tabular-nums' },
  },
  caption: { ...typographyStyles.caption1, textAlign: 'start', color: tokens.colorNeutralForeground3 },
  rowHead: { fontWeight: tokens.fontWeightRegular },
  toggle: { alignSelf: 'flex-start' },
});

/** The funnel's title: the region's name, and the table's caption. */
const TITLE = 'Brand journey by stage';

/**
 * The brand journey as a funnel (#545), on the overview: for each of the eight stages, how many accounts reached it (a
 * bar, with the number and its share of every account), and how many are at it now; *Show as table* gives the same
 * numbers as a table, as the dashboard's charts do. `funnel` is null when the database couldn't give it.
 */
export function BrandFunnelCard({ funnel }: { funnel: BrandFunnel | null }) {
  const s = useStyles();
  const [table, setTable] = useState(false);
  if (!funnel) {
    return (
      <section className={mergeClasses(s.section, 'sky-squircle')} aria-label={TITLE}>
        <h2 className={s.heading}>{TITLE}</h2>
        <LoadFailed what="the brand funnel" />
      </section>
    );
  }
  const widest = Math.max(1, ...funnel.stages.map((stage) => stage.reached));
  return (
    <section className={mergeClasses(s.section, 'sky-squircle')} aria-label={TITLE}>
      <h2 className={s.heading}>{TITLE}</h2>
      <p className={s.note}>
        {`Of ${formatNumber(funnel.total)} ${funnel.total === 1 ? 'account' : 'accounts'}: how many reached each stage, and how many are at it now.`}
      </p>
      {table ? (
        <div className={s.tableBox} role="region" aria-label={`${TITLE}, as a table`} tabIndex={0}>
          <table className={s.table}>
            <caption className={s.caption}>{TITLE}</caption>
            <thead>
              <tr>
                <th scope="col">Stage</th>
                <th scope="col">Reached</th>
                <th scope="col">Of all accounts</th>
                <th scope="col">At it now</th>
              </tr>
            </thead>
            <tbody>
              {funnel.stages.map((stage) => (
                <tr key={stage.stage}>
                  <th scope="row" className={s.rowHead}>
                    {STAGE_LABELS[stage.stage]}
                  </th>
                  <td>{formatNumber(stage.reached)}</td>
                  <td>{percentOf(stage.reached, funnel.total)}</td>
                  <td>{formatNumber(stage.accounts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ol className={s.bars} aria-label={TITLE}>
          {funnel.stages.map((stage) => (
            <li key={stage.stage} className={s.row}>
              <span className={s.label}>{STAGE_LABELS[stage.stage]}</span>
              <span className={s.track}>
                <span className={s.rail} aria-hidden data-funnel-track="">
                  <span className={s.bar} style={{ width: `${(stage.reached / widest) * 100}%` }} data-funnel-bar="" />
                </span>
                <span className={s.value}>
                  {`${formatNumber(stage.reached)} reached (${percentOf(stage.reached, funnel.total)}) · ${formatNumber(stage.accounts)} here now`}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <Button
        className={s.toggle}
        size="small"
        appearance="subtle"
        icon={table ? <DataLine16Regular /> : <Table16Regular />}
        aria-pressed={table}
        onClick={() => setTable(!table)}
      >
        {table ? 'Show as chart' : 'Show as table'}
      </Button>
    </section>
  );
}
