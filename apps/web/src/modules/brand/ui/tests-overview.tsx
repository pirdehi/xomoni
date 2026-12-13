'use client';
// /brand/tests (#541): the four tests in the order they are taken, each with its state and date, *Start*, *Continue*
// where it stopped, its results, *Retake*, and every earlier result, which a retake keeps. Once all four are done, the
// way on to the interview (#542). Then the way to other people's view of the person (#619). In Sky material (#690):
// each card carries its painted picture, the sun marks the next test, and only that test's action is primary.
import { Badge, MessageBar, ProgressBar } from '@fluentui/react-components';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { NoteBody } from '@/shared/ui/note-body';
import { type TestCard, anyTestBegun, formatDay } from '../domain/history';
import { type NextMark, nextCard } from '../domain/test-art';
import { BRAND_ROUTES, resultsPath, testPath } from '../domain/routes';
import { useBrandStyles } from './brand-page';
import { ALL_DONE, GO_TO_INTERVIEW, NEXT_MARKS, NO_TESTS, NO_TEST_BEGUN, TESTS_LEAD } from './content';
import { RATERS_ENTRY } from './raters-content';
import { RetakeTestButton, StartTestButton } from './test-actions';
import { TestArt, WonderingTraveller } from './test-art';
import styles from './test-card.module.css';

/** The badge of a test's state. */
function StateBadge({ card }: { card: TestCard }) {
  if (card.state === 'in_progress')
    return (
      <Badge appearance="tint" color="warning">
        In progress
      </Badge>
    );
  if (card.state === 'completed')
    return (
      <Badge appearance="tint" color="success">
        Done
      </Badge>
    );
  return (
    <Badge appearance="tint" color="informative">
      Not started
    </Badge>
  );
}

/**
 * The sun beside the next test's title: *Start here* before any test is begun, *Your next test* after. The five tests'
 * overview uses it too (#712).
 */
export function NextMarker({ mark }: { mark: NextMark }) {
  return (
    <span className={styles.marker} data-next-test={mark}>
      <span className={styles.sun} aria-hidden="true" />
      {NEXT_MARKS[mark]}
    </span>
  );
}

/**
 * One test: what it is, where the person is with it, and what they can do next, beside its picture. `next` marks the
 * next test to take, whose *Start* or *Continue* is the page's primary action; every other card's are secondary.
 */
function TestCardView({ card, next }: { card: TestCard; next: NextMark | null }) {
  const s = useBrandStyles();
  const { instrument, open, latest, history } = card;
  const id = `brand-test-${instrument.key}`;
  const earlier = history.slice(1);
  const main = next ? 'primary' : 'secondary';
  return (
    <section className={`${s.card} ${styles.card}`} aria-labelledby={id} data-test-card={instrument.key}>
      <div className={styles.layout}>
        <div className={styles.body}>
          <div className={s.row}>
            <h2 id={id} className={s.subtitle}>
              {instrument.title}
            </h2>
            <StateBadge card={card} />
            {next && <NextMarker mark={next} />}
          </div>
          <p className={s.text}>{instrument.intro}</p>
          <p className={s.muted}>
            {instrument.kind === 'likert'
              ? `${String(instrument.items)} statements`
              : `${String(instrument.items)} questions`}
            {latest?.completedAt ? ` · Last done on ${formatDay(latest.completedAt)}` : ''}
          </p>
          {open?.progress && (
            <div className={s.stack}>
              <p className={s.text}>
                {open.progress.answered} of {open.progress.total} answered
                {latest ? ' (a retake)' : ''}, started on {formatDay(open.startedAt)}.
              </p>
              <ProgressBar
                value={open.progress.total === 0 ? 1 : open.progress.answered / open.progress.total}
                aria-label={`${instrument.title}: ${String(open.progress.completeness)}% answered`}
              />
            </div>
          )}
          <div className={s.row}>
            {open ? (
              <ButtonLink href={testPath(open.id)} appearance={main}>
                Continue<span className={s.visuallyHidden}> {instrument.title}</span>
              </ButtonLink>
            ) : latest ? null : (
              <StartTestButton testKey={instrument.key} title={instrument.title} appearance={main} />
            )}
            {latest && (
              <ButtonLink href={resultsPath(latest.id)} appearance="secondary">
                See results<span className={s.visuallyHidden}> of {instrument.title}</span>
              </ButtonLink>
            )}
            {latest && !open && <RetakeTestButton testKey={instrument.key} title={instrument.title} />}
          </div>
          {earlier.length > 0 && (
            <div className={s.stack}>
              <h3 className={s.text}>Earlier results</h3>
              <ul className={s.list}>
                {earlier.map((record) => (
                  <li key={record.id}>
                    <TextLink href={resultsPath(record.id)}>
                      {record.completedAt ? formatDay(record.completedAt) : formatDay(record.startedAt)}
                    </TextLink>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <TestArt testKey={instrument.key} />
      </div>
    </section>
  );
}

/** The tests' overview: each test's card, with a note before the first test and once all four are done. */
export function TestsOverview({ cards, allDone }: { cards: readonly TestCard[]; allDone: boolean }) {
  const s = useBrandStyles();
  // Once all four are done, the interview is the way on; a retake under way is no longer the next test.
  const next = allDone ? null : nextCard(cards);
  return (
    <>
      <h1 className={s.title}>Your brand tests</h1>
      <p className={s.lead}>{TESTS_LEAD}</p>
      {/* Multiline, as the server draws them: Fluent's automatic layout starts on one line and wraps only once the page
          runs, so until then a phone's page would be wider than its screen (#575). */}
      {cards.length === 0 ? (
        <MessageBar intent="info" layout="multiline">
          <NoteBody>{NO_TESTS}</NoteBody>
        </MessageBar>
      ) : !anyTestBegun(cards) ? (
        <div className={`${styles.note} sky-grain`}>
          <WonderingTraveller />
          <p className={styles.noteText}>{NO_TEST_BEGUN}</p>
        </div>
      ) : allDone ? (
        <>
          <MessageBar intent="success" layout="multiline">
            <NoteBody>{ALL_DONE}</NoteBody>
          </MessageBar>
          <div className={s.row}>
            <ButtonLink href={BRAND_ROUTES.interview} appearance="primary">
              {GO_TO_INTERVIEW}
            </ButtonLink>
          </div>
        </>
      ) : null}
      {cards.map((card, index) => (
        <TestCardView key={card.instrument.key} card={card} next={next?.index === index ? next.mark : null} />
      ))}
      <RatersEntry />
    </>
  );
}

/**
 * The way to other people's view (#619), under My Discovery (#630): on the four tests' page and on the five's, which My
 * Tests leads to while they are on.
 */
export function RatersEntry() {
  const s = useBrandStyles();
  return (
    <section className={s.card} aria-labelledby="brand-raters-entry">
      <h2 id="brand-raters-entry" className={s.subtitle}>
        Other people’s view
      </h2>
      <p className={s.text}>{RATERS_ENTRY}</p>
      <div className={s.row}>
        <ButtonLink href={BRAND_ROUTES.raters} appearance="secondary">
          Invite people to share their view
        </ButtonLink>
      </div>
    </section>
  );
}
