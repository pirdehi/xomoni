'use client';
// /brand/tests/v2 (#617): the five tests in the order they are taken, each with its state at each level, its progress,
// how long each level takes, and one way in: *Start*, *Continue* where it stopped, or *Open* once done. The advanced
// level shows as locked (a neutral *Available with Advanced*, never a price) unless the paid level is the person's.
import { Badge, MessageBar, MessageBarBody, ProgressBar } from '@fluentui/react-components';
import { LockClosed16Regular } from '@fluentui/react-icons';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { BRAND_ROUTES, testV2Path } from '../domain/routes';
import type { AdvancedAccess, MyTestV2, TakeProgress, TestV2Listing } from '../domain/session-v2';
import { useBrandStyles } from './brand-page';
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

/** One test: what it is, where the person is with it, and the way in. */
function Card({
  card,
  index,
  access,
  hrefOf,
}: {
  card: V2OverviewCard;
  index: number;
  access: AdvancedAccess;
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
    <section className={s.card} aria-labelledby={id}>
      <div className={s.row}>
        <h2 id={id} className={s.subtitle}>
          {String(index + 1)}. {listing.title}
        </h2>
        <Badge appearance="tint" color={state.color}>
          {state.label}
        </Badge>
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
      {!atAdvanced && access !== 'active' && (
        <p className={s.note}>
          <LockClosed16Regular aria-hidden /> Advanced level: {V2_WORDS.lockedCta}
        </p>
      )}
      <div className={s.row}>
        <ButtonLink href={hrefOf(listing.key)} appearance={take?.status === 'completed' ? 'secondary' : 'primary'}>
          {action}
          <span className={s.visuallyHidden}> {listing.title}</span>
        </ButtonLink>
      </div>
    </section>
  );
}

/** The five tests' overview; `hrefOf` gives a test's address (the sample's own in the sample). */
export function TestsV2Overview({
  cards,
  access,
  hrefOf = testV2Path,
}: {
  cards: readonly V2OverviewCard[];
  access: AdvancedAccess;
  hrefOf?: (key: string) => string;
}) {
  const s = useBrandStyles();
  return (
    <>
      <h1 className={s.title}>{V2_WORDS.overviewTitle}</h1>
      <p className={s.lead}>{V2_WORDS.overviewLead}</p>
      {cards.length === 0 ? (
        <p className={s.text}>No tests are open just now. Come back soon.</p>
      ) : (
        cards.map((card, index) => (
          <Card key={card.listing.key} card={card} index={index} access={access} hrefOf={hrefOf} />
        ))
      )}
    </>
  );
}

/** On the four tests' page while the five are on: the way to them. */
export function TestsV2Invitation() {
  return (
    <MessageBar intent="info">
      <MessageBarBody>
        New: five deeper brand tests, each with a free basic level.{' '}
        <TextLink href={BRAND_ROUTES.testsV2}>See your five tests</TextLink>
      </MessageBarBody>
    </MessageBar>
  );
}
