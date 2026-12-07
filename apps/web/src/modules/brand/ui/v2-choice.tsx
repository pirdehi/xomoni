'use client';
// A choice part of the five tests (#617): a question that takes one option is a radio group; one that takes several is
// a group of checkboxes, the rest disabled once the most it takes are ticked. An optional question says so, and its
// last option unticked clears it.
import { Button, Checkbox, Radio, RadioGroup } from '@fluentui/react-components';
import { useId } from 'react';
import { type PartOf, askedAt } from '../domain/answers-v2';
import { Problem, type V2PartProps, useV2Styles } from './v2-shared';

type Choice = PartOf<'choice'>;

/** The options chosen, from a stored answer. */
const chosenOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** One question. */
function Question({ part, item, props }: { part: Choice; item: Choice['items'][number]; props: V2PartProps<Choice> }) {
  const s = useV2Styles();
  const legendId = useId();
  const errorId = useId();
  const hintId = useId();
  const options = item.options ?? part.options ?? [];
  const chosen = chosenOf(props.answers[item.key]);
  const problem = props.problems[item.key];
  const disabled = props.readOnly === true;
  const hint =
    item.pick.max > 1
      ? `Choose ${item.pick.min === item.pick.max ? String(item.pick.max) : `up to ${String(item.pick.max)}`}.`
      : undefined;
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
          value={chosen[0] ?? ''}
          disabled={disabled}
          onChange={(_, data) => props.onAnswer(item.key, [data.value])}
        >
          {options.map((option) => (
            <Radio key={option.key} value={option.key} label={option.text} className={s.target} />
          ))}
        </RadioGroup>
      ) : (
        <div className={s.column}>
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
