'use client';
// One of the five tests in progress (#617): its parts one page at a time (a page per part, a big part over pages of
// about the same size, `domain/pages-v2.ts`), opened on the page of the first question not answered, so a take picks up
// where it stopped on any day and any device. Every answer is saved as it is given (`client/answer-saver.ts`, through
// the five tests' route), with *Try again* after a failure and what isn't saved sent as the page closes; an answer the
// server refuses stays marked under its question and listed until it is changed. The progress shows per level, counted
// from what the server saved. The test's intro opens its first page only. *Finish* finishes the level the take is at:
// an optional prompt left empty counts as skipped, and anything else left is named, each with a way to it. A finished
// take shows its done state with a link to its results (#621), the way to the next test, and at basic what the
// advanced level adds with *Continue to advanced*, open to everyone until the payment task (#620; the founder's
// decision of 2026-12-07: no paywall until then). The test's sources close every page.
import {
  Badge,
  Button,
  Field,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  ProgressBar,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { CheckmarkCircle20Regular } from '@fluentui/react-icons';
import { type ReactNode, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { type SaverState, type SendAnswers, createAnswerSaver } from '../client/answer-saver';
import { sendAnswersV2, tooEarlyV2 } from '../client/answer-saver-v2';
import {
  type AnswersV2,
  type JsonValue,
  answerV2Problem,
  askedAt,
  entriesOf,
  isDoneV2,
  levelKeysV2,
  locateKey,
  progressV2,
} from '../domain/answers-v2';
import type { Level, PublicInstrumentV2, PublicPart } from '../domain/instrument-v2';
import { type TestPageV2, pageOfKey, pagesV2, questionWords } from '../domain/pages-v2';
import { BRAND_ROUTES, testV2ResultsPath } from '../domain/routes';
import type { AdvancedAccess, TakeV2 } from '../domain/session-v2';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { V2_WORDS } from './v2-content';
import { type GateConsent, GatedSection } from './v2-gated';
import { SimplePartView } from './v2-part';
import { SourcesList } from './v2-sources';

/** What the runner asks the server to do; a page wires the Server Actions, the sample its own. */
export interface RunnerActions {
  /** Finishes the level the take is at. */
  finish(): Promise<{ error?: string }>;
  /** Continues the finished basic take to advanced. */
  continueAdvanced(): Promise<{ error?: string }>;
}

/** The test after this one, for the done state's way on: its title and its address. */
export interface NextTestLink {
  readonly title: string;
  readonly href: string;
}

const useStyles = makeStyles({
  list: {
    margin: 0,
    paddingLeft: tokens.spacingHorizontalXL,
    listStyleType: 'disc',
    color: tokens.colorNeutralForeground2,
  },
  jumps: {
    margin: 0,
    paddingLeft: tokens.spacingHorizontalXL,
    listStyleType: 'disc',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
  },
});

/** How many missing answers the finish message names before it only counts the rest. */
const NAMED_AT_MOST = 5;

/** A list of questions, each a link that shows it on its page. */
function JumpList({
  test,
  level,
  keys,
  onJump,
}: {
  test: PublicInstrumentV2;
  level: Level;
  keys: readonly string[];
  onJump: (key: string) => void;
}) {
  const own = useStyles();
  const named = keys.slice(0, NAMED_AT_MOST);
  const rest = keys.length - named.length;
  return (
    <ul className={own.jumps}>
      {named.map((key) => (
        <li key={key}>
          <Link as="button" type="button" onClick={() => onJump(key)}>
            {questionWords(test, level, key) ?? key}
          </Link>
        </li>
      ))}
      {rest > 0 && <li>{V2_WORDS.andMore(rest)}</li>}
    </ul>
  );
}

/** What the page says about saving: *Try again* after a failed write, the refused answers listed, or how it stands. */
function SaveStatus({ state, onRetry, refused }: { state: SaverState; onRetry: () => void; refused: ReactNode }) {
  const s = useBrandStyles();
  const count = Object.keys(state.problems).length;
  // A write that failed and is kept to send again: its answers are waiting (refused ones aren't).
  const failed = state.status === 'error' && state.error && state.unsaved > 0;
  if (failed || count > 0)
    return (
      <>
        {failed && (
          <MessageBar intent="error" role="alert">
            <MessageBarBody>{state.error}</MessageBarBody>
            <MessageBarActions>
              <Button onClick={onRetry}>Try again</Button>
            </MessageBarActions>
          </MessageBar>
        )}
        {count > 0 && (
          <MessageBar intent="warning" role="alert" layout="multiline">
            <MessageBarBody>
              {V2_WORDS.refused(count)}
              {refused}
            </MessageBarBody>
          </MessageBar>
        )}
      </>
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

/** A part's title: its own, or words for its kind when it has none (never the test's title again). */
export function partTitle(part: PublicPart): string {
  if (part.kind === 'gated' || part.kind === 'rater-form') return part.title;
  return part.title ?? V2_WORDS.partTitle[part.kind];
}

/**
 * What the advanced level adds, by part, as the done state lists it before *Continue to advanced*: a part only advanced
 * asks by its title, a part advanced asks more of with how many more. Nothing for a test of one part: the count says
 * it all.
 */
export function advancedOnlyTitles(test: PublicInstrumentV2): string[] {
  const parts = test.parts.filter((part) => part.kind !== 'rater-form');
  const titles: string[] = [];
  for (const part of parts) {
    if (part.level === 'advanced') {
      titles.push(partTitle(part));
      continue;
    }
    if (part.kind === 'gated') continue;
    const more = entriesOf(part).filter((entry) => !askedAt(entry.level, 'basic')).length;
    if (more > 0) titles.push(`${partTitle(part)} (${String(more)} more)`);
  }
  return parts.length === 1 ? [] : titles;
}

/** How many more questions the advanced level asks than basic. */
export function advancedCount(test: PublicInstrumentV2): number {
  return progressV2(test, 'advanced', {}).total - progressV2(test, 'basic', {}).total;
}

/**
 * The page's words for where it is: the part among the parts and the page among its part's, either left out when it
 * is the only one ("Part 2 of 5 · Page 1 of 3", "Page 2 of 5", or nothing for a test of one short part).
 */
export function pagePosition(page: TestPageV2): string {
  return [
    page.parts > 1 ? `Part ${String(page.partIndex + 1)} of ${String(page.parts)}` : null,
    page.pages > 1 ? `Page ${String(page.page + 1)} of ${String(page.pages)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * What is left to answer before *Finish*, at `level`: every key not done, in the order asked, less what goes without
 * saying (the questions inside a gated section still to open, or whose mood check comes first). `skipped` are the
 * optional prompts left empty, counted as skipped at *Finish*: they can be skipped now (their section is open).
 */
export function leftToAnswer(
  test: PublicInstrumentV2,
  level: Level,
  answers: AnswersV2,
): { readonly missing: string[]; readonly skipped: string[] } {
  const missing: string[] = [];
  const skipped: string[] = [];
  const closed = new Set<string>();
  for (const key of levelKeysV2(test, level)) {
    if (isDoneV2(test, level, answers, key)) continue;
    const found = locateKey(test, key);
    const gated = !found || found.role === 'gate' ? null : found.gated;
    if (gated && closed.has(gated.key)) continue;
    if (found?.role === 'gate' || found?.role === 'mood-before') closed.add(found.gated.key);
    if (found?.role === 'item' && found.part.kind === 'written') {
      const item = found.part.items.find((candidate) => candidate.key === key);
      if (item?.skippable && answerV2Problem(test, level, answers, key, { skipped: true }) === null) {
        skipped.push(key);
        continue;
      }
    }
    missing.push(key);
  }
  return { missing, skipped };
}

/** A finished level: what is done, what comes next, and the way to the next test. */
function Done({
  test,
  take,
  access,
  actions,
  next,
  resultsHref,
}: {
  test: PublicInstrumentV2;
  take: TakeV2;
  access: AdvancedAccess;
  actions: RunnerActions;
  next: NextTestLink | null;
  resultsHref: string;
}) {
  const s = useBrandStyles();
  const own = useStyles();
  const [error, setError] = useState<string | null>(null);
  const [going, start] = useTransition();
  const more = take.level === 'basic' && access === 'active';
  const adds = advancedOnlyTitles(test);
  return (
    <section className={s.card} aria-labelledby="test-done">
      <h2 id="test-done" className={s.subtitle}>
        <CheckmarkCircle20Regular aria-hidden />{' '}
        {take.level === 'advanced' ? V2_WORDS.advancedDone : V2_WORDS.basicDone}
      </h2>
      <p className={s.text}>{V2_WORDS.doneLead}</p>
      <p className={s.text}>
        <TextLink href={resultsHref}>{V2_WORDS.seeResults}</TextLink>
      </p>
      {more && (
        <>
          <p className={s.text}>
            {V2_WORDS.advancedLead} {String(advancedCount(test))} more questions{adds.length > 0 ? ':' : '.'}
          </p>
          {adds.length > 0 && (
            <ul className={own.list}>
              {adds.map((title) => (
                <li key={title}>{title}</li>
              ))}
            </ul>
          )}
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
        </>
      )}
      {next && (
        <p className={s.text}>
          {V2_WORDS.nextTest}{' '}
          <ButtonLink href={next.href} appearance={more ? 'secondary' : 'primary'}>
            {next.title}
          </ButtonLink>
        </p>
      )}
      {error && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
    </section>
  );
}

/** Applies a saved write to the answers the server holds: a value written, `null` cleared. */
function applied(answers: AnswersV2, write: Readonly<Record<string, JsonValue | null>>): AnswersV2 {
  const next = new Map(Object.entries(answers));
  for (const [key, value] of Object.entries(write)) {
    if (value === null) next.delete(key);
    else next.set(key, value);
  }
  return Object.fromEntries(next);
}

/** A take of one of the five tests: in progress, or done. `send` replaces the route (the sample saves nothing). */
export function TestV2Runner({
  test,
  take,
  access,
  actions,
  send,
  gate,
  backHref = BRAND_ROUTES.testsV2,
  next = null,
  resultsHref = testV2ResultsPath(test.key),
}: {
  test: PublicInstrumentV2;
  take: TakeV2;
  access: AdvancedAccess;
  actions: RunnerActions;
  send?: SendAnswers<JsonValue>;
  /** What an opt-in section asks of the server before it opens (#622); the sample gives nothing. */
  gate?: GateConsent;
  backHref?: string;
  /** The test after this one, offered once this one is done. */
  next?: NextTestLink | null;
  /** Where a finished level's results are: the test's results page, or the sample's. */
  resultsHref?: string;
}) {
  const s = useBrandStyles();
  const level: Level = take.level;
  // What the person has given, as the page shows it, and what the server has saved, which the progress counts.
  const [answers, setAnswers] = useState<AnswersV2>(() => ({ ...take.answers }));
  const [saved, setSaved] = useState<AnswersV2>(() => ({ ...take.answers }));
  const [saveState, setSaveState] = useState<SaverState>({ status: 'idle', error: null, unsaved: 0, problems: {} });
  const [saver] = useState(() =>
    createAnswerSaver<JsonValue>({
      sessionId: take.id,
      send: send ?? sendAnswersV2(test.key),
      onChange: setSaveState,
      retryable: tooEarlyV2,
      onSaved: (write) => setSaved((now) => applied(now, write)),
    }),
  );
  const pages = useMemo(() => pagesV2(test, level), [test, level]);
  const [step, setStep] = useState(() => pageOfKey(pages, test, level, progressV2(test, level, take.answers).next));
  const [finishError, setFinishError] = useState<string | null>(null);
  const [missing, setMissing] = useState<readonly string[]>([]);
  const [finishing, startFinishing] = useTransition();
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const stepSection = useRef<HTMLElement>(null);
  const moved = useRef(false);
  // A question to show once its page is drawn: one the finish message or the refused list pointed to.
  const [shownKey, setShownKey] = useState<{ key: string } | null>(null);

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

  // A new page: the focus goes to its heading, so a keyboard or a screen reader starts at its top; or to the
  // question a link pointed to, which is scrolled into view.
  useEffect(() => {
    if (shownKey) {
      const question = [...(stepSection.current?.querySelectorAll<HTMLElement>('[data-question]') ?? [])].find(
        (element) => element.dataset.question === shownKey.key,
      );
      if (question) {
        question.scrollIntoView({ block: 'center' });
        const control = question.querySelector<HTMLElement>(
          'input:not([disabled]), textarea:not([disabled]), button:not([disabled])',
        );
        (control ?? question).focus();
        return;
      }
    }
    if (moved.current) stepHeading.current?.focus();
  }, [step, shownKey]);

  const done = take.status === 'completed';
  const basic = progressV2(test, 'basic', saved);
  const advanced = progressV2(test, 'advanced', saved);

  const goTo = (page: number) => {
    moved.current = true;
    setShownKey(null);
    setStep(page);
  };
  const show = (key: string) => {
    moved.current = true;
    setStep(pageOfKey(pages, test, level, key));
    setShownKey({ key });
  };
  const answer = (key: string, value: JsonValue | null, options?: { readonly defer?: boolean }) => {
    setFinishError(null);
    setMissing([]);
    setAnswers((now) => {
      const { [key]: _cleared, ...rest } = now;
      return value === null ? rest : { ...rest, [key]: value };
    });
    saver.set(key, value, options);
  };
  const finish = () => {
    setFinishError(null);
    setMissing([]);
    const left = leftToAnswer(test, level, answers);
    if (left.missing.length > 0) {
      const count = left.missing.length;
      setFinishError(`Answer every question to finish: ${String(count)} ${count === 1 ? 'is' : 'are'} left.`);
      setMissing(left.missing);
      const first = left.missing[0];
      if (first !== undefined && pageOfKey(pages, test, level, first) !== step) show(first);
      return;
    }
    startFinishing(async () => {
      // An optional prompt left empty is skipped, as *Skip this question* would.
      for (const key of left.skipped) answer(key, { skipped: true });
      if (!(await saver.flush())) {
        const refused = Object.keys(saver.state().problems);
        setFinishError(refused.length > 0 ? V2_WORDS.refused(refused.length) : V2_WORDS.notSavedYet);
        setMissing(refused);
        return;
      }
      const result = await actions.finish();
      if (result.error) setFinishError(result.error);
    });
  };

  const shown = pages[step];
  const last = step === pages.length - 1;
  const partProps = { level, answers, problems: saveState.problems, onAnswer: answer, readOnly: done };
  const position = shown ? pagePosition(shown) : '';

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
      {(done || step === 0) && <p className={s.lead}>{test.intro}</p>}
      <NonClinicalNote />
      <LevelBar label="Basic level" done={basic.done} total={basic.total} />
      {level === 'advanced' && <LevelBar label="Advanced level" done={advanced.done} total={advanced.total} />}

      {done ? (
        <Done test={test} take={take} access={access} actions={actions} next={next} resultsHref={resultsHref} />
      ) : (
        <>
          <SaveStatus
            state={saveState}
            onRetry={() => void saver.flush()}
            refused={
              <JumpList test={test} level={level} keys={Object.keys(saveState.problems)} onJump={(key) => show(key)} />
            }
          />
          {shown && (
            <section ref={stepSection} className={s.stack} aria-labelledby="v2-step">
              {position && <p className={s.muted}>{position}</p>}
              <h2 id="v2-step" ref={stepHeading} tabIndex={-1} className={s.subtitle}>
                {partTitle(shown.part)}
              </h2>
              {shown.part.intro && <p className={s.text}>{shown.part.intro}</p>}
              {shown.part.kind === 'gated' ? (
                <GatedSection {...partProps} part={shown.part} gate={gate} />
              ) : (
                <SimplePartView {...partProps} part={shown.part} range={{ from: shown.from, to: shown.to }} />
              )}
            </section>
          )}
          {finishError && (
            <MessageBar intent="error" role="alert" layout="multiline">
              <MessageBarBody>
                {finishError}
                {missing.length > 0 && <JumpList test={test} level={level} keys={missing} onJump={show} />}
              </MessageBarBody>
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
