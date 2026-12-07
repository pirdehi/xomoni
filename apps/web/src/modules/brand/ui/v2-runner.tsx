'use client';
// One of the five tests in progress (#617): its parts one page at a time (a page per part, whatever its kind), opened
// at the first question not answered, so a take picks up where it stopped on any day and any device. Every answer is
// saved as it is given (`client/answer-saver.ts`, through the five tests' route), with *Try again* after a failure and
// what isn't saved sent as the page closes. Its progress shows per level. *Finish* finishes the level the take is at;
// a finished take shows its done state, and at basic either *Continue to advanced* (only when the paid level is the
// person's, #620) or the advanced level as a locked preview with a neutral call to action. The test's sources close
// every page.
import {
  Badge,
  Button,
  Field,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  ProgressBar,
} from '@fluentui/react-components';
import { CheckmarkCircle20Regular, LockClosed20Regular } from '@fluentui/react-icons';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { TextLink } from '@/shared/ui/links';
import { type SaverState, type SendAnswers, createAnswerSaver } from '../client/answer-saver';
import { sendAnswersV2 } from '../client/answer-saver-v2';
import {
  type AnswersV2,
  type JsonValue,
  askedAt,
  entriesOf,
  locateKey,
  partsAt,
  progressV2,
} from '../domain/answers-v2';
import type { Level, PublicInstrumentV2 } from '../domain/instrument-v2';
import { BRAND_ROUTES } from '../domain/routes';
import type { AdvancedAccess, TakeV2 } from '../domain/session-v2';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { V2_WORDS } from './v2-content';
import { GatedSection } from './v2-gated';
import { SimplePartView } from './v2-part';
import { SourcesList } from './v2-sources';

/** What the runner asks the server to do; a page wires the Server Actions, the sample its own. */
export interface RunnerActions {
  /** Finishes the level the take is at. */
  finish(): Promise<{ error?: string }>;
  /** Continues the finished basic take to advanced. */
  continueAdvanced(): Promise<{ error?: string }>;
}

/** What the page says about saving, and *Try again* after a failure. */
function SaveStatus({ state, onRetry }: { state: SaverState; onRetry: () => void }) {
  const s = useBrandStyles();
  if (state.status === 'error' && state.error)
    return (
      <MessageBar intent="error" role="alert">
        <MessageBarBody>{state.error}</MessageBarBody>
        <MessageBarActions>
          <Button onClick={onRetry}>Try again</Button>
        </MessageBarActions>
      </MessageBar>
    );
  const text =
    state.status === 'saving' || state.unsaved > 0
      ? 'Saving…'
      : state.status === 'saved'
        ? 'All answers saved.'
        : 'Each answer is saved as you give it.';
  return (
    <p className={s.muted} aria-live="polite">
      {text}
    </p>
  );
}

/** One level's progress bar. */
function LevelBar({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <Field label={label} hint={`${String(done)} of ${String(total)} answered`}>
      <ProgressBar value={total === 0 ? 1 : done / total} />
    </Field>
  );
}

/** The parts the advanced level adds, by title, for the locked preview. */
export function advancedOnlyTitles(test: PublicInstrumentV2): string[] {
  const titles: string[] = [];
  for (const part of test.parts) {
    if (part.kind === 'rater-form') continue;
    if (part.level === 'advanced') {
      titles.push(part.title ?? 'More questions');
      continue;
    }
    if (part.kind !== 'gated' && entriesOf(part).some((e) => !askedAt(e.level, 'basic')))
      titles.push(`More of ${part.title ?? 'this part'}`);
  }
  return titles;
}

