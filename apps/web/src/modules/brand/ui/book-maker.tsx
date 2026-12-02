'use client';
// /brand/book before the book is made (#543): *Create my brand book*, then its twenty sections made one after another,
// each its own request to the brand AI, with each section's state and the book's progress shown. The page drives
// them: it asks for the first section not made yet, then the next, and puts the book together once all twenty are
// made. Closing the tab loses nothing: each section is kept as it is made, and the page goes on from the sections'
// jobs when it opens again. A section being made in another tab is waited for, never made twice. A failure stops the
// making with a calm message and *Try again* for that section; the sections already made are kept. When the day's
// brand AI requests are used up, the page says to come back tomorrow.
import {
  Badge,
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  ProgressBar,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BOOK_SECTIONS, BOOK_SECTION_KEYS, type BookSectionKey } from '../domain/book';
import { type SectionJob, callsNeeded } from '../domain/book-generation';
import type { BookRecord } from '../domain/book-versions';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem, isAiProblem } from '../domain/problems';
import { createBrandBook, finishBrandBook, generateBookSection } from '../server/actions';
import { callAction } from './action-call';
import {
  BOOK_HOW,
  BOOK_INTRO,
  BOOK_MAKING_LEAD,
  BOOK_NOT_A_DIAGNOSIS,
  PUTTING_TOGETHER,
  WAITING_FOR_OTHER_TAB,
  callsLeftText,
} from './book-content';
import { NonClinicalNote, useBrandStyles } from './brand-page';

/** How long the page waits before asking again for a section being made in another tab. */
export const BUSY_WAIT_MS = 3_000;

/** How many times the page waits for a section being made elsewhere before it stops: about four minutes. */
export const MAX_BUSY_WAITS = 80;

const useStyles = makeStyles({
  sections: { margin: 0, padding: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column' },
  section: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    minWidth: 0,
  },
  name: { margin: 0, color: tokens.colorNeutralForeground1, overflowWrap: 'anywhere' },
  number: { color: tokens.colorNeutralForeground3, fontVariantNumeric: 'tabular-nums' },
});

/** A refusal the page shows, with the section it stopped at. */
interface Problem {
  readonly message: string;
  readonly problem?: BrandProblem;
  readonly key?: BookSectionKey;
}

/** Whether asking again may work: the brand AI's failures, a busy moment, a limit, or anything unexpected. */
const retryable = (problem: BrandProblem | undefined) =>
  problem === undefined ||
  isAiProblem(problem) ||
  problem === 'failed' ||
  problem === 'busy' ||
  problem === 'rate_limited' ||
  problem === 'sections_pending';

