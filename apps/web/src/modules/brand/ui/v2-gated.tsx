'use client';
// A gated section of the five tests (#617, ADR-0052): optional and for adults. It opens only once the person has read
// what it asks, ticked each confirmation and that they are 18 or over, and, the first time, agreed to the mood checks
// in a box of their own (#622, ADR-0063): opening it gives the mood checks' consent and the section's before its opt-in
// is saved. It can be skipped, and left later (which clears what was written in it, after asking). Inside, a mood
// check comes first and last; the support card (`domain/support.ts`) shows above the section when the mood before is
// low, and after it when the mood after is low or fell by two, with the international helpline directory.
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
  MessageBar,
  MessageBarBody,
  Radio,
  RadioGroup,
} from '@fluentui/react-components';
import { HeartPulse20Regular } from '@fluentui/react-icons';
import { useId, useState, useTransition } from 'react';
import { type GatedPart, askedAt, entriesOf, gateDeclined, gateOpen } from '../domain/answers-v2';
import { CONSENT_V2_WORDS } from '../domain/consent-v2';
import { HELPLINE_URL, SUPPORT_WORDS, type SupportReason, supportFor } from '../domain/support';
import { SimplePartView } from './v2-part';
import { type V2PartProps, pointLabel, pointsOf, useV2Styles } from './v2-shared';

/** The age the section asks the person to confirm. */
const ADULT_TEXT = 'I am 18 or over.';

/** The calm card when a mood is low or dropped, with the international helpline directory in a new tab. */
export function SupportCard({ reason }: { reason: SupportReason }) {
  const s = useV2Styles();
  const titleId = useId();
  return (
    <section className={s.card} role="status" aria-labelledby={titleId} data-support={reason}>
      <h3 id={titleId} className={s.text}>
        <HeartPulse20Regular aria-hidden /> {SUPPORT_WORDS.title}
      </h3>
      <p className={s.hint}>{SUPPORT_WORDS.lead[reason]}</p>
      <p className={s.hint}>{SUPPORT_WORDS.crisis}</p>
      <p className={s.hint}>
        <Link href={HELPLINE_URL} target="_blank" rel="noopener noreferrer">
          {SUPPORT_WORDS.link}
        </Link>
      </p>
      <p className={s.hint}>{SUPPORT_WORDS.nonClinical}</p>
    </section>
  );
}

/** What a gated section asks of the server before it opens (#622): the consents it needs. */
export interface GateConsent {
  /** Whether the mood checks' consent is given to the current words: then its box isn't asked again. */
  readonly moodGiven: boolean;
  /** Gives the mood checks' consent (when `moodAgreed`) and the section's; an error to show when it couldn't. */
  open(sectionKey: string, moodAgreed: boolean): Promise<{ error?: string }>;
}

/** For the sample and the component tests: nothing to give, the mood checks' box asked. */
const NO_SERVER: GateConsent = { moodGiven: false, open: () => Promise.resolve({}) };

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

/** A gated section at the take's level; `gate` gives its consents (the sample's and the tests' give nothing). */
export function GatedSection(props: V2PartProps<GatedPart> & { readonly gate?: GateConsent }) {
  const { part: gated, answers, onAnswer, gate = NO_SERVER } = props;
  const s = useV2Styles();
  const [ticked, setTicked] = useState<readonly string[]>([]);
  const [adult, setAdult] = useState(false);
  const [mood, setMood] = useState(false);
  const [moodGiven, setMoodGiven] = useState(gate.moodGiven);
  const [openError, setOpenError] = useState<string | null>(null);
  const [opening, startOpening] = useTransition();
  const disabled = props.readOnly === true;
  const everyBox = adult && (moodGiven || mood) && gated.gate.confirm.every((c) => ticked.includes(c.key));
  const open = () =>
    startOpening(async () => {
      setOpenError(null);
      const result = await gate.open(gated.key, mood);
      if (result.error) {
        setOpenError(result.error);
        return;
      }
      setMoodGiven(true);
      onAnswer(gated.key, { optIn: true, adult: true, confirmed: gated.gate.confirm.map((c) => c.key) });
    });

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
        <fieldset className={s.question}>
          <legend className={s.legend}>{CONSENT_V2_WORDS.mood.legend}</legend>
          <p className={s.hint}>{CONSENT_V2_WORDS.mood.text}</p>
          {moodGiven ? (
            <p className={s.hint}>{CONSENT_V2_WORDS.mood.given}</p>
          ) : (
            <Checkbox
              label={CONSENT_V2_WORDS.mood.agree}
              className={s.target}
              checked={mood}
              disabled={disabled}
              onChange={(_, data) => setMood(data.checked === true)}
            />
          )}
        </fieldset>
        {openError && (
          <MessageBar intent="error" role="alert">
            <MessageBarBody>{openError}</MessageBarBody>
          </MessageBar>
        )}
        {!disabled && (
          <div className={s.row}>
            <Button
              appearance="primary"
              className={s.target}
              disabledFocusable={!everyBox || opening}
              onClick={() => everyBox && !opening && open()}
            >
              {opening ? 'Opening…' : 'Open this section'}
            </Button>
            <Button className={s.target} onClick={() => onAnswer(gated.key, { optIn: false })}>
              Skip this section
            </Button>
          </div>
        )}
        {gated.gate.decline && <p className={s.hint}>{gated.gate.decline}</p>}
      </div>
    );

  const moodBefore = answers[gated.mood.before.key] !== undefined;
  const support = supportFor(gated, answers);
  const leave = () => {
    for (const key of keysInside(gated)) if (answers[key] !== undefined) onAnswer(key, null);
    onAnswer(gated.key, { optIn: false });
  };
  return (
    <div className={s.part}>
      <Mood gated={gated} which="before" props={props} />
      {support === 'low-before' && <SupportCard reason={support} />}
      {moodBefore && (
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
          {support !== null && support !== 'low-before' && <SupportCard reason={support} />}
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
