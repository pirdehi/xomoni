'use client';
// A part of two-pole sliders in the five tests (#617): each a Fluent slider from one pole to the other (arrow keys
// move it a point; Home and End reach the poles), centred on 0, its value said in words for a screen reader. A slider
// not yet moved says so; *Keep it in the middle* answers 0 without moving it. Where the part asks, how much it matters
// is a radio group from 1 up. Each answer is `{ value, importance? }`.
import { Button, Radio, RadioGroup, Slider } from '@fluentui/react-components';
import { useId } from 'react';
import type { PartOf } from '../domain/answers-v2';
import { Problem, type V2PartProps, onThisPage, pointsOf, useV2Styles } from './v2-shared';

type Sliders = PartOf<'sliders'>;

/** The slider's value and importance, from a stored answer. */
function readSlider(value: unknown): { value?: number; importance?: number } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  return {
    ...(typeof record.value === 'number' ? { value: record.value } : {}),
    ...(typeof record.importance === 'number' ? { importance: record.importance } : {}),
  };
}

/** Where a value sits, in words: toward which pole and how far, or in the middle. */
export function sliderWords(value: number, max: number, left: string, right: string): string {
  if (value === 0) return `In the middle, between ${left} and ${right}`;
  const pole = value < 0 ? left : right;
  return `${String(Math.abs(value))} of ${String(max)} toward ${pole}`;
}

/** One slider. */
function One({ part, item, props }: { part: Sliders; item: Sliders['items'][number]; props: V2PartProps<Sliders> }) {
  const s = useV2Styles();
  const labelId = useId();
  const statusId = useId();
  const importanceId = useId();
  const errorId = useId();
  const answer = readSlider(props.answers[item.key]);
  const problem = props.problems[item.key];
  const disabled = props.readOnly === true;
  const set = (patch: { value?: number; importance?: number }) => {
    const next = { ...answer, ...patch };
    if (next.value === undefined) return;
    props.onAnswer(
      item.key,
      next.importance === undefined ? { value: next.value } : { value: next.value, importance: next.importance },
    );
  };
  const words = (value: number) => sliderWords(value, part.scale.max, item.left.label, item.right.label);
  return (
    <div className={s.question} data-question={item.key}>
      <p id={labelId} className={s.text}>
        {item.left.label} or {item.right.label}?
      </p>
      <div className={s.ends}>
        <span>
          {item.left.label}
          {item.left.meaning ? `: ${item.left.meaning}` : ''}
        </span>
        <span>
          {item.right.label}
          {item.right.meaning ? `: ${item.right.meaning}` : ''}
        </span>
      </div>
      <Slider
        aria-labelledby={labelId}
        aria-describedby={[statusId, problem ? errorId : ''].filter(Boolean).join(' ')}
        aria-valuetext={answer.value === undefined ? 'Not set yet' : words(answer.value)}
        min={part.scale.min}
        max={part.scale.max}
        step={1}
        value={answer.value ?? 0}
        disabled={disabled}
        onChange={(_, data) => set({ value: data.value })}
      />
      <div className={s.row}>
        <span id={statusId} className={s.hint}>
          {answer.value === undefined ? 'Not set yet.' : `${words(answer.value)}.`}
        </span>
        {answer.value === undefined && !disabled && (
          <Button size="small" appearance="subtle" onClick={() => set({ value: 0 })}>
            Keep it in the middle
          </Button>
        )}
      </div>
      {part.importance && (
        <div className={s.column}>
          <span id={importanceId} className={s.hint}>
            {part.importance.label}
          </span>
          <RadioGroup
            aria-labelledby={`${labelId} ${importanceId}`}
            layout="horizontal"
            value={answer.importance === undefined ? '' : String(answer.importance)}
            disabled={disabled || answer.value === undefined}
            onChange={(_, data) => set({ importance: Number(data.value) })}
          >
            {pointsOf({ min: 1, max: part.importance.max }).map((point) => (
              <Radio key={point} value={String(point)} label={String(point)} className={s.target} />
            ))}
          </RadioGroup>
        </div>
      )}
      <Problem id={errorId} message={problem} />
    </div>
  );
}

/** A part of sliders: those asked at the take's level, in order, or those of this page of it. */
export function SlidersPart(props: V2PartProps<Sliders>) {
  const s = useV2Styles();
  return (
    <div className={s.part}>
      {onThisPage(props.part.items, props.level, props.range).map(({ entry }) => (
        <One key={entry.key} part={props.part} item={entry} props={props} />
      ))}
    </div>
  );
}
