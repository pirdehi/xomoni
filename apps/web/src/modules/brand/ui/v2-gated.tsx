'use client';
// A gated section of the five tests (#617, ADR-0052): optional and for adults. It opens only once the person has read
// what it asks, ticked each confirmation and that they are 18 or over; it can be skipped, and left later (which clears
// what was written in it, after asking). Inside, a mood check comes first and last (1 to 5); when the mood after is at
// or below the section's low mark, or fell by two or more, a calm support card offers a helpline (#622 refines it).
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Link,
  Radio,
  RadioGroup,
} from '@fluentui/react-components';
import { HeartPulse20Regular } from '@fluentui/react-icons';
import { useId, useState } from 'react';
import { type GatedPart, askedAt, entriesOf, gateDeclined, gateOpen, needsSupport } from '../domain/answers-v2';
import { V2_WORDS } from './v2-content';
import { SimplePartView } from './v2-part';
import { type V2PartProps, pointLabel, pointsOf, useV2Styles } from './v2-shared';

/** The age the section asks the person to confirm. */
const ADULT_TEXT = 'I am 18 or over.';

/** The calm card after a low mood, with a helpline link (a placeholder until #622's resources). */
export function SupportCard() {
  const s = useV2Styles();
  const titleId = useId();
  return (
    <section className={s.card} role="status" aria-labelledby={titleId}>
      <h3 id={titleId} className={s.text}>
        <HeartPulse20Regular aria-hidden /> {V2_WORDS.supportTitle}
      </h3>
      <p className={s.hint}>{V2_WORDS.supportText}</p>
      <p className={s.hint}>
        <Link href={V2_WORDS.supportUrl} target="_blank" rel="noopener noreferrer">
          {V2_WORDS.supportLink}
        </Link>
      </p>
    </section>
  );
}

/** A mood check: a radio group on the section's mood scale. */
function Mood({ gated, which, props }: { gated: GatedPart; which: 'before' | 'after'; props: V2PartProps<GatedPart> }) {
  const s = useV2Styles();
  const labelId = useId();
  const question = gated.mood[which];
  const value = props.answers[question.key];
  const points = pointsOf(gated.mood.scale);
  return (
    <div className={s.question} data-question={question.key}>
      <p id={labelId} className={s.text}>
        {question.text}
      </p>
      <RadioGroup
        aria-labelledby={labelId}
        layout="horizontal-stacked"
        className={s.scale}
        style={{ gridTemplateColumns: `repeat(${String(points.length)}, minmax(0, 1fr))` }}
        value={typeof value === 'number' ? String(value) : ''}
        disabled={props.readOnly === true}
        onChange={(_, data) => props.onAnswer(question.key, Number(data.value))}
      >
        {points.map((point) => (
          <Radio key={point} value={String(point)} label={pointLabel(gated.mood.scale, point)} className={s.point} />
        ))}
      </RadioGroup>
    </div>
  );
}

/** Every key inside a gated section: its mood checks and its parts' questions and rankings. */
export function keysInside(gated: GatedPart): string[] {
  return [
    gated.mood.before.key,
    ...gated.parts.flatMap((part) => [
      ...entriesOf(part).map((entry) => entry.key),
      ...(part.kind === 'cards' && part.rank ? [part.key] : []),
    ]),
    gated.mood.after.key,
  ];
}

/** A gated section at the take's level. */
export function GatedSection(props: V2PartProps<GatedPart>) {
  const { part: gated, answers, onAnswer } = props;
  const s = useV2Styles();
  const [ticked, setTicked] = useState<readonly string[]>([]);
  const [adult, setAdult] = useState(false);
  const disabled = props.readOnly === true;
  const everyBox = adult && gated.gate.confirm.every((c) => ticked.includes(c.key));

  if (gateDeclined(gated, answers))
    return (
      <div className={s.part}>
        <p className={s.hint}>You skipped this section.</p>
        {!disabled && (
          <div>
            <Button className={s.target} onClick={() => onAnswer(gated.key, null)}>
              Open it after all
            </Button>
          </div>
        )}
      </div>
    );

  if (!gateOpen(gated, answers, false))
    return (
      <div className={s.part} data-question={gated.key}>
        <p className={s.hint}>{gated.gate.text}</p>
        <fieldset className={s.question}>
          <legend className={s.legend}>Before you open it</legend>
          {gated.gate.confirm.map((c) => (
            <Checkbox
              key={c.key}
              label={c.text}
              className={s.target}
              checked={ticked.includes(c.key)}
              disabled={disabled}
              onChange={(_, data) =>
                setTicked((now) => (data.checked === true ? [...now, c.key] : now.filter((k) => k !== c.key)))
              }
            />
          ))}
          <Checkbox
            label={ADULT_TEXT}
            className={s.target}
            checked={adult}
            disabled={disabled}
            onChange={(_, data) => setAdult(data.checked === true)}
          />
        </fieldset>
        {!disabled && (
          <div className={s.row}>
            <Button
              appearance="primary"
              className={s.target}
              disabledFocusable={!everyBox}
              onClick={() =>
                everyBox &&
                onAnswer(gated.key, { optIn: true, adult: true, confirmed: gated.gate.confirm.map((c) => c.key) })
              }
            >
              Open this section
            </Button>
            <Button className={s.target} onClick={() => onAnswer(gated.key, { optIn: false })}>
              Skip this section
            </Button>
          </div>
        )}
        {gated.gate.decline && <p className={s.hint}>{gated.gate.decline}</p>}
      </div>
    );

  const moodGiven = answers[gated.mood.before.key] !== undefined;
  const leave = () => {
    for (const key of keysInside(gated)) if (answers[key] !== undefined) onAnswer(key, null);
    onAnswer(gated.key, { optIn: false });
  };
  return (
    <div className={s.part}>
      <Mood gated={gated} which="before" props={props} />
      {moodGiven && (
        <>
          {gated.parts
            .filter((part) => entriesOf(part).some((entry) => askedAt(entry.level, props.level)))
            .map((part) => (
              <section key={part.key} className={s.part} aria-label={part.title ?? gated.title}>
                {part.title && <h3 className={s.text}>{part.title}</h3>}
                {part.intro && <p className={s.hint}>{part.intro}</p>}
                <SimplePartView {...props} part={part} />
              </section>
            ))}
          <Mood gated={gated} which="after" props={props} />
          {needsSupport(gated, answers) && <SupportCard />}
        </>
      )}
      {!disabled && (
        <Dialog>
          <DialogTrigger disableButtonEnhancement>
            <Button appearance="subtle" className={s.target}>
              Leave this section
            </Button>
          </DialogTrigger>
          <DialogSurface>
            <DialogBody>
              <DialogTitle>Leave this section?</DialogTitle>
              <DialogContent>
                What you answered in this section is cleared. The rest of your test stays as it is.
              </DialogContent>
              <DialogActions>
                <DialogTrigger disableButtonEnhancement>
                  <Button appearance="secondary">Stay</Button>
                </DialogTrigger>
                <DialogTrigger disableButtonEnhancement>
                  <Button appearance="primary" onClick={leave}>
                    Leave and clear it
                  </Button>
                </DialogTrigger>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
    </div>
  );
}
