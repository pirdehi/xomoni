'use client';
// A results page of the five tests (#621): the report as `domain/report-v2.ts` builds it, section by section. Each
// sentence shows what it is based on; a scores block shows each score on its own scale, its place among the person's
// own scores and, on a test compared with a population, its percentile with the comparison phrased exactly
// (`populationPhrase`). Sections the person may prefer to open themselves (the shadow sides, in the grip, the unlived
// life) start closed, in a native disclosure that works with a keyboard and a screen reader and needs no script. The
// test's *Scientific and research sources* close the page, every link `rel="nofollow noopener noreferrer"` in a new
// tab. One column, so it reads at phone width.
//
// The brand AI's words (#636): kept ones that still fit come with the page; without them, the page asks for them once
// as it opens, and shows the report from the scores meanwhile and whenever the AI can't write them. The words go
// first: a summary of their own, then each section's sentences above the blocks they rest on, each with what it is
// based on, from the facts, never the AI's own say.
import { Button, Select, makeStyles, tokens } from '@fluentui/react-components';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { isAiProblem } from '../domain/problems';
import { type ReportNarrative, applyNarrative, reportFacts } from '../domain/report-narrative-v2';
import { type ReportBlock, type ReportSection, type ReportV2, type ScoreRow, ordinal } from '../domain/report-v2';
import type { NormUse, ResultSources } from '../domain/results-v2';
import { BRAND_ROUTES, testV2Path, testV2ResultsPath } from '../domain/routes';
import { writeReportNarrative } from '../server/actions';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { V2_WORDS } from './v2-content';
import { SourcesList } from './v2-sources';

const useStyles = makeStyles({
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  summary: { cursor: 'pointer', listStylePosition: 'outside' },
  inline: { display: 'inline' },
  based: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  rows: {
    listStyleType: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  rowHead: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: tokens.spacingHorizontalS },
  rowName: { fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground1 },
  track: {
    height: '8px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground5,
    overflow: 'hidden',
    marginTop: tokens.spacingVerticalXS,
  },
  fill: { height: '100%', backgroundColor: tokens.colorBrandBackground, borderRadius: tokens.borderRadiusCircular },
  items: {
    listStyleType: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  itemTitle: { margin: 0, fontSize: tokens.fontSizeBase300, color: tokens.colorNeutralForeground1 },
  quote: {
    margin: 0,
    paddingLeft: tokens.spacingHorizontalM,
    borderLeft: `${tokens.strokeWidthThick} solid ${tokens.colorBrandStroke1}`,
    color: tokens.colorNeutralForeground2,
  },
  form: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: tokens.spacingHorizontalS },
  switcher: {
    listStyleType: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
  },
});

/** "Based on: …", when a sentence names what it rests on. */
function BasedOn({ on }: { on: readonly string[] }) {
  const s = useStyles();
  if (on.length === 0) return null;
  return <p className={s.based}>Based on: {on.join('; ')}.</p>;
}

/** One score: its name, where it sits, its band, its percentile and its place among the person's own. */
function Row({ row }: { row: ScoreRow }) {
  const s = useStyles();
  const b = useBrandStyles();
  const said = row.band ? `${row.shown}, ${row.band}` : row.shown;
  return (
    <li>
      <div className={s.rowHead}>
        <span className={s.rowName}>{row.name}</span>
        <span className={b.text}>{said}</span>
      </div>
      <div className={s.track} aria-hidden>
        <div className={s.fill} style={{ width: `${String(Math.min(100, Math.max(2, row.position)))}%` }} />
      </div>
      {(row.percentile !== undefined || row.place !== undefined) && (
        <p className={s.based}>
          {row.percentile !== undefined && <>{ordinal(row.percentile)} percentile</>}
          {row.percentile !== undefined && row.place !== undefined && ' · '}
          {row.place !== undefined && <>Your own position: {row.place}</>}
        </p>
      )}
    </li>
  );
}

