'use client';
// A forced-choice part of the five tests (#617): in each block, the statement most like the person and the one least
// like them, as two radio groups over the same statements; the one chosen in one group can't be chosen in the other.
// Each choice is saved as it is made: `{ most, least }`.
import { Radio, RadioGroup } from '@fluentui/react-components';
import { useId } from 'react';
import { type PartOf, askedAt } from '../domain/answers-v2';
import { Problem, type V2PartProps, useV2Styles } from './v2-shared';

type ForcedChoice = PartOf<'forced-choice'>;

/** The most and least chosen, from a stored answer. */
function pickOf(value: unknown): { most?: string; least?: string } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  return {
    ...(typeof record.most === 'string' ? { most: record.most } : {}),
    ...(typeof record.least === 'string' ? { least: record.least } : {}),
  };
}

/** One block, `number` in the part. */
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
  const titleId = useId();
  const mostId = useId();
  const leastId = useId();
  const errorId = useId();
  const pick = pickOf(props.answers[block.key]);
  const problem = props.problems[block.key];
  const disabled = props.readOnly === true;
  const set = (side: 'most' | 'least', statement: string) => props.onAnswer(block.key, { ...pick, [side]: statement });
  const group = (side: 'most' | 'least', labelId: string, label: string) => (
    <div className={s.column}>
      <span id={labelId} className={s.hint}>
        {label}
      </span>
      <RadioGroup
        aria-labelledby={`${titleId} ${labelId}`}
        aria-describedby={problem ? errorId : undefined}
        value={pick[side] ?? ''}
        disabled={disabled}
        onChange={(_, data) => set(side, data.value)}
      >
        {block.statements.map((statement) => (
          <Radio
            key={statement.key}
            value={statement.key}
            label={statement.text}
            className={s.target}
            disabled={pick[side === 'most' ? 'least' : 'most'] === statement.key}
          />
        ))}
      </RadioGroup>
    </div>
  );
  return (
    <section className={s.question} aria-labelledby={titleId} data-question={block.key}>
      <p id={titleId} className={s.text}>
        Group {number}
      </p>
      {group('most', mostId, part.labels.most)}
      {group('least', leastId, part.labels.least)}
      <Problem id={errorId} message={problem} />
    </section>
  );
}

/** A forced-choice part: its blocks asked at the take's level, in order. */
export function ForcedChoicePart(props: V2PartProps<ForcedChoice>) {
  const s = useV2Styles();
  const blocks = props.part.blocks.filter((block) => askedAt(block.level, props.level));
  return (
    <div className={s.part}>
      {blocks.map((block, index) => (
        <Block key={block.key} part={props.part} block={block} number={index + 1} props={props} />
      ))}
    </div>
  );
}
