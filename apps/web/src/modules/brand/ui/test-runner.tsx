'use client';
// A test in progress (#541): its statements ten at a time (a questionnaire on one page), opened where the person
// stopped, with how far they are, every answer saved as it is given, and *Finish*, which saves what is left and asks the
// server to score the test. A failed save keeps the answer on the page and in the saver, with *Try again*. Closing or
// hiding the page sends what isn't saved yet.
import { Button, Field, MessageBar, MessageBarActions, MessageBarBody, ProgressBar } from '@fluentui/react-components';
import { useEffect, useRef, useState, useTransition } from 'react';
import { TextLink } from '@/shared/ui/links';
import { type SaverState, createAnswerSaver } from '../client/answer-saver';
import type { AnswerValue } from '../domain/answers';
import { BRAND_ROUTES } from '../domain/routes';
import { progress } from '../domain/scoring';
import type { TestSession } from '../domain/session';
import { finishTest } from '../server/actions';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { type AnswerChange, LikertQuestion, QuestionField } from './questions';

/** How many Likert statements a page shows. */
export const STATEMENTS_PER_PAGE = 10;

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
  return <p className={s.muted}>{text}</p>;
}

/** The page of `index` among `count` items, `perPage` a page. */
const pageOf = (index: number, perPage: number) => Math.floor(index / perPage);

/** The test page for one session in progress. */
export function TestRunner({ session }: { session: TestSession }) {
  const s = useBrandStyles();
  const { instrument } = session;
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() => ({ ...session.answers }));
  const [saveState, setSaveState] = useState<SaverState>({ status: 'idle', error: null, unsaved: 0, problems: {} });
  const [saver] = useState(() => createAnswerSaver({ sessionId: session.id, onChange: setSaveState }));
  const [finishError, setFinishError] = useState<string | null>(null);
  const [finishing, startFinishing] = useTransition();
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const likert = instrument.kind === 'likert';
  const perPage = likert ? STATEMENTS_PER_PAGE : Math.max(1, instrument.items.length);
  const pages = Math.max(1, Math.ceil(instrument.items.length / perPage));
  const firstOpen = (current: Record<string, AnswerValue>) =>
    instrument.items.findIndex((item) => !Object.hasOwn(current, item.key));
  const [page, setPage] = useState(() => {
    const open = firstOpen(session.answers);
    return open < 0 ? pages - 1 : pageOf(open, perPage);
  });
  const state = progress(instrument, answers);

  // What isn't saved yet goes as the page closes, hides (a phone switching apps) or is left for another page.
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

  // A new page of statements: the focus goes to its heading, so a keyboard or a screen reader starts at its top.
  useEffect(() => {
    if (moved.current) pageHeading.current?.focus();
  }, [page]);

  const goTo = (next: number) => {
    moved.current = true;
    setPage(next);
  };

  const answer: AnswerChange = (itemKey, value, options) => {
    setFinishError(null);
    setAnswers((current) => {
      const { [itemKey]: _cleared, ...rest } = current;
      return value === null ? rest : { ...current, [itemKey]: value };
    });
    saver.set(itemKey, value, options);
  };

  const finish = () => {
    setFinishError(null);
    if (!state.complete) {
      const left = state.total - state.answered;
      setFinishError(`Answer every question to finish: ${String(left)} ${left === 1 ? 'is' : 'are'} left.`);
      const open = firstOpen(answers);
      if (open >= 0 && pageOf(open, perPage) !== page) goTo(pageOf(open, perPage));
      return;
    }
    startFinishing(async () => {
      if (!(await saver.flush())) {
        setFinishError('Your last answers aren’t saved yet. Try again in a moment.');
        return;
      }
      const result = await finishTest(session.id);
      if (result.error) setFinishError(result.error);
    });
  };

  const from = page * perPage;
  const shown = instrument.items.slice(from, from + perPage);
  const last = page === pages - 1;

  return (
    <>
      <h1 className={s.title}>{instrument.title}</h1>
      <p className={s.lead}>{instrument.intro}</p>
      <NonClinicalNote />
      <Field label="Your progress" hint={`${String(state.answered)} of ${String(state.total)} answered`}>
        <ProgressBar value={state.total === 0 ? 1 : state.answered / state.total} />
      </Field>
      <SaveStatus state={saveState} onRetry={() => void saver.flush()} />

      <section className={s.stack} aria-labelledby="brand-test-page">
        <h2 id="brand-test-page" ref={pageHeading} tabIndex={-1} className={s.subtitle}>
          {likert
            ? `Statements ${String(from + 1)} to ${String(from + shown.length)} of ${String(instrument.items.length)}`
            : 'Your answers'}
        </h2>
        {likert && <p className={s.text}>How well does each statement describe you?</p>}
        <div>
          {instrument.kind === 'likert'
            ? instrument.items
                .slice(from, from + perPage)
                .map((item, index) => (
                  <LikertQuestion
                    key={item.key}
                    item={item}
                    number={from + index + 1}
                    scale={instrument.scale}
                    value={answers[item.key]}
                    problem={saveState.problems[item.key]}
                    onAnswer={answer}
                  />
                ))
            : instrument.items.map((item) => (
                <QuestionField
                  key={item.key}
                  item={item}
                  value={answers[item.key]}
                  problem={saveState.problems[item.key]}
                  onAnswer={answer}
                  onLeave={() => void saver.flush()}
                />
              ))}
        </div>
      </section>

      {finishError && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>{finishError}</MessageBarBody>
        </MessageBar>
      )}
      <div className={s.row}>
        {page > 0 && <Button onClick={() => goTo(page - 1)}>Previous</Button>}
        {!last && (
          <Button appearance="primary" onClick={() => goTo(page + 1)}>
            Next
          </Button>
        )}
        {last && (
          <Button appearance="primary" disabled={finishing} onClick={finish}>
            {finishing ? 'Finishing…' : 'Finish and see results'}
          </Button>
        )}
      </div>
      <p className={s.text}>
        <TextLink href={BRAND_ROUTES.tests}>Save and finish later</TextLink>
      </p>
    </>
  );
}
