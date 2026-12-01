'use client';
// A test's result (#541): each dimension's score as a whole number out of 100, highest first, with its name, what it
// means and a plain band, the change since the take before, and for the archetypes the primary and the secondary. A
// questionnaire's result is the person's own answers. Brand insight, never a diagnosis (ADR-0052).
import { makeStyles, tokens } from '@fluentui/react-components';
import { ButtonLink } from '@/shared/ui/links';
import type { AnswerValue } from '../domain/answers';
import {
  type DimensionResult,
  type TestRecord,
  SCORE_BAND_LABELS,
  changeLabel,
  dimensionResults,
  formatDay,
} from '../domain/history';
import { BRAND_ROUTES } from '../domain/routes';
import { type TestSession, isLikertScores } from '../domain/session';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { RetakeTestButton } from './test-actions';

const useStyles = makeStyles({
  dimensions: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '20px' },
  dimension: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  head: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: tokens.spacingHorizontalS },
  name: { margin: 0, fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground1 },
  score: { margin: 0, color: tokens.colorNeutralForeground1 },
  track: {
    height: '8px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground5,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: tokens.colorBrandBackground },
  highlight: {
    display: 'grid',
    gap: tokens.spacingHorizontalL,
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  },
  answers: { margin: 0, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  question: { margin: 0, fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground1 },
  answer: { margin: 0, color: tokens.colorNeutralForeground2, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

/** One dimension: its name and score, a bar, what it means, its band and its change. */
function DimensionRow({ row }: { row: DimensionResult }) {
  const s = useStyles();
  const b = useBrandStyles();
  return (
    <li className={s.dimension}>
      <div className={s.head}>
        <p className={s.name}>{row.name}</p>
        <p className={s.score}>
          {row.score} out of 100 · {SCORE_BAND_LABELS[row.band]}
          {row.change !== null && ` · ${changeLabel(row.change)} since last time`}
        </p>
      </div>
      <div className={s.track} aria-hidden>
        <div className={s.fill} style={{ width: `${String(row.score)}%` }} />
      </div>
      <p className={b.muted}>{row.description}</p>
    </li>
  );
}

/** The archetypes' primary and secondary, each with what it means. */
function Archetypes({ rows }: { rows: readonly DimensionResult[] }) {
  const s = useStyles();
  const b = useBrandStyles();
  const primary = rows.find((row) => row.rank === 'primary');
  const secondary = rows.find((row) => row.rank === 'secondary');
  if (!primary) return null;
  return (
    <div className={s.highlight}>
      {[
        { label: 'Your primary archetype', row: primary },
        ...(secondary ? [{ label: 'Your secondary archetype', row: secondary }] : []),
      ].map(({ label, row }) => (
        <section key={label} className={b.card} aria-label={label}>
          <p className={b.muted}>{label}</p>
          <p className={b.subtitle}>{row.name}</p>
          <p className={b.text}>{row.description}</p>
        </section>
      ))}
    </div>
  );
}

/** An answer as the person gave it. */
const answerText = (value: AnswerValue | undefined) =>
  value === undefined ? 'Not answered' : Array.isArray(value) ? value.join(', ') : String(value);

/** The result of one finished take, compared with `previous`, the take before it, if any. */
export function TestResults({ session, previous }: { session: TestSession; previous: TestRecord | null }) {
  const s = useStyles();
  const b = useBrandStyles();
  const { instrument } = session;
  const rows =
    instrument.kind === 'likert' && isLikertScores(session.scores)
      ? dimensionResults(instrument, session.scores, previous?.scores ?? null)
      : [];

  return (
    <>
      <h1 className={b.title}>{instrument.title}: your results</h1>
      <p className={b.lead}>
        {session.completedAt ? `Taken on ${formatDay(session.completedAt)}.` : ''}
        {previous?.completedAt ? ` Compared with your take on ${formatDay(previous.completedAt)}.` : ''}
      </p>
      <NonClinicalNote />
      {instrument.kind === 'likert' ? (
        <>
          {instrument.key === 'archetypes' && <Archetypes rows={rows} />}
          <section className={b.stack} aria-labelledby="brand-scores">
            <h2 id="brand-scores" className={b.subtitle}>
              Your scores
            </h2>
            <p className={b.text}>Each score is out of 100, from your own answers, highest first.</p>
            <ul className={s.dimensions}>
              {rows.map((row) => (
                <DimensionRow key={row.key} row={row} />
              ))}
            </ul>
          </section>
        </>
      ) : (
        <section className={b.stack} aria-labelledby="brand-answers">
          <h2 id="brand-answers" className={b.subtitle}>
            Your answers
          </h2>
          <p className={b.text}>This questionnaire has no scores: your answers are what your brand book builds on.</p>
          <div className={s.answers}>
            {instrument.items.map((item) => (
              <div key={item.key}>
                <p className={s.question}>{item.text}</p>
                <p className={s.answer}>{answerText(session.answers[item.key])}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      <div className={b.row}>
        <ButtonLink href={BRAND_ROUTES.tests}>Back to your tests</ButtonLink>
        <RetakeTestButton testKey={instrument.key} title={instrument.title} />
      </div>
    </>
  );
}
