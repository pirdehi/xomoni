'use client';

import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Button,
  ProgressBar,
  makeStyles,
  mergeClasses,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import { useId, useState, type ReactNode } from 'react';
import { BrandBookView, BrandContentView, bookSectionTitle } from '@/modules/brand/ui/blocks';
import {
  LAST_STAGE,
  analysisName,
  bookSourceLabel,
  describeBrandEvent,
  humanize,
  jobStatusLabel,
  speakerLabel,
  stageLabel,
  stageNumber,
  testName,
  testStatusLabel,
  versionLabel,
} from '../domain/brand';
import {
  consentLabel,
  jobCounts,
  type BrandBook,
  type BrandJourney,
  type BrandMessage,
  type BrandTest,
  type CoachMessage,
} from '../domain/brand-journey';
import { formatNumber, formatWhen, plural } from '../domain/format';
import { LoadFailed } from './page-frame';
import { TestAnswersToggle } from './test-answers';

const useStyles = makeStyles({
  journey: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0 },
  title: { ...typographyStyles.title3, margin: 0, color: tokens.colorNeutralForeground1 },
  lead: { margin: 0, color: tokens.colorNeutralForeground2 },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadiusLarge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    minWidth: 0,
  },
  heading: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  subheading: { ...typographyStyles.body1Strong, margin: 0, color: tokens.colorNeutralForeground1 },
  stage: { ...typographyStyles.title3, margin: 0, color: tokens.colorNeutralForeground1 },
  facts: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, max-content) minmax(0, 1fr)',
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalS,
    margin: 0,
    '& dt': { color: tokens.colorNeutralForeground3 },
    '& dd': { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  },
  muted: { margin: 0, color: tokens.colorNeutralForeground3 },
  caption: { ...typographyStyles.caption1, margin: 0, color: tokens.colorNeutralForeground3 },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, margin: 0, padding: 0 },
  item: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    listStyleType: 'none',
    paddingBottom: tokens.spacingVerticalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    minWidth: 0,
  },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: tokens.spacingHorizontalS },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: tokens.colorNeutralForeground1 },
  when: { ...typographyStyles.caption1, color: tokens.colorNeutralForeground3, fontVariantNumeric: 'tabular-nums' },
  speaker: { ...typographyStyles.caption1Strong, color: tokens.colorNeutralForeground2 },
  tests: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  test: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalL,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    minWidth: 0,
  },
  scroller: {
    overflowX: 'auto',
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  tall: { maxHeight: '320px', overflowY: 'auto' },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    ...typographyStyles.body1,
    '& th, & td': {
      textAlign: 'start',
      padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
      whiteSpace: 'nowrap',
    },
    '& th': { color: tokens.colorNeutralForeground2, fontWeight: tokens.fontWeightSemibold },
  },
  number: { fontVariantNumeric: 'tabular-nums' },
  more: { alignSelf: 'flex-start' },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
  },
});

/** How many lines of the timeline, and of the coach's conversation, show before *Show all*. */
export const FIRST_LINES = 20;

/** A card of the brand section, with its heading. */
function Card({ title, children }: { title: string; children: ReactNode }) {
  const s = useStyles();
  return (
    <section className={s.card} aria-label={title}>
      <h3 className={s.heading}>{title}</h3>
      {children}
    </section>
  );
}

/** The first {@link FIRST_LINES} of a long list, and a button that shows all of it, or fewer again. */
function useFirstLines<T>(items: readonly T[]): { shown: readonly T[]; toggle: ReactNode } {
  const s = useStyles();
  const [all, setAll] = useState(false);
  if (items.length <= FIRST_LINES) return { shown: items, toggle: null };
  return {
    shown: all ? items : items.slice(0, FIRST_LINES),
    toggle: (
      <Button className={s.more} size="small" appearance="subtle" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? `Show the first ${FIRST_LINES}` : `Show all ${formatNumber(items.length)}`}
      </Button>
    ),
  };
}

