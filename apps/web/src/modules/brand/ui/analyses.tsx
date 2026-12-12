'use client';
// /brand/analyses (#542): the three analyses, each with its date and every earlier one, which are kept. The ones the
// person doesn't have yet are made as the page opens, one after another, each its own request to the brand AI, with
// its progress shown; a failure in one leaves the others alone and offers *Try again* for that one. Closing the tab
// loses nothing: an analysis already made is kept, and the page makes the rest when it opens again. After a test or the
// interview is retaken, *Update my analyses* makes new ones, asking first; the old ones stay. While the five tests are
// on, it is My Analyses (#630, #635): every result too, each test's latest finished level with its report, and the
// four first tests' results the person had before the five.
import {
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Spinner,
  makeStyles,
} from '@fluentui/react-components';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import {
  ANALYSIS_ABOUT,
  ANALYSIS_KINDS,
  ANALYSIS_NAMES,
  type AnalysisCard,
  type AnalysisKind,
  type AnalysisSummary,
} from '../domain/analyses';
import { formatDay } from '../domain/history';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem } from '../domain/problems';
import type { TestResultLink } from '../domain/results-list';
import { BRAND_ROUTES, analysisPath } from '../domain/routes';
import { type BrandActionState, generateAnalysis, regenerateAnalysis } from '../server/actions';
import { callAction } from './action-call';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { GO_TO_BOOK } from './book-content';
import {
  ANALYSES_LEAD,
  ANALYSES_OUTDATED,
  EARLIER_RESULTS_NOTE,
  INTERVIEW_OUTDATED,
  NOT_A_DIAGNOSIS,
  RESULTS_LEAD,
} from './content';
import { ProblemBar } from './interview';

/** Whether an analysis is made for the first time, or updated after a retake. */
type Mode = 'first' | 'update';

/** Where one analysis is on this page: as loaded, waiting its turn, being made, made just now, or failed. */
type Progress =
  | { readonly state: 'idle' }
  | { readonly state: 'queued'; readonly mode: Mode }
  | { readonly state: 'making'; readonly mode: Mode }
  | { readonly state: 'made'; readonly analysis: AnalysisSummary }
  | { readonly state: 'failed'; readonly mode: Mode; readonly message: string; readonly problem?: BrandProblem };

const IDLE: Progress = { state: 'idle' };

/** The results' links grow to a 44 px touch target on a phone or a small tablet (#635). */
const useResultStyles = makeStyles({
  touch: { '@media (max-width: 1023.98px)': { minHeight: '44px' } },
});

/** The kinds to make as the page opens: those the person has none of yet. */
const missing = (cards: readonly AnalysisCard[]) =>
  cards.filter((card) => card.latest === null).map((card) => card.kind);

