'use client';
// /brand/interview (#542): the brand AI's follow-up questions, one at a time, with how far the person is. On the first
// visit the page asks the server to start the interview (the brand AI writes five to eight questions, stored); after a
// reload it picks up from the stored questions and answers, never a new call. Each answer is saved as given when the
// person goes on; the last one finishes the interview and opens the analyses. A finished interview shows its answers,
// and a retake once a test was retaken, which asks first and keeps the old one. The brand AI's failures are calm
// messages with *Try again*; the model's own words never reach the page.
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Field,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  ProgressBar,
  Spinner,
  Textarea,
} from '@fluentui/react-components';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { ButtonLink } from '@/shared/ui/links';
import { formatDay } from '../domain/history';
import { INTERVIEW_LIMITS, type InterviewView, checkAnswerText } from '../domain/interview';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem, isAiProblem } from '../domain/problems';
import { BRAND_ROUTES } from '../domain/routes';
import { charCount } from '../domain/text';
import { type BrandActionState, finishInterview, saveInterviewAnswer, startInterview } from '../server/actions';
import { callAction } from './action-call';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import {
  ALL_ANSWERED,
  ANSWER_HINT,
  INTERVIEW_DONE_TEXT,
  INTERVIEW_LEAD,
  INTERVIEW_RETAKE_EXPLAINED,
  NOT_A_DIAGNOSIS,
  PREPARING_QUESTIONS,
} from './content';

/** A refusal the page shows, with what to do next. */
interface Problem {
  readonly message: string;
  readonly problem?: BrandProblem;
}

/** A refusal from an action's answer: its message, or the generic one. */
const problemOf = (state: BrandActionState): Problem => ({
  message: state.error ?? BRAND_PROBLEM_MESSAGES.failed,
  problem: state.problem,
});

/** Whether trying the same again may work: the brand AI's failures, a busy moment, a limit, or anything unexpected. */
const retryable = (problem: BrandProblem | undefined) =>
  problem === undefined ||
  isAiProblem(problem) ||
  problem === 'failed' ||
  problem === 'busy' ||
  problem === 'rate_limited';

/** What went wrong, with *Try again* when trying again may work, or *Reload* when the page is behind another tab. */
export function ProblemBar({ problem, onRetry }: { problem: Problem; onRetry?: () => void }) {
  return (
    <MessageBar intent={problem.problem === 'ai_tomorrow' ? 'warning' : 'error'} role="alert">
      <MessageBarBody>{problem.message}</MessageBarBody>
      <MessageBarActions>
        {problem.problem === 'stale' ? (
          <Button onClick={() => window.location.reload()}>Reload</Button>
        ) : onRetry && retryable(problem.problem) ? (
          <Button onClick={onRetry}>Try again</Button>
        ) : null}
      </MessageBarActions>
    </MessageBar>
  );
}

/** While the brand AI writes the questions: what is happening, or why it didn't, with *Try again*. */
function Preparing({ pending, problem, onRetry }: { pending: boolean; problem: Problem | null; onRetry: () => void }) {
  if (problem && !pending) return <ProblemBar problem={problem} onRetry={onRetry} />;
  return (
    <div role="status">
      <Spinner size="small" labelPosition="after" label={PREPARING_QUESTIONS} />
    </div>
  );
}