/** What went wrong, with *Try again* when it may work, or *Reload* when the page is behind another tab. */
export function BookProblemBar({ problem, onRetry }: { problem: Problem; onRetry?: () => void }) {
  return (
    <MessageBar intent={problem.problem === 'ai_tomorrow' ? 'warning' : 'error'} role="alert">
      <MessageBarBody>{problem.message}</MessageBarBody>
      <MessageBarActions>
        {problem.problem === 'book_stale' || problem.problem === 'no_book' ? (
          <Button onClick={() => window.location.reload()}>Reload</Button>
        ) : onRetry && retryable(problem.problem) ? (
          <Button onClick={onRetry}>Try again</Button>
        ) : null}
      </MessageBarActions>
    </MessageBar>
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Each section's job by key, from the jobs the server read. */
const jobsByKey = (jobs: readonly SectionJob[]): Partial<Record<BookSectionKey, SectionJob>> =>
  Object.fromEntries(jobs.map((job) => [job.key, job]));

/** What one section's line says it is: made, being made, waiting, or didn't come out. */
function SectionState({ job, making }: { job: SectionJob | undefined; making: boolean }) {
  if (making) return <Spinner size="extra-tiny" labelPosition="after" label="Making…" />;
  if (job?.status === 'done')
    return (
      <Badge appearance="tint" color="success">
        Made
      </Badge>
    );
  if (job?.status === 'failed')
    return (
      <Badge appearance="tint" color="danger">
        Didn’t come out
      </Badge>
    );
  return (
    <Badge appearance="tint" color="informative">
      Waiting
    </Badge>
  );
}

/** The brand book's page while it isn't made: the way to create it, then its sections being made. */
export function BookMaker({
  book,
  jobs,
  callsLeft,
}: {
  book: BookRecord | null;
  jobs: readonly SectionJob[];
  callsLeft: number | null;
}) {
  const s = useBrandStyles();
  const own = useStyles();
  const router = useRouter();
  const [bookId, setBookId] = useState<string | null>(book && jobs.length > 0 ? book.id : null);
  const [states, setStates] = useState(() => jobsByKey(jobs));
  const current = useRef(states);
  const [making, setMaking] = useState<BookSectionKey | null>(null);
  const [phase, setPhase] = useState<'idle' | 'creating' | 'making' | 'waiting' | 'finishing' | 'stopped'>('idle');
  // A book being made when the day's requests are known to be used up: say so, rather than ask.
  const [problem, setProblem] = useState<Problem | null>(() =>
    book && jobs.length > 0 && callsLeft === 0 && callsNeeded(jobs) > 0
      ? { message: BRAND_PROBLEM_MESSAGES.ai_tomorrow, problem: 'ai_tomorrow' }
      : null,
  );
  const running = useRef(false);
  const opened = useRef(false);
  // Thrown while rendering, so it reaches Next.js's boundary as an error thrown by the page would.
  const [, setCrash] = useState<null>(null);
  const crash = useCallback((error: unknown) => {
    setCrash(() => {
      throw error;
    });
  }, []);

  const keep = useCallback((key: BookSectionKey, job: SectionJob) => {
    current.current = { ...current.current, [key]: job };
    setStates(current.current);
  }, []);

  /** Makes the sections not made yet, in order (`first` first), then puts the book together. */
  const run = useCallback(
    async (id: string, first?: BookSectionKey) => {
      if (running.current) return;
      running.current = true;
      setProblem(null);
      setPhase('making');
      let waits = 0;
      let next: BookSectionKey | undefined = first;
      try {
        for (;;) {
          next ??= BOOK_SECTION_KEYS.find((key) => current.current[key]?.status !== 'done');
          if (!next) break;
          const key: BookSectionKey = next;
          setMaking(key);
          const result = await callAction(() => generateBookSection({ book: id, section: key }));
          if ('job' in result && result.job) {
            keep(key, result.job);
            waits = 0;
            next = undefined;
            continue;
          }
          if (result.problem === 'busy' && waits < MAX_BUSY_WAITS) {
            waits += 1;
            setPhase('waiting');
            await sleep(BUSY_WAIT_MS);
            setPhase('making');
            continue;
          }
          const was = current.current[key];
          if (was) keep(key, { ...was, status: 'failed', updatedAt: new Date().toISOString() });
          setMaking(null);
          setProblem({ message: result.error ?? BRAND_PROBLEM_MESSAGES.failed, problem: result.problem, key });
          setPhase('stopped');
          return;
        }
        setMaking(null);
        setPhase('finishing');
        const finished = await callAction(() => finishBrandBook(id));
        if ('versionId' in finished && finished.versionId) {
          // The book to read, from the server.
          router.refresh();
          return;
        }
        setProblem({ message: finished.error ?? BRAND_PROBLEM_MESSAGES.failed, problem: finished.problem });
        setPhase('stopped');
      } catch (error) {
        // A redirect or the not-found page, which the action asked for: Next.js's boundary follows it.
        crash(error);
      } finally {
        running.current = false;
      }
    },
    [crash, keep, router],
  );

  const create = useCallback(async () => {
    setProblem(null);
    setPhase('creating');
    try {
      const result = await callAction(() => createBrandBook());
      if ('status' in result && result.status) {
        const { book: made, jobs: queued } = result.status;
        if (made.currentVersionId) {
          router.refresh();
          return;
        }
        current.current = jobsByKey(queued);
        setStates(current.current);
        // Made here, so the page's own start as it opens doesn't make it again.
        opened.current = true;
        setBookId(made.id);
        void run(made.id);
        return;
      }
      setProblem({ message: result.error ?? BRAND_PROBLEM_MESSAGES.failed, problem: result.problem });
      setPhase('idle');
    } catch (error) {
      crash(error);
    }
  }, [crash, run, router]);

  // A book being made goes on as the page opens, unless the day's requests are known to be used up.
  const spent = callsLeft === 0 && callsNeeded(jobs) > 0;
  // Started on the next turn, so the first render shows the book as it is; unmounted first, it never starts.
  useEffect(() => {
    if (opened.current || bookId === null || spent) return;
    opened.current = true;
    const start = setTimeout(() => void run(bookId), 0);
    return () => {
      clearTimeout(start);
      opened.current = false;
    };
  }, [bookId, spent, run]);

  const done = BOOK_SECTION_KEYS.filter((key) => states[key]?.status === 'done').length;
  const busy = phase === 'making' || phase === 'waiting' || phase === 'finishing' || phase === 'creating';
  const needed = BOOK_SECTION_KEYS.length - done;

  if (bookId === null)
    return (
      <>
        <h1 className={s.title}>Your brand book</h1>
        <p className={s.lead}>{BOOK_INTRO}</p>
        <p className={s.text}>{BOOK_HOW}</p>
        {callsLeft !== null && <p className={s.muted}>{callsLeftText(callsLeft, needed)}</p>}
        <NonClinicalNote text={BOOK_NOT_A_DIAGNOSIS} />
        {problem && <BookProblemBar problem={problem} onRetry={() => void create()} />}
        <div className={s.row}>
          <Button appearance="primary" disabled={busy || callsLeft === 0} onClick={() => void create()}>
            Create my brand book
          </Button>
          {phase === 'creating' && <Spinner size="tiny" labelPosition="after" label="Starting your book…" />}
        </div>
      </>
    );

  return (
    <>
      <h1 className={s.title}>Your brand book</h1>
      <p className={s.lead}>{BOOK_MAKING_LEAD}</p>
      <NonClinicalNote text={BOOK_NOT_A_DIAGNOSIS} />
      <p className={s.text} role="status">
        {phase === 'finishing'
          ? PUTTING_TOGETHER
          : `${String(done)} of ${String(BOOK_SECTION_KEYS.length)} sections made.`}
      </p>
      <ProgressBar value={done / BOOK_SECTION_KEYS.length} aria-label="Sections made" thickness="large" />
      {phase === 'waiting' && <p className={s.muted}>{WAITING_FOR_OTHER_TAB}</p>}
      {callsLeft !== null && needed > 0 && phase !== 'finishing' && (
        <p className={s.muted}>{callsLeftText(callsLeft, needed)}</p>
      )}
      {problem && <BookProblemBar problem={problem} onRetry={() => void run(bookId, problem.key)} />}
      <section className={s.card} aria-label="Sections">
        <ol className={own.sections}>
          {BOOK_SECTIONS.map((section, i) => {
            const job = states[section.key];
            return (
              <li key={section.key} className={own.section}>
                <p className={own.name}>
                  <span className={own.number}>{`${String(i + 1)}. `}</span>
                  {section.title}
                </p>
                <div className={s.row}>
                  <SectionState job={job} making={making === section.key} />
                  {job?.status === 'failed' && !busy && (
                    <Button size="small" onClick={() => void run(bookId, section.key)}>
                      Try again<span className={s.visuallyHidden}>{` ${section.title}`}</span>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
