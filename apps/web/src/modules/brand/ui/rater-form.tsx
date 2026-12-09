'use client';
// /rate/<token> (#619, ADR-0061): the page a rater opens from their link, with no account, on a phone first. Waiting:
// the form's welcome, its own privacy notice, its questions (one option, a point of a scale, a few words, each item
// rated or *Can't say*, written answers with their counters), the 18+ confirmation and consent, *Send my view*, and *I'd
// rather not take part*; each answer checked here first, by the form's own rules, and again on the server, every
// problem in Fluent's red error style. Sent: the form's thanks and *Withdraw my answers*. Answered before: that it was,
// never the answer. Closed: that it is. Every withdrawal asks first. All plain text, as React text; nothing of the
// person but the name they chose. Below 480 px a rated item's points are one row of numbers under the scale's end
// words, with *Can't say* on a line of its own, still one radio group whose radios keep their whole names.
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  MessageBar,
  MessageBarBody,
  Radio,
  RadioGroup,
  Textarea,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { type SubmitEvent, useState, useTransition } from 'react';
import { sendRaterAnswers, withdrawRaterAnswers } from '../client/rater-client';
import {
  RATER_ANSWER_MESSAGES,
  type RaterAnswer,
  type RaterAnswerProblem,
  type RaterForm,
  type RaterQuestion,
  raterAnswerProblems,
  withName,
} from '../domain/rater-form';
import { type RaterLinkView, linkDay } from '../domain/raters';
import { charCount } from '../domain/text';
import { useBrandStyles } from './brand-page';
import { ANSWERED_BEFORE, CLOSED_LINK, RATER_FOOTNOTE, SENT_WITHDRAW, WITHDRAWN } from './raters-content';

/** Below a phone's width, a rated item's points become one compact row. */
const PHONE = '@media (max-width: 479px)';

const useStyles = makeStyles({
  target: { minHeight: '44px' },
  fieldset: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    margin: 0,
    padding: tokens.spacingHorizontalL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    minWidth: 0,
    [PHONE]: { padding: tokens.spacingHorizontalS },
  },
  legend: { padding: `0 ${tokens.spacingHorizontalXS}`, fontWeight: tokens.fontWeightSemibold },
  scale: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalXS, [PHONE]: { columnGap: 0 } },
  // On a phone each point takes an equal share of one row, its number under its circle, the whole column its target.
  // Its basis is 1 px, not 0: points of 0 beside *Can't say*'s 100 % would fit one line, and the points would vanish.
  point: { [PHONE]: { flexDirection: 'column', alignItems: 'center', flexGrow: 1, flexBasis: '1px', minWidth: 0 } },
  pointInput: { [PHONE]: { width: '100%' } },
  pointLabel: { [PHONE]: { padding: `0 0 ${tokens.spacingVerticalXS}`, margin: 0, textAlign: 'center' } },
  // The point's words stay in its name for screen readers; on a phone the row above shows the scale's ends instead.
  pointWords: {
    [PHONE]: {
      position: 'absolute',
      width: '1px',
      height: '1px',
      margin: '-1px',
      padding: 0,
      overflow: 'hidden',
      clipPath: 'inset(50%)',
      whiteSpace: 'nowrap',
      border: 0,
    },
  },
  unknown: { [PHONE]: { flexBasis: '100%' } },
  ends: {
    display: 'none',
    [PHONE]: {
      display: 'grid',
      gridTemplateColumns: '1fr auto 1fr',
      gap: tokens.spacingHorizontalXS,
      color: tokens.colorNeutralForeground3,
      fontSize: tokens.fontSizeBase200,
      lineHeight: tokens.lineHeightBase200,
    },
  },
  endHigh: { textAlign: 'end' },
  item: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0 },
  picks: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
    gap: tokens.spacingHorizontalXS,
  },
});

type Scale = { min: number; max: number; labels?: string[]; anchors?: Record<string, string> };

/** A scale's points, low to high. */
const pointsOf = (scale: { min: number; max: number }) =>
  Array.from({ length: scale.max - scale.min + 1 }, (_, i) => scale.min + i);

/** A point's own words: its label, else its anchor, else none. */
const pointWords = (scale: Scale, point: number): string | undefined =>
  scale.labels?.[point - scale.min] ?? scale.anchors?.[String(point)];

/** A point's name: its number, then its words when it has some (`3 · Fairly well`). */
function pointLabel(scale: Scale, point: number): string {
  const words = pointWords(scale, point);
  return words ? `${String(point)} · ${words}` : String(point);
}

