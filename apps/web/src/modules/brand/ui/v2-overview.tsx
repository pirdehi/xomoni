'use client';
// /brand/tests/v2 (#617): the five tests in the order they are taken, each with its state at each level, its progress,
// how long each level takes, and one way in: *Start*, *Continue* where it stopped, or *Open* once done. The advanced
// level is open to everyone after basic until the payment task (#620). Then the way to other people's view (#619, #630).
// In Sky material (#712), as the four tests' cards (#690): each card carries its painted picture, the sun marks the next
// test, and only that test's action is primary.
import { Badge, MessageBar, ProgressBar } from '@fluentui/react-components';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { NoteBody } from '@/shared/ui/note-body';
import { BRAND_ROUTES, testV2Path } from '../domain/routes';
import type { TestState } from '../domain/history';
import type { MyTestV2, TakeProgress, TestV2Listing } from '../domain/session-v2';
import { type NextMark, nextCard } from '../domain/test-art';
import { useBrandStyles } from './brand-page';
import { TestArt } from './test-art';
import styles from './test-card.module.css';
import { NextMarker, RatersEntry } from './tests-overview';
import { V2_WORDS } from './v2-content';

/** One test on the overview. */
export interface V2OverviewCard {
  readonly listing: TestV2Listing;
  readonly test: MyTestV2 | null;
  readonly progress: TakeProgress | null;
}

/** Where a test stands, in words, and its badge's colour. */
export function standing(card: V2OverviewCard): { label: string; color: 'informative' | 'warning' | 'success' } {
  const take = card.test?.take;
  if (!take) return { label: 'Not started', color: 'informative' };
  const level = V2_WORDS.level[take.level];
  if (take.status === 'completed') return { label: `${level} done`, color: 'success' };
  return { label: `${level} in progress`, color: 'warning' };
}

/** A test's state as the next card counts it: done once its take is finished, at whichever level. */
export function v2State(card: V2OverviewCard): TestState {
  const take = card.test?.take;
  if (!take) return 'not_started';
  return take.status === 'completed' ? 'completed' : 'in_progress';
}

/**
 * One test: what it is, where the person is with it, and the way in, beside its picture. `next` marks the next test to
 * take, whose *Start* or *Continue* is the page's one primary action; every other card's are secondary.
 */
function Card({
  card,
  next,
  hrefOf,
}: {
  card: V2OverviewCard;
  next: NextMark | null;
  hrefOf: (key: string) => string;
}) {
  const s = useBrandStyles();
  const { listing, progress } = card;
  const take = card.test?.take ?? null;
  const id = `brand-test-v2-${listing.key}`;
  const state = standing(card);
  const atAdvanced = take?.level === 'advanced';
  const action = !take ? 'Start' : take.status === 'completed' ? 'Open' : 'Continue';
  const basicDone = progress?.basic.done ?? 0;
  return (
    <section className={`${s.card} ${styles.card}`} aria-labelledby={id} data-test-card={listing.key}>
      <div className={styles.layout}>
        <div className={styles.body}>
          <div className={s.row}>
            <h2 id={id} className={s.subtitle}>
              {listing.title}
            </h2>
            <Badge appearance="tint" color={state.color}>
              {state.label}
            </Badge>
            {next && <NextMarker mark={next} />}
          </div>
          <p className={s.text}>{listing.intro}</p>
          <p className={s.muted}>
            Basic: {String(listing.questions.basic)} questions
            {listing.minutes ? `, about ${String(listing.minutes.basic)} minutes` : ''}. Advanced:{' '}
            {String(listing.questions.advanced)} questions
            {listing.minutes ? `, about ${String(listing.minutes.advanced)} minutes` : ''}.
          </p>
          {take && progress && (
            <>
              <p className={s.muted}>
                Basic: {String(basicDone)} of {String(progress.basic.total)} answered
              </p>
              <ProgressBar
                aria-label={`${listing.title}, basic level`}
                value={basicDone / Math.max(1, progress.basic.total)}
              />
              {atAdvanced && (
                <>
                  <p className={s.muted}>
                    Advanced: {String(progress.advanced.done)} of {String(progress.advanced.total)} answered
                  </p>
                  <ProgressBar
                    aria-label={`${listing.title}, advanced level`}
                    value={progress.advanced.done / Math.max(1, progress.advanced.total)}
                  />
                </>
              )}
            </>
          )}
          <div className={s.row}>
            <ButtonLink href={hrefOf(listing.key)} appearance={next ? 'primary' : 'secondary'}>
              {action}
              <span className={s.visuallyHidden}> {listing.title}</span>
            </ButtonLink>
          </div>
        </div>
        <TestArt testKey={listing.key} />
      </div>
    </section>
  );
}

/**
 * The five tests' overview; `hrefOf` gives a test's address (the sample's own in the sample). With `raters`, the way to
 * other people's view follows the tests, as My Discovery holds it (#630); the sample, which saves nothing, leaves it out.
 */
export function TestsV2Overview({
  cards,
  hrefOf = testV2Path,
  raters = true,
}: {
  cards: readonly V2OverviewCard[];
  hrefOf?: (key: string) => string;
  raters?: boolean;
}) {
  const s = useBrandStyles();
  const next = nextCard(cards.map((card) => ({ state: v2State(card) })));
  return (
    <>
      <h1 className={s.title}>{V2_WORDS.overviewTitle}</h1>
      <p className={s.lead}>{V2_WORDS.overviewLead}</p>
      {cards.length === 0 ? (
        <p className={s.text}>No tests are open just now. Come back soon.</p>
      ) : (
        cards.map((card, index) => (
          <Card key={card.listing.key} card={card} next={next?.index === index ? next.mark : null} hrefOf={hrefOf} />
        ))
      )}
      {raters && <RatersEntry />}
    </>
  );
}

/** On the four tests' page while the five are on: the way to them. */
export function TestsV2Invitation() {
  return (
    // Multiline, its text wrapped from the server on: a bar on one line would widen a phone's page (#575, #651).
    <MessageBar intent="info" layout="multiline">
      <NoteBody>
        New: five deeper brand tests, each with a free basic level.{' '}
        <TextLink href={BRAND_ROUTES.testsV2}>See your five tests</TextLink>
      </NoteBody>
    </MessageBar>
  );
}