/** The advanced level, locked: what it adds, and a neutral call to action (never a price). */
export function AdvancedPreview({ test, access }: { test: PublicInstrumentV2; access: AdvancedAccess }) {
  const s = useBrandStyles();
  const advanced = progressV2(test, 'advanced', {}).total - progressV2(test, 'basic', {}).total;
  return (
    <section className={s.card} aria-labelledby="advanced-preview">
      <h2 id="advanced-preview" className={s.subtitle}>
        <LockClosed20Regular aria-hidden /> {V2_WORDS.lockedTitle}
      </h2>
      <p className={s.text}>{V2_WORDS.lockedLead}</p>
      <ul className={s.list}>
        {advancedOnlyTitles(test).map((title) => (
          <li key={title}>{title}</li>
        ))}
      </ul>
      <p className={s.muted}>{String(advanced)} more questions.</p>
      <div>
        <Button appearance="primary" disabledFocusable aria-describedby="advanced-preview-note">
          {V2_WORDS.lockedCta}
        </Button>
      </div>
      <p id="advanced-preview-note" className={s.muted}>
        {access === 'expired' ? V2_WORDS.expiredNote : V2_WORDS.lockedNote}
      </p>
    </section>
  );
}

/** The step a key's part is on. */
function stepOf(steps: readonly { part: { key: string } }[], test: PublicInstrumentV2, key: string | null): number {
  // Everything answered: the last part, where *Finish* is.
  if (key === null) return Math.max(0, steps.length - 1);
  const found = locateKey(test, key);
  if (!found) return 0;
  const partKey = found.role === 'item' || found.role === 'rank' ? (found.gated ?? found.part).key : found.gated.key;
  return Math.max(
    0,
    steps.findIndex((step) => step.part.key === partKey),
  );
}