/** Where the person is, what they said when they started, and their calls to the brand AI. */
function StageCard({ journey }: { journey: BrandJourney }) {
  const s = useStyles();
  const rank = stageNumber(journey.stage);
  const { profile, aiUsage } = journey;
  return (
    <Card title="Stage and profile">
      <p className={s.stage}>{stageLabel(journey.stage)}</p>
      {rank !== null && (
        <>
          <ProgressBar
            value={rank / LAST_STAGE}
            thickness="large"
            aria-label="Progress through the brand journey"
            aria-valuetext={`Stage ${rank} of ${LAST_STAGE}`}
          />
          <p className={s.caption}>{`Stage ${rank} of ${LAST_STAGE}`}</p>
        </>
      )}
      {profile ? (
        <dl className={s.facts}>
          <dt>Goal</dt>
          <dd dir="auto">{profile.goal ?? '—'}</dd>
          <dt>Role</dt>
          <dd dir="auto">{profile.role ?? '—'}</dd>
          <dt>Career stage</dt>
          <dd dir="auto">{profile.careerStage ?? '—'}</dd>
          <dt>Consent</dt>
          <dd>
            {profile.consentAt
              ? `${formatWhen(profile.consentAt)}${profile.consentVersion ? `, version ${profile.consentVersion}` : ''}`
              : 'Not given yet'}
          </dd>
          <dt>Profile changed</dt>
          <dd>{formatWhen(profile.updatedAt)}</dd>
        </dl>
      ) : (
        <p className={s.muted}>Hasn’t started the brand book yet: no goal, role or consent.</p>
      )}
      <dl className={s.facts}>
        <dt>Calls to the brand AI</dt>
        <dd>
          {aiUsage.calls === 0
            ? 'None'
            : `${formatNumber(aiUsage.calls)} in all, ${formatNumber(aiUsage.failed)} failed, ${formatNumber(aiUsage.today)} today`}
        </dd>
        {aiUsage.calls > 0 && (
          <>
            <dt>Tokens</dt>
            <dd>{`${formatNumber(aiUsage.tokensIn)} sent, ${formatNumber(aiUsage.tokensOut)} received`}</dd>
            <dt>Last call</dt>
            <dd>{formatWhen(aiUsage.lastAt)}</dd>
          </>
        )}
      </dl>
    </Card>
  );
}