/** One block of a section. */
function Block({ block }: { block: ReportBlock }) {
  const s = useStyles();
  const b = useBrandStyles();
  switch (block.kind) {
    case 'text':
      return (
        <div>
          <p className={b.text}>{block.text}</p>
          <BasedOn on={block.basedOn} />
        </div>
      );
    case 'note':
      return <p className={b.muted}>{block.text}</p>;
    case 'narrative':
      return (
        <div data-narrative="">
          <p className={b.text}>{block.sentences.map((sentence) => sentence.text).join(' ')}</p>
          <BasedOn on={[...new Set(block.sentences.flatMap((sentence) => sentence.basedOn))]} />
        </div>
      );
    case 'scores':
      return (
        <div className={s.section}>
          <p className={b.muted}>
            {block.caption}
            {block.population && <> Percentiles: {block.population}.</>}
          </p>
          <ul className={s.rows}>
            {block.rows.map((row) => (
              <Row key={row.key} row={row} />
            ))}
          </ul>
        </div>
      );
    case 'items':
      return (
        <ul className={s.items}>
          {block.items.map((item) => (
            <li key={item.title}>
              <h3 className={s.itemTitle}>{item.title}</h3>
              <p className={b.text}>{item.text}</p>
              <BasedOn on={item.basedOn} />
            </li>
          ))}
        </ul>
      );
    case 'echoes':
      return (
        <div className={s.section}>
          <p className={b.text}>{block.lead}</p>
          <ul className={b.list}>
            {block.echoes.map((echo, i) => (
              <li key={`${String(i)}|${echo.name}`}>
                <strong>{echo.name}</strong>
                {echo.from ? ` (${echo.from})` : ''}: {echo.reason}
              </li>
            ))}
          </ul>
          <p className={b.muted}>{block.note}</p>
        </div>
      );
    case 'words':
      return (
        <div className={s.section}>
          {block.items.map((item) => (
            <figure key={item.prompt} className={s.quote}>
              <figcaption className={s.based}>{item.prompt}</figcaption>
              <blockquote className={s.quote}>{item.text}</blockquote>
            </figure>
          ))}
        </div>
      );
  }
}

/** One section: a card, or a disclosure that starts closed. */
function Section({ section }: { section: ReportSection }) {
  const s = useStyles();
  const b = useBrandStyles();
  const titleId = useId();
  const blocks = section.blocks.map((block, i) => <Block key={`${block.kind}-${String(i)}`} block={block} />);
  if (section.collapsed)
    return (
      <section className={b.card} aria-labelledby={titleId} id={`results-${section.key}`}>
        <details>
          <summary className={s.summary}>
            <h2 id={titleId} className={`${b.subtitle} ${s.inline}`}>
              {section.title}
            </h2>
          </summary>
          <div className={s.section}>{blocks}</div>
        </details>
      </section>
    );
  return (
    <section className={b.card} aria-labelledby={titleId} id={`results-${section.key}`}>
      <h2 id={titleId} className={b.subtitle}>
        {section.title}
      </h2>
      {blocks}
    </section>
  );
}

/** The comparison group to pick, as a form the address keeps (`?group=`): nothing is saved. */
function GroupPicker({ norms, action }: { norms: NormUse; action: string }) {
  const s = useStyles();
  const b = useBrandStyles();
  const id = useId();
  if (norms.groups.length === 0) return null;
  return (
    <form method="get" action={action} className={s.form}>
      <div>
        <label htmlFor={id} className={b.text}>
          Compare with
        </label>
        <Select id={id} name="group" defaultValue={norms.group?.key ?? ''}>
          <option value="">Everyone</option>
          {norms.groups.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
            </option>
          ))}
        </Select>
      </div>
      <Button type="submit">Compare</Button>
      <p className={b.muted}>Your choice stays in this page’s address only: it isn’t saved.</p>
    </form>
  );
}

/** Where the brand AI's words are: shown, being written, not written this time (with whether to offer a retry). */
type NarrativeState =
  | { readonly state: 'none' | 'writing' }
  | { readonly state: 'shown'; readonly narrative: ReportNarrative }
  | { readonly state: 'failed'; readonly retry: boolean };

/**
 * The brand AI's words for `report`: the kept ones, else, when `write`, asked for once as the page opens. A failure,
 * a crash or nothing to write leaves the report as it is.
 */
function useNarrative(report: ReportV2, kept: ReportNarrative | null, write: boolean) {
  const [words, setWords] = useState<NarrativeState>(
    kept ? { state: 'shown', narrative: kept } : { state: write ? 'writing' : 'none' },
  );
  const asked = useRef(false);
  const ask = useMemo(
    () => async () => {
      setWords({ state: 'writing' });
      try {
        const result = await writeReportNarrative(report.test);
        if (result.narrative) setWords({ state: 'shown', narrative: result.narrative });
        else if (result.narrative === null) setWords({ state: 'none' });
        else setWords({ state: 'failed', retry: result.problem !== undefined && isAiProblem(result.problem) });
      } catch {
        setWords({ state: 'failed', retry: true });
      }
    },
    [report.test],
  );
  useEffect(() => {
    if (kept || !write || asked.current) return;
    asked.current = true;
    void ask();
  }, [kept, write, ask]);
  return { words, ask };
}

