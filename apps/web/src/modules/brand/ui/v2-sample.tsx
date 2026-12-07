'use client';
// /brand/tests/v2/sample (#617): the five tests' pages drawn with a synthetic sample (`domain/sample-test-v2.ts`), for
// the founder's review on a preview deployment that has no seeded tests. Nothing is sent or saved: answers live in
// this page only, finishing and continuing are played here. Two views: the overview (one test not started, one in
// progress, one done) and the test itself, with a switch to see it without or with the advanced level.
import { Button, MessageBar, MessageBarBody, Radio, RadioGroup } from '@fluentui/react-components';
import { ButtonLink } from '@/shared/ui/links';
import { useMemo, useRef, useState } from 'react';
import type { AnswersV2, JsonValue } from '../domain/answers-v2';
import { BRAND_ROUTES } from '../domain/routes';
import { SAMPLE_PUBLIC_TEST } from '../domain/sample-test-v2';
import { type AdvancedAccess, type MyTestV2, type TakeV2, takeProgress } from '../domain/session-v2';
import { useBrandStyles } from './brand-page';
import { V2_WORDS } from './v2-content';
import { TestsV2Overview, type V2OverviewCard } from './v2-overview';
import { TestV2Runner } from './v2-runner';

/** The sample's views. */
export type SampleView = 'overview' | 'test';

const SAMPLE_ANSWERS: AnswersV2 = { v01: 5, v02: 3, v03: 6 };
const TEST_ADDRESS = `${BRAND_ROUTES.testsV2Sample}?view=test`;

/** A sample take, in memory. */
const sampleTake = (patch: Partial<TakeV2> = {}): TakeV2 => ({
  id: '00000000-0000-4000-8000-000000000617',
  status: 'in_progress',
  level: 'basic',
  startedAt: '2026-12-07T09:00:00Z',
  completedAt: null,
  answers: {},
  ...patch,
});

/** The overview's sample cards: one test not started, one in progress, one with basic done. */
export function sampleCards(): V2OverviewCard[] {
  const card = (key: string, title: string, take: TakeV2 | null): V2OverviewCard => {
    const test: MyTestV2 = { instrument: { ...SAMPLE_PUBLIC_TEST, key, title }, take };
    return {
      listing: {
        key,
        version: 1,
        title,
        intro: SAMPLE_PUBLIC_TEST.intro,
        ...(SAMPLE_PUBLIC_TEST.minutes ? { minutes: SAMPLE_PUBLIC_TEST.minutes } : {}),
        questions: { basic: takeProgress(test).basic.total, advanced: takeProgress(test).advanced.total },
      },
      test: take ? test : null,
      progress: take ? takeProgress(test) : null,
    };
  };
  return [
    card('personality', 'Sample: your personality', null),
    card('values-why', 'Sample: your values and your why', sampleTake({ answers: SAMPLE_ANSWERS })),
    card(
      'strengths-career',
      'Sample: your strengths and interests',
      sampleTake({ status: 'completed', completedAt: '2026-12-07T10:00:00Z' }),
    ),
  ];
}

/** The sample page. */
export function TestsV2Sample({ view }: { view: SampleView }) {
  const s = useBrandStyles();
  const [access, setAccess] = useState<AdvancedAccess>('none');
  const [take, setTake] = useState<TakeV2>(() => sampleTake());
  const [round, setRound] = useState(0);
  const cards = useMemo(() => sampleCards(), []);
  // Answers given in the sample, kept so finishing and continuing go on from them.
  const kept = useRef(new Map<string, JsonValue>());
  const send = (_session: string, answers: Readonly<Record<string, JsonValue | null>>) => {
    for (const [key, value] of Object.entries(answers)) {
      if (value === null) kept.current.delete(key);
      else kept.current.set(key, value);
    }
    return Promise.resolve({ ok: true as const });
  };
  const moveOn = (patch: Partial<TakeV2>) => {
    setTake((now) => ({ ...now, ...patch, answers: Object.fromEntries(kept.current) }));
    setRound((n) => n + 1);
    return Promise.resolve({});
  };

  return (
    <>
      <MessageBar intent="warning">
        <MessageBarBody>{V2_WORDS.sampleNote}</MessageBarBody>
      </MessageBar>
      <nav aria-label="Sample views" className={s.row}>
        <ButtonLink href={BRAND_ROUTES.testsV2Sample} appearance={view === 'overview' ? 'primary' : 'secondary'}>
          Your tests
        </ButtonLink>
        <ButtonLink href={TEST_ADDRESS} appearance={view === 'test' ? 'primary' : 'secondary'}>
          Taking a test
        </ButtonLink>
      </nav>
      {view === 'overview' ? (
        <TestsV2Overview cards={cards} access={access} hrefOf={() => TEST_ADDRESS} />
      ) : (
        <>
          <RadioGroup
            aria-label="Show the sample as"
            layout="horizontal"
            value={access}
            onChange={(_, data) => setAccess(data.value === 'active' ? 'active' : 'none')}
          >
            <Radio value="none" label="Without Advanced" />
            <Radio value="active" label="With Advanced" />
          </RadioGroup>
          <div>
            <Button
              onClick={() => {
                kept.current.clear();
                setTake(sampleTake());
                setRound((n) => n + 1);
              }}
            >
              Start the sample again
            </Button>
          </div>
          <div className={s.stack}>
            <TestV2Runner
              key={round}
              test={SAMPLE_PUBLIC_TEST}
              take={take}
              access={access}
              send={send}
              backHref={BRAND_ROUTES.testsV2Sample}
              actions={{
                finish: () => moveOn({ status: 'completed', completedAt: new Date().toISOString() }),
                continueAdvanced: () => moveOn({ status: 'in_progress', level: 'advanced', completedAt: null }),
              }}
            />
          </div>
        </>
      )}
    </>
  );
}
