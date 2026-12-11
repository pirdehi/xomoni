'use client';
// A forced-choice part of the five tests (#617): each group a small table, its statements as rows and *Most like me*
// and *Least like me* as two columns of radio buttons, so each statement is listed once. The buttons of a column share
// a name, so each column is one radio group (arrow keys move within it, Tab goes on to the other), and each button is
// named by its column and its statement. The statement chosen in one column can't be chosen in the other. Each choice
// is saved as it is made: `{ most, least }`. A big part shows a page of groups at a time.
import { Radio, makeStyles, tokens } from '@fluentui/react-components';
import { useId } from 'react';
import type { PartOf } from '../domain/answers-v2';
import { Problem, type V2PartProps, onThisPage, useV2Styles } from './v2-shared';

type ForcedChoice = PartOf<'forced-choice'>;

const useStyles = makeStyles({
  table: { width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' },
  caption: {
    textAlign: 'start',
    paddingBottom: tokens.spacingVerticalS,
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
  },
  choiceColumn: { width: '5.5rem' },
  head: {
    padding: `0 ${tokens.spacingHorizontalXS} ${tokens.spacingVerticalXS}`,
    textAlign: 'center',
    verticalAlign: 'bottom',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightRegular,
  },
  statement: {
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalS} 0`,
    textAlign: 'start',
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground1,
    overflowWrap: 'anywhere',
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
  },
  cell: {
    padding: 0,
    textAlign: 'center',
    verticalAlign: 'middle',
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
  },
  radio: { minHeight: '44px', minWidth: '44px', justifyContent: 'center' },
  hidden: {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
});

/** The most and least chosen, from a stored answer. */
function pickOf(value: unknown): { most?: string; least?: string } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  return {
    ...(typeof record.most === 'string' ? { most: record.most } : {}),
    ...(typeof record.least === 'string' ? { least: record.least } : {}),
  };
}

/** One group, `number` in the part. */
function Block({
  part,
  block,
  number,
  props,
}: {
  part: ForcedChoice;
  block: ForcedChoice['blocks'][number];
  number: number;
  props: V2PartProps<ForcedChoice>;
}) {
  const s = useV2Styles();
  const own = useStyles();
  const id = useId();
  const titleId = `${id}-title`;
  const errorId = `${id}-error`;
  const pick = pickOf(props.answers[block.key]);
  const problem = props.problems[block.key];
  const disabled = props.readOnly === true;
  const sides = [
    { side: 'most', label: part.labels.most, headId: `${id}-most` },
    { side: 'least', label: part.labels.least, headId: `${id}-least` },
  ] as const;
  const set = (side: 'most' | 'least', statement: string) => props.onAnswer(block.key, { ...pick, [side]: statement });
  return (
    <section className={s.question} aria-labelledby={titleId} data-question={block.key}>
      <table className={own.table} aria-describedby={problem ? errorId : undefined}>
        <caption id={titleId} className={own.caption}>
          Group {number}
        </caption>
        <colgroup>
          <col />
          <col className={own.choiceColumn} />
          <col className={own.choiceColumn} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={own.head}>
              <span className={own.hidden}>Statement</span>
            </th>
            {sides.map(({ side, label, headId }) => (
              <th key={side} id={headId} scope="col" className={own.head}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.statements.map((statement) => {
            const rowId = `${id}-${statement.key}`;
            return (
              <tr key={statement.key}>
                <th id={rowId} scope="row" className={own.statement}>
                  {statement.text}
                </th>
                {sides.map(({ side, headId }) => (
                  <td key={side} className={own.cell}>
                    <Radio
                      className={own.radio}
                      name={`${id}-${side}`}
                      value={statement.key}
                      checked={pick[side] === statement.key}
                      disabled={disabled || pick[side === 'most' ? 'least' : 'most'] === statement.key}
                      aria-labelledby={`${headId} ${rowId}`}
                      onChange={() => set(side, statement.key)}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <Problem id={errorId} message={problem} />
    </section>
  );
}

/** A forced-choice part: its groups asked at the take's level, in order, or those of this page of it. */
export function ForcedChoicePart(props: V2PartProps<ForcedChoice>) {
  const s = useV2Styles();
  return (
    <div className={s.part}>
      {onThisPage(props.part.blocks, props.level, props.range).map(({ entry, number }) => (
        <Block key={entry.key} part={props.part} block={entry} number={number} props={props} />
      ))}
    </div>
  );
}
