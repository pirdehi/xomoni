'use client';
// A choice part of the five tests (#617): a question that takes one option is a radio group; one that takes several is
// a group of checkboxes, the rest disabled once the most it takes are ticked, its hint saying how many it takes and how
// many are chosen. An optional question says so, and its last option unticked clears it. Many short options (a list of
// fifty words) sit in a grid of columns, as many as the width holds, rather than one long column.
import { Button, Checkbox, Radio, RadioGroup, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useId } from 'react';
import { type PartOf, askedAt } from '../domain/answers-v2';
import { Problem, type V2PartProps, useV2Styles } from './v2-shared';

type Choice = PartOf<'choice'>;

const useStyles = makeStyles({
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(9.5rem, 1fr))',
    columnGap: tokens.spacingHorizontalS,
    rowGap: 0,
    minWidth: 0,
  },
});

/** The most characters an option has for the options to sit in a grid of columns. */
const SHORT_OPTION = 24;

/** Whether `options` are many and short enough for a grid: words, not sentences. */
export function inGrid(options: readonly { readonly text: string }[]): boolean {
  return options.length > 6 && options.every((option) => option.text.length <= SHORT_OPTION);
}

/** What a question that takes several says it takes: "Choose 5.", "Choose 5 to 7." or "Choose up to 3.". */
export function pickHint(pick: { readonly min: number; readonly max: number }): string {
  if (pick.min === pick.max) return `Choose ${String(pick.max)}.`;
  if (pick.min > 1) return `Choose ${String(pick.min)} to ${String(pick.max)}.`;
  return `Choose up to ${String(pick.max)}.`;
}

/** The options chosen, from a stored answer. */
const chosenOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** One question. */
function Question({ part, item, props }: { part: Choice; item: Choice['items'][number]; props: V2PartProps<Choice> }) {
  const s = useV2Styles();
  const own = useStyles();
  const legendId = useId();
  const errorId = useId();
  const hintId = useId();
  const options = item.options ?? part.options ?? [];
  const chosen = chosenOf(props.answers[item.key]);
  const problem = props.problems[item.key];
  const disabled = props.readOnly === true;
  const hint = item.pick.max > 1 ? pickHint(item.pick) : undefined;
  const layout = inGrid(options) ? own.grid : s.column;
  const describedBy = [hint ? hintId : '', problem ? errorId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <fieldset className={s.question} data-question={item.key} aria-describedby={describedBy}>
      <legend id={legendId} className={s.legend}>
        {item.required ? item.text : `${item.text} (optional)`}
      </legend>
      {item.help && <p className={s.hint}>{item.help}</p>}
      {hint && (
        <p id={hintId} className={s.hint}>
          {hint} {chosen.length > 0 ? `${String(chosen.length)} chosen.` : ''}
        </p>
      )}
      {item.pick.max === 1 ? (
        <RadioGroup
          aria-labelledby={legendId}
          className={mergeClasses(inGrid(options) && own.grid)}
          value={chosen[0] ?? ''}
          disabled={disabled}
          onChange={(_, data) => props.onAnswer(item.key, [data.value])}
        >
          {options.map((option) => (
            <Radio key={option.key} value={option.key} label={option.text} className={s.target} />
          ))}
        </RadioGroup>
      ) : (
        <div className={layout}>
          {options.map((option) => {
            const checked = chosen.includes(option.key);
            return (
              <Checkbox
                key={option.key}
                label={option.text}
                checked={checked}
                className={s.target}
                disabled={disabled || (!checked && chosen.length >= item.pick.max)}
                onChange={(_, data) => {
                  const next = data.checked === true ? [...chosen, option.key] : chosen.filter((k) => k !== option.key);
                  props.onAnswer(item.key, next.length > 0 ? next : null);
                }}
              />
            );
          })}
        </div>
      )}
      {!item.required && item.pick.max === 1 && chosen.length > 0 && !disabled && (
        <div>
          <Button appearance="subtle" size="small" onClick={() => props.onAnswer(item.key, null)}>
            Clear this answer
          </Button>
        </div>
      )}
      <Problem id={errorId} message={problem} />
    </fieldset>
  );
}

/** A choice part: its questions asked at the take's level, in order. */
export function ChoicePart(props: V2PartProps<Choice>) {
  const s = useV2Styles();
  return (
    <div className={s.part}>
      {props.part.items
        .filter((item) => askedAt(item.level, props.level))
        .map((item) => (
          <Question key={item.key} part={props.part} item={item} props={props} />
        ))}
    </div>
  );
}