/** One analysis's card: its name, what it is about, where it is, the latest to read, and every earlier one. */
function AnalysisCardView({
  card,
  progress,
  onRetry,
}: {
  card: AnalysisCard;
  progress: Progress;
  onRetry: () => void;
}) {
  const s = useBrandStyles();
  const id = `brand-analysis-${card.kind}`;
  const latest = progress.state === 'made' ? progress.analysis : card.latest;
  const earlier = card.history.filter((analysis) => analysis.id !== latest?.id);
  const outdated = progress.state === 'made' ? false : card.outdated;
  const name = ANALYSIS_NAMES[card.kind];
  return (
    <section className={s.card} aria-labelledby={id}>
      <div className={s.row}>
        <h2 id={id} className={s.subtitle}>
          {name}
        </h2>
        {latest && !outdated && progress.state !== 'making' && (
          <Badge appearance="tint" color="success">
            Ready
          </Badge>
        )}
        {outdated && progress.state !== 'making' && (
          <Badge appearance="tint" color="warning">
            Out of date
          </Badge>
        )}
      </div>
      <p className={s.text}>{ANALYSIS_ABOUT[card.kind]}</p>
      <div aria-live="polite">
        {progress.state === 'making' ? (
          <Spinner size="tiny" labelPosition="after" label={`Making your ${name.toLowerCase()}…`} />
        ) : progress.state === 'queued' ? (
          <p className={s.muted}>Waiting its turn…</p>
        ) : latest ? (
          <p className={s.muted}>Made on {formatDay(latest.createdAt)}.</p>
        ) : progress.state === 'idle' ? (
          <p className={s.muted}>Not made yet.</p>
        ) : null}
      </div>
      {progress.state === 'failed' && (
        <ProblemBar problem={{ message: progress.message, problem: progress.problem }} onRetry={onRetry} />
      )}
      {latest && (
        <div className={s.row}>
          <ButtonLink href={analysisPath(latest.id)} appearance="primary">
            Read your {name.toLowerCase()}
          </ButtonLink>
        </div>
      )}
      {earlier.length > 0 && (
        <div className={s.stack}>
          <h3 className={s.text}>Earlier versions, kept</h3>
          <ul className={s.list}>
            {earlier.map((analysis) => (
              <li key={analysis.id}>
                <TextLink href={analysisPath(analysis.id)}>
                  {formatDay(analysis.createdAt)}
                  <span className={s.visuallyHidden}> {name.toLowerCase()}</span>
                </TextLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** *Update my analyses*, after a dialog that says the current ones are kept; *Cancel* changes nothing. */
function UpdateAnalyses({ disabled, onUpdate }: { disabled: boolean; onUpdate: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(_, data) => setOpen(data.open)}>
      <DialogTrigger disableButtonEnhancement>
        <Button appearance="primary" disabled={disabled}>
          Update my analyses
        </Button>
      </DialogTrigger>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Update your analyses?</DialogTitle>
          <DialogContent>
            Xomoni’s brand AI will write each out-of-date analysis again from your latest tests and interview, one after
            another. Your current analyses are kept, with their dates.
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button>Cancel</Button>
            </DialogTrigger>
            <Button
              appearance="primary"
              onClick={() => {
                setOpen(false);
                onUpdate();
              }}
            >
              Update my analyses
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** What one result says under its test's name: its level for one of the five, and when it was finished. */
export function resultLine(result: TestResultLink): string {
  const level = result.levelName ? `${result.levelName} level` : null;
  const when = result.finishedAt ? `finished on ${formatDay(result.finishedAt)}` : null;
  if (level && when) return `${level}, ${when}`;
  if (level) return level;
  return when ? `Finished on ${formatDay(result.finishedAt ?? '')}` : 'Finished';
}

/** A list of results, each with its line and its report's link. */
function ResultList({ results, label }: { results: readonly TestResultLink[]; label: string }) {
  const s = useBrandStyles();
  const r = useResultStyles();
  return (
    <ul className={s.list} aria-label={label}>
      {results.map((result) => (
        <li key={`${result.set}-${result.key}`} className={s.row}>
          <span className={s.text}>
            <strong>{result.name}</strong>: {resultLine(result)}
          </span>
          <ButtonLink href={result.href} appearance="subtle" className={r.touch}>
            See results<span className={s.visuallyHidden}> of {result.name}</span>
          </ButtonLink>
        </li>
      ))}
    </ul>
  );
}

/**
 * Every test result (#635): the five tests' finished levels, then the four first tests' results from before the five,
 * and the way to every test.
 */
export function TestResults({ results }: { results: readonly TestResultLink[] }) {
  const s = useBrandStyles();
  const five = results.filter((result) => result.set === 'five');
  const four = results.filter((result) => result.set === 'four');
  return (
    <section className={s.card} aria-labelledby="test-results-title">
      <h2 id="test-results-title" className={s.subtitle}>
        Your test results
      </h2>
      <p className={s.text}>{RESULTS_LEAD}</p>
      {five.length > 0 && <ResultList results={five} label="Your five tests’ results" />}
      {four.length > 0 && (
        <>
          <p className={s.muted}>{EARLIER_RESULTS_NOTE}</p>
          <ResultList results={four} label="Your earlier tests’ results" />
        </>
      )}
      <div className={s.row}>
        <TextLink href={BRAND_ROUTES.testsV2}>See all your tests</TextLink>
      </div>
    </section>
  );
}

/**
 * The analyses' page; with `results` (while the five tests are on, #635), every test result after the analyses, as My
 * Analyses holds them.
 */
export function AnalysesOverview({
  cards,
  interviewOutdated,
  results = null,
}: {
  cards: readonly AnalysisCard[];
  interviewOutdated: boolean;
  results?: readonly TestResultLink[] | null;
}) {
  const s = useBrandStyles();
  const router = useRouter();
  const [progress, setProgress] = useState<Readonly<Record<AnalysisKind, Progress>>>({
    archetype: IDLE,
    personality: IDLE,
    professional: IDLE,
  });
  const queue = useRef<{ kind: AnalysisKind; mode: Mode }[]>([]);
  const running = useRef(false);
  // Thrown while rendering, so it reaches Next.js's boundary as an error thrown by the page would.
  const [, setCrash] = useState<null>(null);
  const crash = useCallback((error: unknown) => {
    setCrash(() => {
      throw error;
    });
  }, []);

  const set = (kind: AnalysisKind, next: Progress) => setProgress((current) => ({ ...current, [kind]: next }));

  // One request at a time: the brand AI answers one at a time anyway, and each analysis shows its own progress.
  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    let made = false;
    for (let job = queue.current.shift(); job; job = queue.current.shift()) {
      const { kind, mode } = job;
      set(kind, { state: 'making', mode });
      let result: BrandActionState & { analysis?: AnalysisSummary };
      try {
        result = await callAction(() => (mode === 'first' ? generateAnalysis(kind) : regenerateAnalysis(kind)));
      } catch (error) {
        // A redirect or the not-found page, which the action asked for: Next.js's boundary follows it.
        queue.current = [];
        running.current = false;
        crash(error);
        return;
      }
      if (result.analysis) {
        made = true;
        set(kind, { state: 'made', analysis: result.analysis });
      } else
        set(kind, {
          state: 'failed',
          mode,
          message: result.error ?? BRAND_PROBLEM_MESSAGES.failed,
          problem: result.problem,
        });
    }
    running.current = false;
    // The list of every analysis, with the new ones, from the server.
    if (made) router.refresh();
  }, [router, crash]);

  const enqueue = useCallback(
    (kinds: readonly AnalysisKind[], mode: Mode) => {
      for (const kind of kinds) {
        if (queue.current.some((job) => job.kind === kind)) continue;
        queue.current.push({ kind, mode });
        set(kind, { state: 'queued', mode });
      }
      void run();
    },
    [run],
  );

  // The ones the person has none of are made as the page opens, and again if the tab closed before they were.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const kinds = missing(cards);
    if (kinds.length > 0) enqueue(kinds, 'first');
  }, [cards, enqueue]);

  const busy = ANALYSIS_KINDS.some((kind) => ['queued', 'making'].includes(progress[kind].state));
  const outdated = cards
    .filter((card) => card.outdated && progress[card.kind].state !== 'made')
    .map((card) => card.kind);
  const ready = cards.filter((card) => progress[card.kind].state === 'made' || card.latest !== null).length;

  return (
    <>
      <h1 className={s.title}>Your analyses</h1>
      <p className={s.lead}>{ANALYSES_LEAD}</p>
      <NonClinicalNote text={NOT_A_DIAGNOSIS} />
      <p className={s.muted} role="status">
        {busy ? `Making your analyses: ${String(ready)} of 3 ready.` : `${String(ready)} of 3 ready.`}
      </p>
      {/* The journey's next step once all three are ready: the brand book (#543). */}
      {!busy && ready === 3 && (
        <div className={s.row}>
          <ButtonLink href={BRAND_ROUTES.book} appearance="primary">
            {GO_TO_BOOK}
          </ButtonLink>
        </div>
      )}
      {outdated.length > 0 && (
        <MessageBar intent="info">
          <MessageBarBody>
            {ANALYSES_OUTDATED}
            {interviewOutdated ? ` ${INTERVIEW_OUTDATED}` : ''}
          </MessageBarBody>
          <MessageBarActions>
            <UpdateAnalyses disabled={busy} onUpdate={() => enqueue(outdated, 'update')} />
            {interviewOutdated && (
              <ButtonLink href={BRAND_ROUTES.interview} appearance="secondary">
                Retake the interview
              </ButtonLink>
            )}
          </MessageBarActions>
        </MessageBar>
      )}
      {cards.map((card) => {
        const current = progress[card.kind];
        return (
          <AnalysisCardView
            key={card.kind}
            card={card}
            progress={current}
            onRetry={() => enqueue([card.kind], current.state === 'failed' ? current.mode : 'first')}
          />
        );
      })}
      {results && <TestResults results={results} />}
    </>
  );
}
