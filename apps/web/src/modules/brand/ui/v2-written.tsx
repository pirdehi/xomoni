'use client';
// A part of written prompts in the five tests (#617): a line or a box with its counter, saved after a pause in typing
// and when the field is left. A private prompt (the default) says so under it: the answer is kept for the person and
// left out of their reports unless they choose to share it (#621, #622 decide sharing). A skippable prompt has *Skip
// this question*, which counts it as done, and *Answer it instead* to go back. Plain text, never HTML.
import { Button, Field, Input, Textarea } from '@fluentui/react-components';
import { LockClosed16Regular } from '@fluentui/react-icons';
import { type PartOf, askedAt } from '../domain/answers-v2';
import { charCount } from '../domain/text';
import { type V2PartProps, useV2Styles } from './v2-shared';
import { V2_WORDS } from './v2-content';

type Written = PartOf<'written'>;

/** The text written, and whether the prompt was skipped, from a stored answer. */
export function readWritten(value: unknown): { text: string; skipped: boolean } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { text: '', skipped: false };
  const record = value as Record<string, unknown>;
  return { text: typeof record.text === 'string' ? record.text : '', skipped: record.skipped === true };
}

/** One prompt. */
function Prompt({ item, props }: { item: Written['items'][number]; props: V2PartProps<Written> }) {
  const s = useV2Styles();
  const { text, skipped } = readWritten(props.answers[item.key]);
  const problem = props.problems[item.key];
  const disabled = props.readOnly === true;
  const write = (next: string) => props.onAnswer(item.key, next.trim() === '' ? null : { text: next }, { defer: true });
  const count = `${String(charCount(text))} of ${String(item.maxLength)} characters`;
  const hint = [item.help, count].filter(Boolean).join(' ');
  const validation = problem ? { validationMessage: problem, validationState: 'error' as const } : {};
  return (
    <div className={s.question} data-question={item.key}>
      {skipped ? (
        <>
          <p className={s.text}>{item.text}</p>
          <p className={s.hint}>You skipped this question.</p>
          {!disabled && (
            <div>
              <Button className={s.target} onClick={() => props.onAnswer(item.key, null)}>
                Answer it instead
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <Field label={item.skippable ? item.text : `${item.text} (required)`} hint={hint} {...validation}>
            {item.lines === 'one' ? (
              <Input value={text} maxLength={item.maxLength} disabled={disabled} onChange={(_, d) => write(d.value)} />
            ) : (
              <Textarea
                value={text}
                maxLength={item.maxLength}
                resize="vertical"
                rows={5}
                disabled={disabled}
                onChange={(_, d) => write(d.value)}
              />
            )}
          </Field>
          {item.private && (
            <p className={s.hint}>
              <LockClosed16Regular aria-hidden /> {V2_WORDS.privateNote}
            </p>
          )}
          {item.skippable && text === '' && !disabled && (
            <div>
              <Button
                appearance="subtle"
                className={s.target}
                onClick={() => props.onAnswer(item.key, { skipped: true })}
              >
                Skip this question
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** A written part: its prompts asked at the take's level, in order. */
export function WrittenPart(props: V2PartProps<Written>) {
  const s = useV2Styles();
  return (
    <div className={s.part}>
      {props.part.items
        .filter((item) => askedAt(item.level, props.level))
        .map((item) => (
          <Prompt key={item.key} item={item} props={props} />
        ))}
    </div>
  );
}
