'use client';
// /brand/tests/v2/<test> (#617): one of the five tests for the signed-in person. Before a take, its intro, how long
// the basic level takes, *Start*, what the advanced level adds after it, and the way back to the tests; with a take,
// the runner at its level (`v2-runner.tsx`), wired to the Server Actions that finish a level and continue to advanced,
// with the next test to offer once it is done. The runner is keyed by the take and its answers (`takeKey`), so a take
// that moved on (answered elsewhere, finished, or continued to advanced) opens afresh at its first question left. The
// An opt-in section gives its consents through the Server Action `openSectionV2` before it opens (#622). The test's
// sources close the page.
import { Button, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { useState, useTransition } from 'react';
import { TextLink } from '@/shared/ui/links';
import type { PublicInstrumentV2 } from '../domain/instrument-v2';
import { progressV2 } from '../domain/answers-v2';
import { type ConsentRecord, hasCurrentConsentV2 } from '../domain/consent-v2';
import { BRAND_ROUTES, testV2Path } from '../domain/routes';
import type { AdvancedAccess, TakeV2, TestV2Listing } from '../domain/session-v2';
import { continueTestV2Advanced, finishTestV2, openSectionV2, startTestV2 } from '../server/actions';
import { callAction } from './action-call';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { V2_WORDS } from './v2-content';
import { TestV2Runner, advancedCount } from './v2-runner';
import { SourcesList } from './v2-sources';

/** A test before its first take: what it is, and *Start*. */
export function TestV2Intro({
  test,
  access,
  onStart,
}: {
  test: PublicInstrumentV2;
  access: AdvancedAccess;
  onStart: () => Promise<{ error?: string }>;
}) {
  const s = useBrandStyles();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const basic = progressV2(test, 'basic', {}).total;
  return (
    <>
      <h1 className={s.title}>{test.title}</h1>
      <p className={s.lead}>{test.intro}</p>
      <NonClinicalNote />
      <section className={s.card} aria-labelledby="v2-basic">
        <h2 id="v2-basic" className={s.subtitle}>
          {V2_WORDS.level.basic} level, free
        </h2>
        <p className={s.text}>
          {String(basic)} questions{test.minutes ? `, about ${String(test.minutes.basic)} minutes` : ''}. Every answer
          is saved as you give it.
        </p>
        <div>
          <Button
            appearance="primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError((await onStart()).error ?? null);
              })
            }
          >
            {pending ? 'Opening…' : 'Start the basic level'}
          </Button>
        </div>
        {error && (
          <MessageBar intent="error" role="alert">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
      </section>
      {access === 'active' && (
        <p className={s.muted}>
          Then, if you like, the {V2_WORDS.level.advanced.toLowerCase()} level: {String(advancedCount(test))} more
          questions, going on where basic stops.
        </p>
      )}
      <p className={s.text}>
        <TextLink href={BRAND_ROUTES.testsV2}>{V2_WORDS.backToTests}</TextLink>
      </p>
      <SourcesList test={test} />
    </>
  );
}

/**
 * What the runner is keyed by: the take, its level and state, and the answers the server holds, so a page kept alive
 * by the router (a link back to a test opened before) opens afresh whenever the take changed meanwhile, here or on
 * another device, rather than showing what it held before.
 */
export function takeKey(take: TakeV2): string {
  let hash = 0;
  for (const char of JSON.stringify(take.answers)) hash = (Math.imul(hash, 31) + (char.codePointAt(0) ?? 0)) | 0;
  return `${take.id}:${take.level}:${take.status}:${String(hash)}`;
}

/**
 * One of the five tests: its intro, or the person's take of it; `next` is the test after it, if any, and `consents` the
 * ones the person gave (#622).
 */
export function TestV2Page({
  test,
  take,
  access,
  next = null,
  consents = [],
}: {
  test: PublicInstrumentV2;
  take: TakeV2 | null;
  access: AdvancedAccess;
  next?: Pick<TestV2Listing, 'key' | 'title'> | null;
  consents?: readonly ConsentRecord[];
}) {
  if (!take) return <TestV2Intro test={test} access={access} onStart={() => callAction(() => startTestV2(test.key))} />;
  return (
    <TestV2Runner
      key={takeKey(take)}
      test={test}
      take={take}
      access={access}
      next={next ? { title: next.title, href: testV2Path(next.key) } : null}
      gate={{
        moodGiven: hasCurrentConsentV2(consents, 'mood'),
        open: (sectionKey, moodAgreed) => callAction(() => openSectionV2(test.key, sectionKey, moodAgreed)),
      }}
      actions={{
        finish: () => callAction(() => finishTestV2(test.key, take.id)),
        continueAdvanced: () => callAction(() => continueTestV2Advanced(test.key, take.id)),
      }}
    />
  );
}
