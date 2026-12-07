'use client';
// /brand/tests/v2/<test> (#617): one of the five tests for the signed-in person. Before a take, its intro, how long each
// level takes and *Start*; with a take, the runner at its level (`v2-runner.tsx`), wired to the Server Actions that
// finish a level and continue to advanced. The runner is keyed by the take's id, level and state, so a take that moved
// on (finished, or continued to advanced) opens fresh. The test's sources close the page.
import { Button, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { useState, useTransition } from 'react';
import type { PublicInstrumentV2 } from '../domain/instrument-v2';
import { progressV2 } from '../domain/answers-v2';
import type { AdvancedAccess, TakeV2 } from '../domain/session-v2';
import { continueTestV2Advanced, finishTestV2, startTestV2 } from '../server/actions';
import { callAction } from './action-call';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { V2_WORDS } from './v2-content';
import { AdvancedPreview, TestV2Runner } from './v2-runner';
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
      {access !== 'active' && <AdvancedPreview test={test} access={access} />}
      <SourcesList test={test} />
    </>
  );
}

/** One of the five tests: its intro, or the person's take of it. */
export function TestV2Page({
  test,
  take,
  access,
}: {
  test: PublicInstrumentV2;
  take: TakeV2 | null;
  access: AdvancedAccess;
}) {
  if (!take) return <TestV2Intro test={test} access={access} onStart={() => callAction(() => startTestV2(test.key))} />;
  return (
    <TestV2Runner
      key={`${take.id}:${take.level}:${take.status}`}
      test={test}
      take={take}
      access={access}
      actions={{
        finish: () => callAction(() => finishTestV2(test.key, take.id)),
        continueAdvanced: () => callAction(() => continueTestV2Advanced(test.key, take.id)),
      }}
    />
  );
}