/** The words of a scale's lowest and highest points, and of its middle one when it has one, for a phone's row. */
function scaleEnds(scale: Scale): { low?: string; middle?: string; high?: string } {
  const sum = scale.min + scale.max;
  return {
    low: pointWords(scale, scale.min),
    middle: sum % 2 === 0 ? pointWords(scale, sum / 2) : undefined,
    high: pointWords(scale, scale.max),
  };
}

/** The words that say what a problem means, next to its question. */
const problemText = (problem: RaterAnswerProblem | undefined) => (problem ? RATER_ANSWER_MESSAGES[problem] : undefined);

/**
 * A group's problem (the words to pick, the statements to rate) looking like every field's: Fluent's own error message,
 * red, with its icon, announced as an alert. `id` lets the group point to it.
 */
function GroupProblem({ id, text }: { id: string; text: string }) {
  return <Field validationState="error" validationMessage={{ id, children: text }} />;
}

/** One question, its answer and its problem. */
function Question({
  q,
  name,
  value,
  problem,
  onChange,
}: {
  q: RaterQuestion;
  name: string;
  value: RaterAnswer | undefined;
  problem: RaterAnswerProblem | undefined;
  onChange: (value: RaterAnswer | undefined) => void;
}) {
  const s = useBrandStyles();
  const r = useStyles();
  const id = `rater-q-${q.key}`;
  const label = withName(q.text, name);
  const hint = q.helper ? withName(q.helper, name) : undefined;
  const validation = problem ? { validationMessage: problemText(problem), validationState: 'error' as const } : {};

  if (q.kind === 'text') {
    const text = typeof value === 'string' ? value : '';
    return (
      <Field
        label={label}
        hint={`${hint ? `${hint} ` : ''}${String(charCount(text))} of ${String(q.maxLength)} characters${q.required ? '' : ', optional'}.`}
        required={q.required}
        {...validation}
      >
        <Textarea
          value={text}
          resize="vertical"
          maxLength={q.maxLength}
          onChange={(_, data) => onChange(data.value === '' ? undefined : data.value)}
        />
      </Field>
    );
  }

  if (q.kind === 'choice' || q.kind === 'scale') {
    const options =
      q.kind === 'choice'
        ? q.options.map((o) => ({ value: o.key, label: o.label, helper: o.helper }))
        : pointsOf(q.scale).map((p) => ({ value: String(p), label: pointLabel(q.scale, p), helper: undefined }));
    return (
      <Field label={label} hint={hint} required={q.required} {...validation}>
        <RadioGroup
          value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
          onChange={(_, data) => onChange(q.kind === 'scale' ? Number(data.value) : data.value)}
        >
          {options.map((o) => (
            <Radio
              key={o.value}
              value={o.value}
              className={r.target}
              label={o.helper ? `${o.label}: ${o.helper}` : o.label}
            />
          ))}
        </RadioGroup>
      </Field>
    );
  }

  if (q.kind === 'pick') {
    const picked = Array.isArray(value) ? (value as readonly string[]) : [];
    const full = picked.length >= q.max;
    return (
      <fieldset className={r.fieldset} aria-describedby={problem ? `${id}-count ${id}-problem` : `${id}-count`}>
        <legend className={r.legend}>
          {label}
          {q.required ? ' *' : ''}
        </legend>
        {hint && <p className={s.muted}>{hint}</p>}
        <p id={`${id}-count`} className={s.muted} aria-live="polite">
          Pick {q.min} to {q.max}: {picked.length} picked.
        </p>
        <div className={r.picks}>
          {q.options.map((o) => {
            const on = picked.includes(o.key);
            return (
              <Checkbox
                key={o.key}
                className={r.target}
                label={o.label}
                checked={on}
                disabled={!on && full}
                onChange={(_, data) => {
                  const next = data.checked ? [...picked, o.key] : picked.filter((k) => k !== o.key);
                  onChange(next.length === 0 ? undefined : next);
                }}
              />
            );
          })}
        </div>
        {problem && <GroupProblem id={`${id}-problem`} text={problemText(problem) ?? ''} />}
      </fieldset>
    );
  }

  // A rating: each item on the same scale, with *Can't say* where offered.
  const ratings: Readonly<Record<string, number | null>> =
    typeof value === 'object' && !Array.isArray(value) ? (value as Readonly<Record<string, number | null>>) : {};
  const unknown = 'unknown';
  const ends = scaleEnds(q.scale);
  return (
    <fieldset className={r.fieldset} aria-describedby={problem ? `${id}-problem` : undefined}>
      <legend className={r.legend}>
        {label}
        {q.required ? ' *' : ''}
      </legend>
      {hint && <p className={s.muted}>{hint}</p>}
      {q.items.map((item) => {
        const current = item.key in ratings ? ratings[item.key] : undefined;
        return (
          <Field key={item.key} label={`${item.label}: ${withName(item.text, name)}`} className={r.item}>
            {/* A phone's row of the scale's end words, hidden from screen readers: each radio's name holds its own. */}
            {(ends.low ?? ends.middle ?? ends.high) && (
              <div className={r.ends} aria-hidden="true">
                <span>{ends.low}</span>
                <span>{ends.middle}</span>
                <span className={r.endHigh}>{ends.high}</span>
              </div>
            )}
            <RadioGroup
              layout="horizontal"
              className={r.scale}
              value={current === undefined ? '' : current === null ? unknown : String(current)}
              onChange={(_, data) => {
                const next = { ...ratings, [item.key]: data.value === unknown ? null : Number(data.value) };
                onChange(next);
              }}
            >
              {pointsOf(q.scale).map((p) => {
                const words = pointWords(q.scale, p);
                return (
                  <Radio
                    key={p}
                    value={String(p)}
                    className={mergeClasses(r.target, r.point)}
                    input={{ className: r.pointInput }}
                    label={{
                      className: r.pointLabel,
                      children: (
                        <>
                          {String(p)}
                          {words && <span className={r.pointWords}>{` · ${words}`}</span>}
                        </>
                      ),
                    }}
                  />
                );
              })}
              {q.allowUnknown && (
                <Radio
                  value={unknown}
                  className={mergeClasses(r.target, r.unknown)}
                  label={q.unknownLabel ?? 'Can’t say'}
                />
              )}
            </RadioGroup>
          </Field>
        );
      })}
      {problem && (
        <GroupProblem
          id={`${id}-problem`}
          text={
            problem === 'invalid' ? 'Rate every statement, or choose that you can’t say.' : (problemText(problem) ?? '')
          }
        />
      )}
    </fieldset>
  );
}