/** Every consent to the five tests (#622), newest first: active or how it ended. */
function ConsentsCard({ journey }: { journey: BrandJourney }) {
  const s = useStyles();
  return (
    <Card title="Consents to the five tests">
      {journey.consents.length === 0 ? (
        <p className={s.muted}>No consent to the five tests.</p>
      ) : (
        <div className={s.scroller} role="region" aria-label="Consents, newest first" tabIndex={0}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Consent</th>
                <th scope="col">Version</th>
                <th scope="col">Given</th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {journey.consents.map((c) => (
                <tr key={`${c.scope}-${c.givenAt}`}>
                  <td>{consentLabel(c.scope)}</td>
                  <td>{c.version}</td>
                  <td>{`${formatWhen(c.givenAt)}${c.adult ? ', 18 or over' : ''}`}</td>
                  <td>{c.endedAt ? `${humanize(c.endReason ?? 'ended')} ${formatWhen(c.endedAt)}` : 'Active'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** The timeline in plain words, newest first. */
function TimelineCard({ journey }: { journey: BrandJourney }) {
  const s = useStyles();
  const { shown, toggle } = useFirstLines(journey.events);
  return (
    <Card title="Timeline">
      {journey.events.length === 0 ? (
        <p className={s.muted}>Nothing on the timeline yet.</p>
      ) : (
        <>
          <ol className={s.list} aria-label="Events, newest first">
            {shown.map((event) => (
              <li key={event.id} className={s.item}>
                <span className={s.when}>{formatWhen(event.createdAt)}</span>
                <span className={s.text}>{describeBrandEvent(event)}</span>
              </li>
            ))}
          </ol>
          {toggle}
        </>
      )}
    </Card>
  );
}

/** One test: what it is, its state and dates, its scores, and its answers on demand. */
function TestView({ test, userId }: { test: BrandTest; userId: string }) {
  const s = useStyles();
  const name = test.title ?? testName(test.instrumentKey);
  const version = versionLabel(test.instrumentVersion);
  const { scores } = test;
  return (
    <article className={s.test} aria-label={`${name}, started ${formatWhen(test.startedAt)}`}>
      <div className={s.line}>
        <h4 className={s.subheading} dir="auto">
          {name}
        </h4>
        {version && <span className={s.caption}>{version}</span>}
        <Badge appearance="tint" color={test.status === 'completed' ? 'success' : 'informative'}>
          {testStatusLabel(test.status)}
        </Badge>
        {test.level && (
          <Badge appearance="outline" color={test.level === 'advanced' ? 'brand' : 'informative'}>
            {test.level === 'advanced' ? 'Advanced level' : 'Basic level'}
          </Badge>
        )}
      </div>
      <dl className={s.facts}>
        <dt>Started</dt>
        <dd>{formatWhen(test.startedAt)}</dd>
        <dt>Finished</dt>
        <dd>{formatWhen(test.completedAt, 'Not yet')}</dd>
        <dt>Answers</dt>
        <dd>{formatNumber(test.answers)}</dd>
        {scores && (scores.primary || scores.secondary) && (
          <>
            <dt>Archetypes</dt>
            <dd>
              {[
                scores.primary && `primary ${humanize(scores.primary)}`,
                scores.secondary && `secondary ${humanize(scores.secondary)}`,
              ]
                .filter(Boolean)
                .join(', ')}
            </dd>
          </>
        )}
      </dl>
      {scores === null ? (
        <p className={s.caption}>No scores until the test is finished.</p>
      ) : scores.dimensions.length === 0 ? (
        <p className={s.caption}>This test has no scores: its answers are what it gives.</p>
      ) : (
        <div className={s.scroller} role="region" aria-label={`${name}: scores`} tabIndex={0}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Dimension</th>
                <th scope="col">Score (0–100)</th>
              </tr>
            </thead>
            <tbody>
              {scores.dimensions.map((d) => (
                <tr key={d.key}>
                  <td>{humanize(d.key)}</td>
                  <td className={s.number}>{d.score.toLocaleString('en-US', { maximumFractionDigits: 1 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <TestAnswersToggle userId={userId} sessionId={test.id} testName={name} answerCount={test.answers} />
    </article>
  );
}

/** Every test taken, newest first; a retake is a test of its own. */
function TestsCard({ journey }: { journey: BrandJourney }) {
  const s = useStyles();
  return (
    <Card title="Tests">
      {journey.tests.length === 0 ? (
        <p className={s.muted}>No test taken yet.</p>
      ) : (
        <div className={s.tests}>
          {journey.tests.map((test) => (
            <TestView key={test.id} test={test} userId={journey.id} />
          ))}
        </div>
      )}
    </Card>
  );
}

/** A conversation, in order: the interview or the coach's. */
function Messages({
  messages,
  label,
  badge,
}: {
  messages: readonly (BrandMessage | CoachMessage)[];
  label: string;
  badge?: (message: CoachMessage) => ReactNode;
}) {
  const s = useStyles();
  return (
    <ol className={s.list} aria-label={label}>
      {messages.map((message) => (
        <li key={message.id} className={s.item}>
          <span className={s.line}>
            <span className={s.speaker}>{speakerLabel(message.role)}</span>
            <span className={s.when}>{formatWhen(message.createdAt)}</span>
            {badge && 'inDomain' in message && badge(message)}
          </span>
          <p className={s.text} dir="auto">
            {message.content}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** The guardrail's answer about a coach message, in words (never colour alone). */
function DomainBadge({ message }: { message: CoachMessage }) {
  if (message.inDomain === null) return null;
  return message.inDomain ? (
    <Badge appearance="outline" color="informative">
      In the brand domain
    </Badge>
  ) : (
    <Badge appearance="tint" color="warning">
      Outside the brand domain
    </Badge>
  );
}

/** Every analysis, newest first, the newest open; each drawn from its blocks. */
function AnalysesCard({ journey }: { journey: BrandJourney }) {
  const s = useStyles();
  const first = journey.analyses[0];
  return (
    <Card title="Analyses">
      {!first ? (
        <p className={s.muted}>No analysis yet.</p>
      ) : (
        <Accordion multiple collapsible defaultOpenItems={[first.id]}>
          {journey.analyses.map((analysis) => (
            <AccordionItem key={analysis.id} value={analysis.id}>
              <AccordionHeader as="h4">{`${analysisName(analysis.kind)} · ${formatWhen(analysis.createdAt)}`}</AccordionHeader>
              <AccordionPanel>
                <div className={s.panel}>
                  <p className={s.caption}>
                    {[
                      analysis.model && `Model ${analysis.model}`,
                      analysis.promptVersion !== null && `prompt version ${analysis.promptVersion}`,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Model not recorded'}
                  </p>
                  <BrandContentView content={analysis.content} headingLevel={5} />
                </div>
              </AccordionPanel>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </Card>
  );
}

/** A book: its sections' generation, its versions, and the current version to read. */
function BookView({ book }: { book: BrandBook }) {
  const s = useStyles();
  const jobs = jobCounts(book.jobs);
  const failed = book.jobs.filter((job) => job.status === 'failed');
  return (
    <article className={s.test} aria-label={book.title}>
      <h4 className={s.subheading} dir="auto">
        {book.title}
      </h4>
      <dl className={s.facts}>
        <dt>Made</dt>
        <dd>{formatWhen(book.createdAt)}</dd>
        <dt>Last changed</dt>
        <dd>{formatWhen(book.updatedAt)}</dd>
        <dt>Sections written</dt>
        <dd>
          {jobs.total === 0
            ? 'None queued'
            : [
                `${formatNumber(jobs.done)} of ${formatNumber(jobs.total)} done`,
                jobs.failed > 0 && `${formatNumber(jobs.failed)} failed`,
                jobs.running > 0 && `${formatNumber(jobs.running)} being written`,
                jobs.queued > 0 && `${formatNumber(jobs.queued)} waiting`,
              ]
                .filter(Boolean)
                .join(', ')}
        </dd>
      </dl>
      {failed.length > 0 && (
        <ul className={s.list} aria-label="Sections that failed">
          {failed.map((job) => (
            <li key={job.sectionKey} className={s.item}>
              <span className={s.text}>
                {`${bookSectionTitle(job.sectionKey)}: ${jobStatusLabel(job.status)} after ${plural(job.attempts, 'try', 'tries')}`}
                {job.error ? ` (${job.error})` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      <h5 className={s.subheading}>{`Versions (${formatNumber(book.versions.length)})`}</h5>
      {book.versions.length === 0 ? (
        <p className={s.muted}>No version yet: the book is still being written.</p>
      ) : (
        <div
          className={mergeClasses(s.scroller, s.tall)}
          role="region"
          aria-label={`${book.title}: versions`}
          tabIndex={0}
        >
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">How</th>
                <th scope="col">Saved</th>
                <th scope="col">Shown</th>
              </tr>
            </thead>
            <tbody>
              {book.versions.map((version, i) => (
                <tr key={version.id}>
                  <td className={s.number}>{formatNumber(book.versions.length - i)}</td>
                  <td>{bookSourceLabel(version.source)}</td>
                  <td>{formatWhen(version.createdAt)}</td>
                  <td>{version.id === book.current?.id ? 'Current' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {book.current ? (
        <Accordion collapsible>
          <AccordionItem value="current">
            <AccordionHeader as="h5">
              {`Read the current version (${bookSourceLabel(book.current.source)}, ${formatWhen(book.current.createdAt)})`}
            </AccordionHeader>
            <AccordionPanel>
              <div className={s.panel}>
                <BrandBookView sections={book.current.sections} headingLevel={6} />
              </div>
            </AccordionPanel>
          </AccordionItem>
        </Accordion>
      ) : (
        <p className={s.muted}>No version is shown yet.</p>
      )}
    </article>
  );
}

/** The person's brand books, newest first, read-only. */
function BooksCard({ journey }: { journey: BrandJourney }) {
  const s = useStyles();
  return (
    <Card title="Brand book">
      {journey.books.length === 0 ? (
        <p className={s.muted}>No brand book yet.</p>
      ) : (
        <div className={s.tests}>
          {journey.books.map((book) => (
            <BookView key={book.id} book={book} />
          ))}
        </div>
      )}
    </Card>
  );
}

/** The coach's conversation, the newest first {@link FIRST_LINES} unless all are asked for. */
function CoachCard({ journey }: { journey: BrandJourney }) {
  const s = useStyles();
  const newestFirst = [...journey.coach].reverse();
  const { shown, toggle } = useFirstLines(newestFirst);
  const outside = journey.coach.filter((m) => m.inDomain === false).length;
  return (
    <Card title="Brand coach">
      {journey.coach.length === 0 ? (
        <p className={s.muted}>No message to the brand coach yet.</p>
      ) : (
        <>
          <p className={s.caption}>
            {`${plural(journey.coach.length, 'message')}, newest first; ${plural(outside, 'question')} outside the brand domain.`}
          </p>
          <Messages messages={shown} label="Coach messages, newest first" badge={(m) => <DomainBadge message={m} />} />
          {toggle}
        </>
      )}
    </Card>
  );
}

/**
 * One person's brand journey in the console (#545, ADR-0050): their stage and profile, the timeline in plain words,
 * each test with its scores and its answers on demand, the interview, the analyses drawn from their blocks, the coach's
 * messages with the guardrail's answer, and the brand book with its versions, all read-only. The database logged this
 * look when it gave the data. `brand` is null when the database found no brand data for the account, and `'failed'`
 * when it couldn't give it.
 */
export function BrandJourneySection({ brand }: { brand: BrandJourney | null | 'failed' }) {
  const s = useStyles();
  const headingId = useId();
  return (
    <section className={s.journey} aria-labelledby={headingId}>
      <h2 id={headingId} className={s.title}>
        Brand journey
      </h2>
      {brand === 'failed' ? (
        <LoadFailed what="the brand journey" />
      ) : brand === null ? (
        <p className={s.muted}>No brand data for this account.</p>
      ) : (
        <>
          <p className={s.lead}>
            Read-only. Opening this page is recorded in the audit log, and so is each test’s answers.
          </p>
          <StageCard journey={brand} />
          <TimelineCard journey={brand} />
          <TestsCard journey={brand} />
          <ConsentsCard journey={brand} />
          <Card title="Interview">
            {brand.interview.length === 0 ? (
              <p className={s.muted}>No interview yet.</p>
            ) : (
              <Messages messages={brand.interview} label="Interview, in order" />
            )}
          </Card>
          <AnalysesCard journey={brand} />
          <CoachCard journey={brand} />
          <BooksCard journey={brand} />
        </>
      )}
    </section>
  );
}
