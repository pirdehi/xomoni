'use client';
// A Likert part of the five tests (#617): each statement a radio group on the part's scale (arrow keys move between
// points), once per column where the part has columns (now, in a year), with *can't say* where the part has it. The
// statements' dimensions and facets are never shown: the person sees the words only, as `publicInstrumentV2` gives.
import { Radio, RadioGroup } from '@fluentui/react-components';
import { useId } from 'react';
import { type JsonValue, type PartOf, UNKNOWN } from '../domain/answers-v2';
import {
  Problem,
  type V2PartProps,
  labelsEveryPoint,
  onThisPage,
  pointLabel,
  pointsOf,
  useV2Styles,
} from './v2-shared';

type Likert = PartOf<'likert'>;

/** One radio group on the scale: the item's whole answer, or one column of it. */
function ScaleGroup({
  part,
  labelledBy,
  describedBy,
  value,
  disabled,
  onChange,
}: {
  part: Likert;
  labelledBy: string;
  describedBy: string | undefined;
  value: unknown;
  disabled: boolean;
  onChange: (value: number | typeof UNKNOWN) => void;
}) {
  const s = useV2Styles();
  const points = pointsOf(part.scale);
  const named = labelsEveryPoint(part.scale);
  const count = points.length + (part.unknownLabel === undefined ? 0 : 1);
  return (
    <>
      {!named && (
        <div className={s.ends} aria-hidden>
          <span>{pointLabel(part.scale, part.scale.min)}</span>
          <span>{pointLabel(part.scale, part.scale.max)}</span>
        </div>
      )}
      <RadioGroup
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        layout="horizontal-stacked"
        className={s.scale}
        style={{ gridTemplateColumns: `repeat(${String(count)}, minmax(0, 1fr))` }}
        value={typeof value === 'number' || value === UNKNOWN ? String(value) : ''}
        disabled={disabled}
        onChange={(_, data) => onChange(data.value === UNKNOWN ? UNKNOWN : Number(data.value))}
      >
        {points.map((point) => (
          <Radio
            key={point}
            value={String(point)}
            className={s.point}
            label={named ? pointLabel(part.scale, point) : String(point)}
            aria-label={named ? undefined : `${String(point)}, ${pointLabel(part.scale, point)}`}
          />
        ))}
        {part.unknownLabel !== undefined && <Radio value={UNKNOWN} className={s.point} label={part.unknownLabel} />}
      </RadioGroup>
    </>
  );
}

/** One statement, `number` in the part. */
function Statement({
  part,
  item,
  number,
  props,
}: {
  part: Likert;
  item: Likert['items'][number];
  number: number;
  props: V2PartProps<Likert>;
}) {
  const s = useV2Styles();
  const textId = useId();
  const errorId = useId();
  const value = props.answers[item.key];
  const problem = props.problems[item.key];
  const columns = part.columns;
  return (
    <div className={s.question} data-question={item.key}>
      <p id={textId} className={s.text}>
        {number}. {part.stem ? `${part.stem} ${item.text}` : item.text}
      </p>
      {columns ? (
        columns.map((column) => {
          const current: Readonly<Record<string, JsonValue>> =
            typeof value === 'object' && value !== null && !Array.isArray(value)
              ? (value as Readonly<Record<string, JsonValue>>)
              : {};
          const columnId = `${textId}-${column.key}`;
          return (
            <div key={column.key} className={s.column}>
              <span id={columnId} className={s.hint}>
                {column.label}
              </span>
              <ScaleGroup
                part={part}
                labelledBy={`${textId} ${columnId}`}
                describedBy={problem ? errorId : undefined}
                value={current[column.key]}
                disabled={props.readOnly === true}
                onChange={(point) => props.onAnswer(item.key, { ...current, [column.key]: point })}
              />
            </div>
          );
        })
      ) : (
        <ScaleGroup
          part={part}
          labelledBy={textId}
          describedBy={problem ? errorId : undefined}
          value={value}
          disabled={props.readOnly === true}
          onChange={(point) => props.onAnswer(item.key, point)}
        />
      )}
      <Problem id={errorId} message={problem} />
    </div>
  );
}

/** A Likert part: its statements asked at the take's level, in order, or those of this page of it. */
export function LikertPart(props: V2PartProps<Likert>) {
  const s = useV2Styles();
  return (
    <div className={s.part}>
      {onThisPage(props.part.items, props.level, props.range).map(({ entry, number }) => (
        <Statement key={entry.key} part={props.part} item={entry} number={number} props={props} />
      ))}
    </div>
  );
}
