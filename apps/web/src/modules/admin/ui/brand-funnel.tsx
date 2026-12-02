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
    padding: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadiusLarge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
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
  // One series, the brand's own column colour (the dashboard's charts, checked in both themes), a 4px rounded end
  // anchored at the baseline.
  bar: {
    height: '12px',
    minWidth: '2px',
    flexShrink: 0,
    backgroundColor: tokens.colorBrandStroke1,
    borderTopRightRadius: tokens.borderRadiusMedium,
    borderBottomRightRadius: tokens.borderRadiusMedium,
  },
  empty: { backgroundColor: tokens.colorNeutralStroke2 },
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
      <section className={s.section} aria-label={TITLE}>
        <h2 className={s.heading}>{TITLE}</h2>
        <LoadFailed what="the brand funnel" />
      </section>
    );
  }
  const widest = Math.max(1, ...funnel.stages.map((stage) => stage.reached));
  return (
    <section className={s.section} aria-label={TITLE}>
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
                <span
                  className={mergeClasses(s.bar, stage.reached === 0 && s.empty)}
                  style={{ width: `${(stage.reached / widest) * 70}%` }}
                  aria-hidden
                />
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
