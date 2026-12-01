'use client';
// One question of a test (#541), with Fluent's own controls, so each is reached and answered by keyboard: a Likert
// statement as a radio group on its scale (arrow keys move between points), and a questionnaire's item as a line, a
// paragraph, one option, several options or a number. Plain text in and out, never HTML.
import { Checkbox, Field, Input, Radio, RadioGroup, Textarea, makeStyles, tokens } from '@fluentui/react-components';
import { useId, useState } from 'react';
import type { AnswerValue } from '../domain/answers';
import type { PublicLikert, Question } from '../domain/instrument';

const useStyles = makeStyles({
  item: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalM} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  statement: { margin: 0, color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  scale: { display: 'grid', columnGap: tokens.spacingHorizontalXS, minWidth: 0 },
  point: { minWidth: 0, textAlign: 'center', overflowWrap: 'anywhere' },
  error: { margin: 0, color: tokens.colorStatusDangerForeground1, fontSize: tokens.fontSizeBase200 },
  options: { display: 'flex', flexDirection: 'column' },
});

/** How an answer changes: the item, the new value (`null` clears it), and whether to wait for a pause in typing. */
export type AnswerChange = (itemKey: string, value: AnswerValue | null, options?: { defer?: boolean }) => void;

/** One Likert statement, `number` in the test, answered on the instrument's scale. */
export function LikertQuestion({
  item,
  number,
  scale,
  value,
  problem,
  onAnswer,
}: {
  item: PublicLikert['items'][number];
  number: number;
  scale: PublicLikert['scale'];
  value: AnswerValue | undefined;
  problem?: string;
  onAnswer: AnswerChange;
}) {
  const s = useStyles();
  const labelId = useId();
  const errorId = useId();
  const points = Array.from({ length: scale.max - scale.min + 1 }, (_, i) => scale.min + i);
  return (
    <div className={s.item}>
      <p id={labelId} className={s.statement}>
        {number}. {item.text}
      </p>
      <RadioGroup
        aria-labelledby={labelId}
        aria-describedby={problem ? errorId : undefined}
        layout="horizontal-stacked"
        className={s.scale}
        style={{ gridTemplateColumns: `repeat(${String(points.length)}, minmax(0, 1fr))` }}
        value={typeof value === 'number' ? String(value) : ''}
        onChange={(_, data) => onAnswer(item.key, Number(data.value))}
      >
        {points.map((point, index) => (
          <Radio key={point} value={String(point)} label={scale.labels[index] ?? String(point)} className={s.point} />
        ))}
      </RadioGroup>
      {problem && (
        <p id={errorId} className={s.error}>
          {problem}
        </p>
      )}
    </div>
  );
}

/** The label of a questionnaire's item, marked when it may be left out. */
const labelOf = (item: Question) => (item.required ? item.text : `${item.text} (optional)`);

/** A number as typed, or null for nothing; undefined when it isn't a number. */
function readNumber(text: string): number | null | undefined {
  if (text.trim() === '') return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
}

/** A typed answer: `null` once it is only spaces, so an emptied field clears its answer. */
const typed = (text: string) => (text.trim() === '' ? null : text);

/**
 * One item of a questionnaire. A typed answer is saved after a pause and when the field is left; a choice at once.
 * `onLeave` runs when a typed field loses the focus.
 */
export function QuestionField({
  item,
  value,
  problem,
  onAnswer,
  onLeave,
}: {
  item: Question;
  value: AnswerValue | undefined;
  problem?: string;
  onAnswer: AnswerChange;
  onLeave: () => void;
}) {
  const s = useStyles();
  const labelId = useId();
  const [numberText, setNumberText] = useState(typeof value === 'number' ? String(value) : '');
  const [numberProblem, setNumberProblem] = useState<string | null>(null);
  const message = problem ?? numberProblem ?? undefined;
  const validation = message ? { validationMessage: message, validationState: 'error' as const } : {};

  switch (item.type) {
    case 'text':
    case 'longtext': {
      const hint = item.maxLength ? `Up to ${String(item.maxLength)} characters.` : undefined;
      const text = typeof value === 'string' ? value : '';
      const change = (next: string) => onAnswer(item.key, typed(next), { defer: true });
      return (
        <Field label={labelOf(item)} required={item.required} hint={hint} {...validation}>
          {item.type === 'text' ? (
            <Input
              value={text}
              maxLength={item.maxLength}
              onChange={(_, data) => change(data.value)}
              onBlur={onLeave}
            />
          ) : (
            <Textarea
              value={text}
              maxLength={item.maxLength}
              resize="vertical"
              onChange={(_, data) => change(data.value)}
              onBlur={onLeave}
            />
          )}
        </Field>
      );
    }
    case 'choice':
      return (
        <Field label={labelOf(item)} required={item.required} {...validation}>
          <RadioGroup
            value={typeof value === 'string' ? value : ''}
            onChange={(_, data) => onAnswer(item.key, data.value)}
          >
            {(item.options ?? []).map((option) => (
              <Radio key={option} value={option} label={option} />
            ))}
          </RadioGroup>
        </Field>
      );
    case 'multichoice': {
      const chosen = Array.isArray(value) ? value : [];
      const toggle = (option: string, on: boolean) => {
        const next = (item.options ?? []).filter((o) => (o === option ? on : chosen.includes(o)));
        onAnswer(item.key, next.length > 0 ? next : null);
      };
      return (
        <div role="group" aria-labelledby={labelId} className={s.options}>
          <p id={labelId} className={s.statement}>
            {labelOf(item)}
          </p>
          {(item.options ?? []).map((option) => (
            <Checkbox
              key={option}
              label={option}
              checked={chosen.includes(option)}
              onChange={(_, data) => toggle(option, data.checked === true)}
            />
          ))}
          {message && <p className={s.error}>{message}</p>}
        </div>
      );
    }
    case 'number':
      return (
        <Field label={labelOf(item)} required={item.required} {...validation}>
          <Input
            inputMode="decimal"
            value={numberText}
            onChange={(_, data) => {
              setNumberText(data.value);
              const number = readNumber(data.value);
              setNumberProblem(number === undefined ? 'Enter a number.' : null);
              if (number !== undefined) onAnswer(item.key, number, { defer: true });
            }}
            onBlur={onLeave}
          />
        </Field>
      );
  }
}