/** One question: where it is in the interview, the question, and the answer box with *Save and continue*. */
function QuestionStep({
  interview,
  pending,
  moved,
  testsHref,
  onAnswer,
}: {
  interview: InterviewView;
  pending: boolean;
  /** Whether the person just went on from another question, so the focus moves to this one. */
  moved: boolean;
  /** Where *Finish later* goes: the person's tests (#680). */
  testsHref: string;
  onAnswer: (answer: string) => void;
}) {
  const s = useBrandStyles();
  const index = interview.answers.length;
  const total = interview.questions.length;
  const last = index === total - 1;
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // A new question (a new step, keyed by its place): the focus goes to it, so a keyboard or a screen reader starts there.
  useEffect(() => {
    if (moved) heading.current?.focus();
  }, [moved]);

  const length = charCount(draft);
  const submit = () => {
    const check = checkAnswerText(draft);
    if (!check.ok) {
      setFieldError(
        check.problem === 'too_long'
          ? `Keep your answer to ${INTERVIEW_LIMITS.answerChars.toLocaleString('en')} characters.`
          : BRAND_PROBLEM_MESSAGES.blank_answer,
      );
      return;
    }
    setFieldError(null);
    onAnswer(check.text);
  };

  return (
    <section className={s.stack} aria-labelledby="brand-interview-question">
      <Field label="Your progress" hint={`Question ${String(index + 1)} of ${String(total)}`}>
        <ProgressBar value={total === 0 ? 0 : index / total} />
      </Field>
      <h2 id="brand-interview-question" ref={heading} tabIndex={-1} className={s.subtitle} dir="auto">
        {interview.questions[index]}
      </h2>
      <Field
        label="Your answer"
        hint={`${ANSWER_HINT} ${length.toLocaleString('en')} of ${INTERVIEW_LIMITS.answerChars.toLocaleString('en')} characters.`}
        validationState={fieldError ? 'error' : 'none'}
        validationMessage={fieldError ?? undefined}
      >
        <Textarea
          value={draft}
          rows={6}
          resize="vertical"
          dir="auto"
          onChange={(_, data) => {
            setDraft(data.value);
            if (fieldError) setFieldError(null);
          }}
        />
      </Field>
      <div className={s.row}>
        <Button appearance="primary" disabled={pending} onClick={submit}>
          {pending ? 'Saving…' : last ? 'Save and finish' : 'Save and continue'}
        </Button>
        <ButtonLink href={testsHref} appearance="subtle">
          Finish later
        </ButtonLink>
      </div>
    </section>
  );
}