/** A report's page: its title, what it is, the comparison group, its sections and its sources. */
export function ResultsV2View({
  report,
  sources,
  norms = null,
  action = testV2ResultsPath(report.test),
  backHref = testV2Path(report.test),
  narrative = null,
  writeNarrative = false,
}: {
  report: ReportV2;
  sources: ResultSources;
  norms?: NormUse | null;
  /** The results page's own address, for the group picker: the test's results page unless given (the sample's). */
  action?: string;
  /** Where *Back to the test* goes: the test's page unless given. */
  backHref?: string;
  /** The brand AI's kept words for this report, when they still fit it (#636). */
  narrative?: ReportNarrative | null;
  /** Whether to ask the brand AI for words as the page opens: none are kept that fit (#636). */
  writeNarrative?: boolean;
}) {
  const b = useBrandStyles();
  const { words, ask } = useNarrative(report, narrative, writeNarrative);
  const shown = useMemo(
    () => (words.state === 'shown' ? applyNarrative(report, reportFacts(report), words.narrative) : report),
    [report, words],
  );
  return (
    <>
      <h1 className={b.title}>{report.title}</h1>
      <p className={b.lead}>{report.lead}</p>
      <NonClinicalNote />
      <div role="status" aria-live="polite">
        {words.state === 'writing' && <p className={b.muted}>{V2_WORDS.narrativeWriting}</p>}
        {words.state === 'failed' && <p className={b.muted}>{V2_WORDS.narrativeFallback}</p>}
      </div>
      {words.state === 'failed' && words.retry && (
        <div>
          <Button onClick={() => void ask()}>{V2_WORDS.narrativeRetry}</Button>
        </div>
      )}
      {norms && <GroupPicker norms={norms} action={action} />}
      {shown.sections.map((section) => (
        <Section key={section.key} section={section} />
      ))}
      <TextLink href={backHref}>Back to the test</TextLink>
      <SourcesList test={sources} />
    </>
  );
}

/** A test with no finished level yet: where to finish it, and its sources. */
export function NoResultsYet({ title, testKey, sources }: { title: string; testKey: string; sources: ResultSources }) {
  const b = useBrandStyles();
  return (
    <>
      <h1 className={b.title}>{title}: your results</h1>
      <p className={b.lead}>Your results show here once you finish the basic level.</p>
      <div>
        <ButtonLink href={testV2Path(testKey)} appearance="primary">
          Go to the test
        </ButtonLink>
      </div>
      <SourcesList test={sources} />
    </>
  );
}

/** The sample's tests, by title, for its switcher. */
const SAMPLE_TITLES = {
  personality: 'Personality',
  'values-why': 'Values and why',
  'strengths-career': 'Strengths and careers',
  'archetype-shadow': 'Archetype and shadow',
  'brand-perception': 'Brand perception',
} as const;

/** The sample's results (#621): a switcher between its five tests and two levels, then the report. */
export function SampleResultsView({
  testKey,
  level,
  report,
  sources,
}: {
  testKey: keyof typeof SAMPLE_TITLES;
  level: 'basic' | 'advanced';
  report: ReportV2;
  sources: ResultSources;
}) {
  const base = BRAND_ROUTES.testsV2SampleResults;
  const b = useBrandStyles();
  const s = useStyles();
  const href = (test: string, at: string) => `${base}?test=${encodeURIComponent(test)}&level=${at}`;
  return (
    <>
      <p className={b.note}>Sample for review: made-up answers, norms, lines and echoes. Nothing here is saved.</p>
      <nav aria-label="Sample results" className={b.stack}>
        <ul className={s.switcher}>
          {(Object.keys(SAMPLE_TITLES) as (keyof typeof SAMPLE_TITLES)[]).map((key) => (
            <li key={key}>
              <ButtonLink href={href(key, level)} appearance={key === testKey ? 'primary' : 'secondary'}>
                {SAMPLE_TITLES[key]}
              </ButtonLink>
            </li>
          ))}
        </ul>
        <p className={b.text}>
          Level:{' '}
          {level === 'basic' ? (
            <TextLink href={href(testKey, 'advanced')}>see the advanced report</TextLink>
          ) : (
            <TextLink href={href(testKey, 'basic')}>see the basic report</TextLink>
          )}
        </p>
      </nav>
      <ResultsV2View report={report} sources={sources} action={base} backHref={BRAND_ROUTES.testsV2Sample} />
    </>
  );
}