/** Asks before withdrawing (or declining), then does it. */
function WithdrawButton({
  token,
  label,
  question = `${label}?`,
  onDone,
}: {
  token: string;
  label: string;
  /** The dialog's title. */
  question?: string;
  onDone: () => void;
}) {
  const s = useBrandStyles();
  const r = useStyles();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  function withdraw() {
    setError(null);
    startTransition(async () => {
      const reply = await withdrawRaterAnswers(token);
      if (reply.ok) {
        setOpen(false);
        onDone();
      } else setError(reply.message);
    });
  }
  return (
    <>
      <Button className={r.target} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onOpenChange={(_, data) => setOpen(data.open)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{question}</DialogTitle>
            <DialogContent>
              <p className={s.text}>
                Any answers sent with this link are deleted, and the link closes for good. This can’t be undone.
              </p>
              {error && (
                <MessageBar intent="error" role="alert" layout="multiline">
                  <MessageBarBody>{error}</MessageBarBody>
                </MessageBar>
              )}
            </DialogContent>
            <DialogActions>
              <Button className={r.target} onClick={() => setOpen(false)}>
                Keep them
              </Button>
              <Button appearance="primary" className={r.target} disabled={pending} onClick={withdraw}>
                {pending ? 'Withdrawing…' : 'Yes, withdraw'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}

/** The waiting form: welcome, privacy notice, questions, consent, send. */
function OpenForm({
  token,
  name,
  form,
  expiresAt,
  onSent,
  onWithdrawn,
}: {
  token: string;
  name: string;
  form: RaterForm;
  expiresAt: string;
  onSent: () => void;
  onWithdrawn: () => void;
}) {
  const s = useBrandStyles();
  const r = useStyles();
  const [answers, setAnswers] = useState<Record<string, RaterAnswer>>({});
  const [adult, setAdult] = useState(false);
  const [problems, setProblems] = useState<Readonly<Record<string, RaterAnswerProblem>>>({});
  const [error, setError] = useState<string | null>(null);
  const [adultMissing, setAdultMissing] = useState(false);
  const [pending, startTransition] = useTransition();

  function set(key: string, value: RaterAnswer | undefined) {
    setAnswers((current) => {
      const rest = Object.fromEntries(Object.entries(current).filter(([k]) => k !== key));
      return value === undefined ? rest : { ...rest, [key]: value };
    });
  }

  function focusFirst(keys: readonly string[]) {
    const first = form.questions.find((q) => keys.includes(q.key));
    if (first) document.getElementById(`rater-q-${first.key}`)?.scrollIntoView({ block: 'center' });
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const found = raterAnswerProblems(form, answers);
    setProblems(found);
    setAdultMissing(!adult);
    if (Object.keys(found).length > 0 || !adult) {
      setError(Object.keys(found).length > 0 ? 'Some answers need another look.' : null);
      focusFirst(Object.keys(found));
      return;
    }
    startTransition(async () => {
      const reply = await sendRaterAnswers(token, answers, adult);
      if (reply.ok) {
        onSent();
        return;
      }
      setProblems(reply.answers ?? {});
      setError(reply.message);
    });
  }

  return (
    <>
      <h1 className={s.title}>{withName(form.title, name)}</h1>
      <p className={s.lead}>{withName(form.welcome, name)}</p>
      <p className={s.muted}>
        {form.minutes ? `About ${String(form.minutes)} minutes. ` : ''}No account needed. This link works until{' '}
        {linkDay(expiresAt)}.
      </p>
      <section className={s.card} aria-labelledby="rater-privacy">
        <h2 id="rater-privacy" className={s.subtitle}>
          {withName(form.privacy.title, name)}
        </h2>
        <ul className={s.list}>
          {form.privacy.points.map((point) => (
            <li key={point}>{withName(point, name)}</li>
          ))}
        </ul>
      </section>
      <form className={s.stack} onSubmit={submit} noValidate aria-label={withName(form.title, name)}>
        {form.questions.map((q) => (
          <div key={q.key} id={`rater-q-${q.key}`}>
            <Question
              q={q}
              name={name}
              value={answers[q.key]}
              problem={problems[q.key]}
              onChange={(v) => set(q.key, v)}
            />
          </div>
        ))}
        <Field
          {...(adultMissing
            ? { validationMessage: 'Confirm this to send your view.', validationState: 'error' as const }
            : {})}
        >
          <Checkbox
            className={r.target}
            checked={adult}
            onChange={(_, data) => setAdult(data.checked === true)}
            label={withName(form.privacy.consent, name)}
          />
        </Field>
        {error && (
          <MessageBar intent="error" role="alert" layout="multiline">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
        <div className={s.row}>
          <Button type="submit" appearance="primary" className={r.target} disabled={pending}>
            {pending ? 'Sending…' : 'Send my view'}
          </Button>
        </div>
      </form>
      {/* Outside the form: a dialog opened from inside it stayed hidden from assistive technology (aria-hidden). */}
      <div className={s.row}>
        <WithdrawButton
          token={token}
          label="I’d rather not take part"
          question="Decline and close this link?"
          onDone={onWithdrawn}
        />
      </div>
    </>
  );
}

/** The rater's page for the link `token`, as it opened. */
export function RaterLinkPage({ token, link }: { token: string; link: RaterLinkView }) {
  const s = useBrandStyles();
  const [state, setState] = useState<'shown' | 'sent' | 'withdrawn'>('shown');

  let body;
  if (state === 'withdrawn')
    body = (
      <>
        <h1 className={s.title}>Your link is closed</h1>
        <p className={s.lead} role="status">
          {WITHDRAWN}
        </p>
      </>
    );
  else if (state === 'sent' && link.state === 'open')
    body = (
      <>
        <h1 className={s.title}>Thank you</h1>
        <p className={s.lead} role="status">
          {withName(link.form.thanks, link.name)}
        </p>
        <p className={s.text}>{SENT_WITHDRAW}</p>
        <div className={s.row}>
          <WithdrawButton token={token} label="Withdraw my answers" onDone={() => setState('withdrawn')} />
        </div>
      </>
    );
  else if (link.state === 'open')
    body = (
      <OpenForm
        token={token}
        name={link.name}
        form={link.form}
        expiresAt={link.expiresAt}
        onSent={() => {
          setState('sent');
          window.scrollTo({ top: 0 });
        }}
        onWithdrawn={() => setState('withdrawn')}
      />
    );
  else if (link.state === 'answered')
    body = (
      <>
        <h1 className={s.title}>This link was answered</h1>
        <p className={s.lead}>{ANSWERED_BEFORE}</p>
        <p className={s.text}>{SENT_WITHDRAW}</p>
        <div className={s.row}>
          <WithdrawButton token={token} label="Withdraw my answers" onDone={() => setState('withdrawn')} />
        </div>
      </>
    );
  else
    body = (
      <>
        <h1 className={s.title}>This link is closed</h1>
        <p className={s.lead}>{CLOSED_LINK}</p>
      </>
    );

  return (
    <>
      {body}
      <p className={s.muted}>{RATER_FOOTNOTE}</p>
    </>
  );
}