/** *Retake the interview*, after a dialog that says the old interview is kept; *Cancel* changes nothing. */
function RetakeInterview({ pending, onRetake }: { pending: boolean; onRetake: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(_, data) => setOpen(data.open)}>
      <DialogTrigger disableButtonEnhancement>
        <Button disabled={pending}>{pending ? 'Opening…' : 'Retake the interview'}</Button>
      </DialogTrigger>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Retake the interview?</DialogTitle>
          <DialogContent>{INTERVIEW_RETAKE_EXPLAINED}</DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button>Cancel</Button>
            </DialogTrigger>
            <Button
              appearance="primary"
              onClick={() => {
                setOpen(false);
                onRetake();
              }}
            >
              Retake the interview
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** A finished interview: when, its questions and answers, the way on to the analyses, and a retake when allowed. */
function Finished({
  interview,
  earlier,
  canRetake,
  pending,
  onRetake,
}: {
  interview: InterviewView;
  earlier: number;
  canRetake: boolean;
  pending: boolean;
  onRetake: () => void;
}) {
  const s = useBrandStyles();
  return (
    <>
      <MessageBar intent="success">
        <MessageBarBody>
          {INTERVIEW_DONE_TEXT}
          {interview.finishedAt ? ` Finished on ${formatDay(interview.finishedAt)}.` : ''}
        </MessageBarBody>
      </MessageBar>
      <div className={s.row}>
        <ButtonLink href={BRAND_ROUTES.analyses} appearance="primary">
          See your analyses
        </ButtonLink>
        {canRetake && <RetakeInterview pending={pending} onRetake={onRetake} />}
      </div>
      <section className={s.card} aria-labelledby="brand-interview-answers">
        <h2 id="brand-interview-answers" className={s.subtitle}>
          Your answers
        </h2>
        <ol className={s.list}>
          {interview.questions.map((question, index) => (
            <li key={index} className={s.stack}>
              <p className={s.text} dir="auto">
                <strong>{question}</strong>
              </p>
              <p className={s.text} dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {interview.answers[index] ?? 'Not answered.'}
              </p>
            </li>
          ))}
        </ol>
        {earlier > 0 && (
          <p className={s.muted}>
            {earlier === 1 ? 'Your earlier interview is kept.' : `Your ${String(earlier)} earlier interviews are kept.`}
          </p>
        )}
      </section>
    </>
  );
}

/**
 * The interview's page: preparing, a question at a time, finishing, or finished. *Finish later* leads to `testsHref`:
 * the five tests while they are on (#680), else, by default, the four first tests' page.
 */
export function InterviewFlow({
  interview: initial,
  earlier,
  canRetake: initialRetake,
  testsHref = BRAND_ROUTES.tests,
}: {
  interview: InterviewView | null;
  earlier: number;
  canRetake: boolean;
  testsHref?: string;
}) {
  const s = useBrandStyles();
  const [interview, setInterview] = useState(initial);
  const [canRetake, setCanRetake] = useState(initialRetake);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, startTransition] = useTransition();
  const [lastAnswer, setLastAnswer] = useState<string | null>(null);
  // Whether an answer was saved on this page, so the next question takes the focus (not the first one shown).
  const [answeredHere, setAnsweredHere] = useState(false);

  const start = useCallback(() => {
    setProblem(null);
    startTransition(async () => {
      const result: BrandActionState & { interview?: InterviewView } = await callAction(startInterview);
      if (result.interview) {
        setInterview(result.interview);
        setCanRetake(false);
      } else setProblem(problemOf(result));
    });
  }, []);

  // The first visit asks for the questions once; a reload finds them stored and asks for nothing.
  const asked = useRef(false);
  useEffect(() => {
    if (initial === null && !asked.current) {
      asked.current = true;
      start();
    }
  }, [initial, start]);

  const finish = (current: InterviewView) => {
    setProblem(null);
    startTransition(async () => {
      const result = await callAction(() => finishInterview(current.id));
      if (result.error) setProblem(problemOf(result));
    });
  };

  const answer = (text: string) => {
    if (!interview) return;
    const current = interview;
    setLastAnswer(text);
    setProblem(null);
    startTransition(async () => {
      const result = await callAction(() =>
        saveInterviewAnswer({ interview: current.id, question: current.answers.length, answer: text }),
      );
      if (result.error) {
        setProblem(problemOf(result));
        return;
      }
      setAnsweredHere(true);
      const answers = [...current.answers, text];
      const next: InterviewView = {
        ...current,
        answers,
        status: answers.length >= current.questions.length ? 'answered' : 'in_progress',
      };
      setInterview(next);
      if (next.status === 'answered') {
        const finished = await callAction(() => finishInterview(next.id));
        if (finished.error) setProblem(problemOf(finished));
      }
    });
  };

  return (
    <>
      <h1 className={s.title}>Your interview</h1>
      <p className={s.lead}>{INTERVIEW_LEAD}</p>
      <NonClinicalNote text={NOT_A_DIAGNOSIS} />
      {interview === null ? (
        <Preparing pending={pending} problem={problem} onRetry={start} />
      ) : interview.status === 'finished' ? (
        <>
          {problem && <ProblemBar problem={problem} onRetry={start} />}
          {pending && (
            <div role="status">
              <Spinner size="small" labelPosition="after" label={PREPARING_QUESTIONS} />
            </div>
          )}
          <Finished interview={interview} earlier={earlier} canRetake={canRetake} pending={pending} onRetake={start} />
        </>
      ) : interview.status === 'answered' ? (
        <>
          <MessageBar intent="success">
            <MessageBarBody>{ALL_ANSWERED}</MessageBarBody>
          </MessageBar>
          {problem && <ProblemBar problem={problem} onRetry={() => finish(interview)} />}
          <div className={s.row}>
            <Button appearance="primary" disabled={pending} onClick={() => finish(interview)}>
              {pending ? 'Finishing…' : 'Finish the interview'}
            </Button>
          </div>
        </>
      ) : (
        <>
          {problem && (
            <ProblemBar problem={problem} onRetry={lastAnswer === null ? undefined : () => answer(lastAnswer)} />
          )}
          <QuestionStep
            key={interview.answers.length}
            interview={interview}
            pending={pending}
            moved={answeredHere}
            testsHref={testsHref}
            onAnswer={answer}
          />
        </>
      )}
    </>
  );
}