/** A finished level: what is done, and what comes next. */
function Done({
  test,
  take,
  access,
  actions,
}: {
  test: PublicInstrumentV2;
  take: TakeV2;
  access: AdvancedAccess;
  actions: RunnerActions;
}) {
  const s = useBrandStyles();
  const [error, setError] = useState<string | null>(null);
  const [going, start] = useTransition();
  return (
    <>
      <section className={s.card} aria-labelledby="test-done">
        <h2 id="test-done" className={s.subtitle}>
          <CheckmarkCircle20Regular aria-hidden />{' '}
          {take.level === 'advanced' ? V2_WORDS.advancedDone : V2_WORDS.basicDone}
        </h2>
        <p className={s.text}>{V2_WORDS.doneLead}</p>
        {take.level === 'basic' && access === 'active' && (
          <div>
            <Button
              appearance="primary"
              disabled={going}
              onClick={() =>
                start(async () => {
                  const result = await actions.continueAdvanced();
                  setError(result.error ?? null);
                })
              }
            >
              {going ? 'Opening…' : V2_WORDS.continueAdvanced}
            </Button>
          </div>
        )}
        {error && (
          <MessageBar intent="error" role="alert">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
      </section>
      {take.level === 'basic' && access !== 'active' && <AdvancedPreview test={test} access={access} />}
    </>
  );
}

/** A take of one of the five tests: in progress, or done. `send` replaces the route (the sample saves nothing). */
export function TestV2Runner({
  test,
  take,
  access,
  actions,
  send,
  backHref = BRAND_ROUTES.testsV2,
}: {
  test: PublicInstrumentV2;
  take: TakeV2;
  access: AdvancedAccess;
  actions: RunnerActions;
  send?: SendAnswers<JsonValue>;
  backHref?: string;
}) {
  const s = useBrandStyles();
  const level: Level = take.level;
  const [answers, setAnswers] = useState<AnswersV2>(() => ({ ...take.answers }));
  const [saveState, setSaveState] = useState<SaverState>({ status: 'idle', error: null, unsaved: 0, problems: {} });
  const [saver] = useState(() =>
    createAnswerSaver<JsonValue>({ sessionId: take.id, send: send ?? sendAnswersV2(test.key), onChange: setSaveState }),
  );
  const steps = useMemo(() => partsAt(test, level), [test, level]);
  const [step, setStep] = useState(() => stepOf(steps, test, progressV2(test, level, take.answers).next));
  const [finishError, setFinishError] = useState<string | null>(null);
  const [finishing, startFinishing] = useTransition();
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    const leave = () => saver.leave();
    const hidden = () => {
      if (document.visibilityState === 'hidden') saver.leave();
    };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hidden);
      saver.leave();
    };
  }, [saver]);

  // A new page: the focus goes to its heading, so a keyboard or a screen reader starts at its top.
  useEffect(() => {
    if (moved.current) stepHeading.current?.focus();
  }, [step]);

  const done = take.status === 'completed';
  const basic = progressV2(test, 'basic', answers);
  const advanced = progressV2(test, 'advanced', answers);
  const current = level === 'advanced' ? advanced : basic;

  const goTo = (next: number) => {
    moved.current = true;
    setStep(next);
  };
  const answer = (key: string, value: JsonValue | null, options?: { readonly defer?: boolean }) => {
    setFinishError(null);
    setAnswers((now) => {
      const { [key]: _cleared, ...rest } = now;
      return value === null ? rest : { ...rest, [key]: value };
    });
    saver.set(key, value, options);
  };
  const finish = () => {
    setFinishError(null);
    if (!current.complete) {
      const left = current.total - current.done;
      setFinishError(`Answer every question to finish: ${String(left)} ${left === 1 ? 'is' : 'are'} left.`);
      const open = stepOf(steps, test, current.next);
      if (open !== step) goTo(open);
      return;
    }
    startFinishing(async () => {
      if (!(await saver.flush())) {
        setFinishError('Your last answers aren’t saved yet. Try again in a moment.');
        return;
      }
      const result = await actions.finish();
      if (result.error) setFinishError(result.error);
    });
  };

  const shown = steps[step];
  const last = step === steps.length - 1;
  const partProps = { level, answers, problems: saveState.problems, onAnswer: answer, readOnly: done };

  return (
    <>
      <div className={s.row}>
        <Badge appearance="tint" color={level === 'advanced' ? 'brand' : 'informative'}>
          {V2_WORDS.level[level]} level
        </Badge>
        {test.minutes && (
          <span className={s.muted}>
            About {String(level === 'advanced' ? test.minutes.advanced : test.minutes.basic)} minutes
          </span>
        )}
      </div>
      <h1 className={s.title}>{test.title}</h1>
      <p className={s.lead}>{test.intro}</p>
      <NonClinicalNote />
      <LevelBar label="Basic level" done={basic.done} total={basic.total} />
      {level === 'advanced' && <LevelBar label="Advanced level" done={advanced.done} total={advanced.total} />}

      {done ? (
        <Done test={test} take={take} access={access} actions={actions} />
      ) : (
        <>
          <SaveStatus state={saveState} onRetry={() => void saver.flush()} />
          {shown && (
            <section className={s.stack} aria-labelledby="v2-step">
              <p className={s.muted}>
                Part {String(step + 1)} of {String(steps.length)}
              </p>
              <h2 id="v2-step" ref={stepHeading} tabIndex={-1} className={s.subtitle}>
                {shown.part.title ?? test.title}
              </h2>
              {shown.part.intro && <p className={s.text}>{shown.part.intro}</p>}
              {shown.part.kind === 'gated' ? (
                <GatedSection {...partProps} part={shown.part} />
              ) : (
                <SimplePartView {...partProps} part={shown.part} />
              )}
            </section>
          )}
          {finishError && (
            <MessageBar intent="error" role="alert">
              <MessageBarBody>{finishError}</MessageBarBody>
            </MessageBar>
          )}
          <div className={s.row}>
            {step > 0 && <Button onClick={() => goTo(step - 1)}>Previous</Button>}
            {!last && (
              <Button appearance="primary" onClick={() => goTo(step + 1)}>
                Next
              </Button>
            )}
            {last && (
              <Button appearance="primary" disabled={finishing} onClick={finish}>
                {finishing ? 'Finishing…' : `Finish the ${V2_WORDS.level[level].toLowerCase()} level`}
              </Button>
            )}
          </div>
        </>
      )}
      <p className={s.text}>
        <TextLink href={backHref}>{done ? 'Back to your tests' : 'Save and finish later'}</TextLink>
      </p>
      <SourcesList test={test} />
    </>
  );
}
