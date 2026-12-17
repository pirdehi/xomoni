'use client';
// /brand, Your journey (#565; Your brand roadmap until #736): the home of xomoni.com after sign-in while the brand book
// is on. First the map (#736, `journey.tsx`), where the traveller stands at the next stop with its one button; on the
// five tests, which have no map yet, the step to do now in its card instead. Then every step from
// the goal and consent to the brand book and what it gives, each with what it gives, how long it takes and its status
// (Done, Now, Next, or Not open yet), the tests and the three analyses as sub-steps, and one primary button for the
// step to do now. The tests are the four first ones, or, while the five tests are on, the five with each one's level
// and progress, and the four the person began before them as their earlier tests (#635); while the five show only
// their sample, the way to it. Once the book is ready: the brand at a glance first (#566's card, or the roadmap's own when the card
// has nothing to show), what comes next, then the whole roadmap, done. Mobile first: one column, no sideways scroll at 360 px, touch targets of at
// least 44 px on a phone. On Fluent UI (ADR-0019).
import {
  Badge,
  Button,
  MessageBar,
  MessageBarBody,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import {
  CheckmarkCircle20Filled,
  Circle20Regular,
  CircleHalfFill20Regular,
  Clock16Regular,
  LockClosed16Regular,
} from '@fluentui/react-icons';
import { Fragment, type ReactNode } from 'react';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { LEVEL_NAMES, type RoadmapSampleV2, type RoadmapTestV2 } from '../domain/five-tests';
import { formatDay } from '../domain/history';
import {
  type BrandGlance,
  ROADMAP_STATUS_LABELS,
  type Roadmap,
  type RoadmapAnalysis,
  type RoadmapStatus,
  type RoadmapStep,
  type RoadmapTest,
} from '../domain/roadmap';
import { BRAND_ROUTES } from '../domain/routes';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import {
  EARLIER_TESTS_NOTE,
  EXTENSION_OPTIONAL,
  GLANCE_ARCHETYPE_SOURCE,
  GLANCE_NO_ARCHETYPE,
  OVERVIEW_EMPTY,
  OVERVIEW_EMPTY_FIVE,
  JOURNEY_MAP_LEAD,
  ROADMAP_INCOMPLETE,
  ROADMAP_LEAD,
  ROADMAP_READY_LEAD,
  ROADMAP_TITLE,
  ROADMAP_WHAT_NEXT,
  SAMPLE_V2_NOTE,
  STEP_SOON,
} from './content';
import { RetakeTestButton } from './test-actions';

/** The extension's checklist after it is installed (#244), `modules/extension`'s page: install, sign in, connect. */
const WELCOME_PATH = '/welcome';

/** X's Overview, first of X's places in *My Channels* (#676, `modules/dashboard`'s `/dashboard`). */
const X_CHANNEL_PATH = '/dashboard';

/** A phone or a small tablet, where touch targets grow to 44 px. */
const NARROW = '@media (max-width: 1023.98px)';

/** A computer, where the journey's title grows. */
const WIDE = '@media (min-width: 1024px)';

const useStyles = makeStyles({
  steps: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, margin: 0, padding: 0 },
  step: {
    listStyleType: 'none',
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalM,
    boxSizing: 'border-box',
    minWidth: 0,
    padding: tokens.spacingHorizontalL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  stepNow: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke1}`,
    backgroundColor: tokens.colorBrandBackground2,
  },
  stepNotOpen: { border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke2}` },
  marker: { display: 'inline-flex', flexShrink: 0, paddingTop: '2px', color: tokens.colorNeutralForeground3 },
  markerDone: { color: tokens.colorPaletteGreenForeground1 },
  markerNow: { color: tokens.colorBrandForeground1 },
  body: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, flexGrow: 1, minWidth: 0 },
  head: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
  },
  stepTitle: {
    margin: 0,
    minWidth: 0,
    overflowWrap: 'anywhere',
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
  },
  // The title's link grows to a 44 px touch target on a phone.
  titleLink: { [NARROW]: { display: 'inline-flex', alignItems: 'center', minHeight: '44px' } },
  meta: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    margin: 0,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  subs: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    margin: `${tokens.spacingVerticalXS} 0 0`,
    padding: 0,
  },
  sub: {
    listStyleType: 'none',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  subText: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
  subName: { margin: 0, color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS },
  // A secondary action's touch target: 44 px on a phone.
  touch: { [NARROW]: { minHeight: '44px' } },
  now: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  eyebrow: {
    margin: 0,
    color: tokens.colorBrandForeground1,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  primary: { alignSelf: 'flex-start', [NARROW]: { alignSelf: 'stretch' } },
  soon: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, margin: 0 },
  glance: { display: 'grid', gap: tokens.spacingVerticalXS, margin: 0 },
  glanceTerm: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  glanceValue: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase500,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase500,
  },
  glanceNote: { margin: 0, color: tokens.colorNeutralForeground2 },
  // The journey's title while its map shows (#736): Gloock, display size, as the approved pocket atlas sets it.
  journeyTitle: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontFamily: 'var(--sky-font-display), Georgia, serif',
    fontSize: '36px',
    fontWeight: 400,
    lineHeight: 1.1,
    letterSpacing: '-0.01em',
    [WIDE]: { fontSize: '40px' },
  },
  // Its lead sits close under it, so the map starts high on a phone.
  journeyLead: { marginTop: `calc(-1 * ${tokens.spacingVerticalM})` },
});

/** A step's status as its badge says it: Done, Now, Next, or Not open yet. */
function StatusBadge({ status }: { status: RoadmapStatus }) {
  const label = ROADMAP_STATUS_LABELS[status];
  if (status === 'done')
    return (
      <Badge appearance="tint" color="success">
        {label}
      </Badge>
    );
  if (status === 'now')
    return (
      <Badge appearance="filled" color="brand">
        {label}
      </Badge>
    );
  if (status === 'not_open')
    return (
      <Badge appearance="tint" color="subtle" icon={<LockClosed16Regular />}>
        {label}
      </Badge>
    );
  return (
    <Badge appearance="outline" color="informative">
      {label}
    </Badge>
  );
}

/** The step's marker: a filled check once done, half filled while it is the one to do now, empty otherwise. */
function StepMarker({ status }: { status: RoadmapStatus }) {
  const s = useStyles();
  const Icon =
    status === 'done' ? CheckmarkCircle20Filled : status === 'now' ? CircleHalfFill20Regular : Circle20Regular;
  return (
    <span
      className={mergeClasses(s.marker, status === 'done' && s.markerDone, status === 'now' && s.markerNow)}
      aria-hidden
    >
      <Icon />
    </span>
  );
}

/** What a test's state says, under its name. */
function testState(test: RoadmapTest): string {
  if (test.state === 'in_progress')
    return test.progress
      ? `In progress: ${String(test.progress.answered)} of ${String(test.progress.total)} answered`
      : 'In progress';
  if (test.state === 'done') return test.doneAt ? `Done on ${formatDay(test.doneAt)}` : 'Done';
  return 'Not started';
}

/**
 * Step 2's four tests, each a sub-step with its state, its result, *Continue* and *Retake*; on the five tests, the four
 * the person began before them, under `label` (#635).
 */
function TestSubsteps({ tests, label = 'Your four tests' }: { tests: readonly RoadmapTest[]; label?: string }) {
  const s = useStyles();
  const b = useBrandStyles();
  return (
    <ul className={s.subs} aria-label={label}>
      {tests.map((test) => (
        <li key={test.key} className={s.sub}>
          <div className={s.subText}>
            <p className={s.subName}>{test.name}</p>
            <p className={b.muted}>{testState(test)}</p>
          </div>
          <div className={s.actions}>
            {test.resume && (
              <ButtonLink href={test.resume} className={s.touch}>
                Continue<span className={b.visuallyHidden}> {test.name}</span>
              </ButtonLink>
            )}
            {test.results && (
              <ButtonLink href={test.results} appearance="subtle" className={s.touch}>
                See results<span className={b.visuallyHidden}> of {test.name}</span>
              </ButtonLink>
            )}
            {test.retake && <RetakeTestButton testKey={test.key} title={test.name} className={s.touch} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** What one of the five tests' state says, under its name: the level it is at, and how far (#635). */
export function testV2State(test: RoadmapTestV2): string {
  const level = LEVEL_NAMES[test.level];
  if (test.state === 'in_progress') {
    const basic = test.finished === 'basic' ? 'Basic done. ' : '';
    const where = test.progress ? `: ${String(test.progress.answered)} of ${String(test.progress.total)} answered` : '';
    return `${basic}${level} in progress${where}`;
  }
  if (test.state === 'done') return test.doneAt ? `${level} done on ${formatDay(test.doneAt)}` : `${level} done`;
  return 'Not started';
}

/** Step 2's five tests (#635), each with its level and progress, its page and, once a level is done, its results. */
function TestV2Substeps({ tests }: { tests: readonly RoadmapTestV2[] }) {
  const s = useStyles();
  const b = useBrandStyles();
  return (
    <ul className={s.subs} aria-label="Your five tests">
      {tests.map((test) => (
        <li key={test.key} className={s.sub}>
          <div className={s.subText}>
            <p className={s.subName}>{test.name}</p>
            <p className={b.muted}>{testV2State(test)}</p>
          </div>
          <div className={s.actions}>
            <ButtonLink href={test.href} className={s.touch}>
              {test.state === 'not_started' ? 'Start' : test.state === 'in_progress' ? 'Continue' : 'Open'}
              <span className={b.visuallyHidden}> {test.name}</span>
            </ButtonLink>
            {test.results && (
              <ButtonLink href={test.results} appearance="subtle" className={s.touch}>
                See results<span className={b.visuallyHidden}> of {test.name}</span>
              </ButtonLink>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The four first tests a person began before the five (#635): their results kept, and a take in progress. */
function EarlierTests({ tests }: { tests: readonly RoadmapTest[] }) {
  const b = useBrandStyles();
  return (
    <>
      <p className={b.muted}>{EARLIER_TESTS_NOTE}</p>
      <TestSubsteps tests={tests} label="Your earlier tests" />
    </>
  );
}

/** While the five tests show only their sample (#635): the way to it, and each test's sample results. */
function SampleV2({ sample }: { sample: RoadmapSampleV2 }) {
  const s = useStyles();
  const b = useBrandStyles();
  return (
    <>
      <p className={b.muted}>{SAMPLE_V2_NOTE}</p>
      <div className={s.actions}>
        <ButtonLink href={sample.href} appearance="subtle" className={s.touch}>
          See the sample of the five tests
        </ButtonLink>
      </div>
      <ul className={s.subs} aria-label="The five tests’ sample results">
        {sample.tests.map((test) => (
          <li key={test.key} className={s.sub}>
            <p className={s.subName}>{test.name}</p>
            <ButtonLink href={test.results} appearance="subtle" className={s.touch}>
              Sample results<span className={b.visuallyHidden}> of {test.name}</span>
            </ButtonLink>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Step 4's three analyses, each made or not, with its page once made. */
function AnalysisSubsteps({ analyses }: { analyses: readonly RoadmapAnalysis[] }) {
  const s = useStyles();
  const b = useBrandStyles();
  return (
    <ul className={s.subs} aria-label="Your three analyses">
      {analyses.map((analysis) => (
        <li key={analysis.kind} className={s.sub}>
          <div className={s.subText}>
            <p className={s.subName}>{analysis.name}</p>
            <p className={b.muted}>{analysis.href ? 'Made' : 'Not made yet'}</p>
          </div>
          {analysis.href && (
            <ButtonLink href={analysis.href} appearance="subtle" className={s.touch}>
              Read<span className={b.visuallyHidden}> your {analysis.name.toLowerCase()}</span>
            </ButtonLink>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One step of the roadmap: its number and title, its status, what it gives, how long it takes, and its sub-steps. */
function StepItem({ step }: { step: RoadmapStep }) {
  const s = useStyles();
  const b = useBrandStyles();
  const id = `roadmap-step-${step.id}`;
  return (
    <li
      className={mergeClasses(s.step, step.status === 'now' && s.stepNow, step.status === 'not_open' && s.stepNotOpen)}
      aria-current={step.status === 'now' ? 'step' : undefined}
    >
      <StepMarker status={step.status} />
      <div className={s.body}>
        <div className={s.head}>
          <h3 id={id} className={s.stepTitle}>
            {step.number}.{' '}
            {step.href ? (
              <span className={s.titleLink}>
                <TextLink href={step.href}>{step.title}</TextLink>
              </span>
            ) : (
              step.title
            )}
          </h3>
          <StatusBadge status={step.status} />
        </div>
        <p className={b.text}>{step.gives}</p>
        {step.time && (
          <p className={s.meta}>
            <Clock16Regular aria-hidden />
            <span>{step.time}</span>
          </p>
        )}
        {step.tests && <TestSubsteps tests={step.tests} />}
        {step.testsV2 && <TestV2Substeps tests={step.testsV2} />}
        {step.earlierTests && <EarlierTests tests={step.earlierTests} />}
        {step.sampleV2 && <SampleV2 sample={step.sampleV2} />}
        {step.analyses && <AnalysisSubsteps analyses={step.analyses} />}
        {step.links.length > 0 && (
          <div className={s.actions}>
            {step.links.map((link) => (
              <ButtonLink key={link.href} href={link.href} appearance="subtle" className={s.touch}>
                {link.label}
              </ButtonLink>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** The step to do now and its one primary button; a step whose page isn't open yet says so instead of linking. */
function NowCard({ roadmap }: { roadmap: Roadmap }) {
  const s = useStyles();
  const b = useBrandStyles();
  const { now } = roadmap;
  const step = roadmap.steps.find((one) => one.status === 'now');
  // What comes next isn't a step to take: the count is of the seven before it.
  const total = roadmap.steps.filter((one) => one.id !== 'content').length;
  return (
    <section className={mergeClasses(b.card, s.now)} aria-labelledby="roadmap-now-title">
      {step && (
        <p className={s.eyebrow}>
          Step {step.number} of {total}: {step.title}
        </p>
      )}
      <h2 id="roadmap-now-title" className={b.subtitle}>
        {roadmap.started ? 'Your next step' : 'Start here'}
      </h2>
      <p className={b.text}>
        {roadmap.started ? now.note : roadmap.testSet === 'five' ? OVERVIEW_EMPTY_FIVE : OVERVIEW_EMPTY}
      </p>
      {now.href ? (
        <ButtonLink href={now.href} appearance="primary" size="large" className={s.primary}>
          {now.label}
        </ButtonLink>
      ) : (
        <p className={s.soon}>
          <Badge appearance="tint" color="informative">
            Soon
          </Badge>
          <span className={b.text}>
            {now.label}. {STEP_SOON}
          </span>
        </p>
      )}
    </section>
  );
}

/**
 * Your brand at a glance when #566's card has nothing to show or couldn't be read, once the book is ready (#565): what
 * the roadmap read itself, the primary archetype from the archetype test's result, the archetype analysis, the book's
 * visual direction and 90-day plan, and *Open your brand book*. The card (`ui/glance.tsx`, #566) takes this place
 * whenever the page has it.
 */
function BrandGlanceSlot({ glance, label, href }: { glance: BrandGlance; label: string; href: string | null }) {
  const s = useStyles();
  const b = useBrandStyles();
  return (
    <section className={mergeClasses(b.card, s.now)} aria-labelledby="brand-glance-title" data-slot="brand-glance">
      <h2 id="brand-glance-title" className={b.subtitle}>
        Your brand at a glance
      </h2>
      {glance.primary ? (
        <dl className={s.glance}>
          <dt className={s.glanceTerm}>Your primary archetype</dt>
          <dd className={s.glanceValue}>{glance.primary.name}</dd>
          <dd className={s.glanceNote}>{glance.primary.description}</dd>
          <dd className={b.muted}>{GLANCE_ARCHETYPE_SOURCE}</dd>
        </dl>
      ) : (
        <p className={b.text}>{GLANCE_NO_ARCHETYPE}</p>
      )}
      <div className={s.actions}>
        {glance.archetypeAnalysis && (
          <ButtonLink href={glance.archetypeAnalysis} className={s.touch}>
            Read your archetype analysis
          </ButtonLink>
        )}
        <ButtonLink href={glance.visual} className={s.touch}>
          See your visual identity
        </ButtonLink>
        <ButtonLink href={glance.plan} className={s.touch}>
          See your 90-day plan
        </ButtonLink>
      </div>
      {href && (
        <ButtonLink href={href} appearance="primary" size="large" className={s.primary}>
          {label}
        </ButtonLink>
      )}
    </section>
  );
}

/** What comes next once the book is ready: content help, said honestly not to be open, and what there is today. */
function WhatComesNext() {
  const s = useStyles();
  const b = useBrandStyles();
  return (
    <section className={b.card} aria-labelledby="roadmap-what-next-title">
      <h2 id="roadmap-what-next-title" className={b.subtitle}>
        What comes next
      </h2>
      <p className={b.text}>{ROADMAP_WHAT_NEXT}</p>
      <div className={s.actions}>
        <ButtonLink href={BRAND_ROUTES.coach} className={s.touch}>
          Ask your brand coach
        </ButtonLink>
        <ButtonLink href={X_CHANNEL_PATH} appearance="subtle" className={s.touch}>
          Open X in My Channels
        </ButtonLink>
      </div>
    </section>
  );
}

/**
 * Your journey for `roadmap`; `incomplete` says part of it couldn't be read and offers to load it again. `journey` is
 * the map (#736, `journey.tsx`, drawn by the server's page), first, with the step to do now and its button: while it is
 * there, the card of the step to do now isn't. `glance`, once the book is ready, is the brand at a glance card (#566,
 * `ui/glance.tsx`), after the map; without it, the roadmap's own glance stands in.
 */
export function BrandRoadmap({
  roadmap,
  incomplete = false,
  glance,
  journey,
}: {
  roadmap: Roadmap;
  incomplete?: boolean;
  glance?: ReactNode;
  journey?: ReactNode;
}) {
  const b = useBrandStyles();
  const s = useStyles();
  const taken = roadmap.steps.filter((step) => step.id !== 'content');
  const done = taken.filter((step) => step.status === 'done').length;
  return (
    <>
      <h1 className={journey ? s.journeyTitle : b.title}>{ROADMAP_TITLE}</h1>
      <p className={mergeClasses(b.lead, journey ? s.journeyLead : undefined)}>
        {roadmap.complete ? ROADMAP_READY_LEAD : journey ? JOURNEY_MAP_LEAD : ROADMAP_LEAD}
      </p>

      {incomplete && (
        <MessageBar intent="warning">
          <MessageBarBody>{ROADMAP_INCOMPLETE}</MessageBarBody>
          <Button size="small" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </MessageBar>
      )}

      {/* The map comes from the server's page (#736): keyed, as the glance is. */}
      {journey && <Fragment key="journey-map">{journey}</Fragment>}

      {roadmap.glance ? (
        <>
          {/* The card comes from the server's page (#566): keyed, so React never takes it for a list's child. */}
          {glance ? (
            <Fragment key="glance-card">{glance}</Fragment>
          ) : (
            <BrandGlanceSlot glance={roadmap.glance} label={roadmap.now.label} href={roadmap.now.href} />
          )}
          <WhatComesNext />
        </>
      ) : (
        !journey && <NowCard roadmap={roadmap} />
      )}

      <section className={b.stack} aria-labelledby="roadmap-steps-title">
        <div className={s.head}>
          <h2 id="roadmap-steps-title" className={b.subtitle}>
            Your journey, step by step
          </h2>
          <p className={b.muted}>
            {done} of {taken.length} steps done
          </p>
        </div>
        <ol className={s.steps}>
          {roadmap.steps.map((step) => (
            <StepItem key={step.id} step={step} />
          ))}
        </ol>
      </section>

      <NonClinicalNote />

      <section className={b.card} aria-labelledby="brand-extension-title">
        <h2 id="brand-extension-title" className={b.subtitle}>
          Install the extension
        </h2>
        <p className={b.text}>{EXTENSION_OPTIONAL}</p>
        <div className={b.row}>
          <ButtonLink href={WELCOME_PATH} className={s.touch}>
            Install the extension
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
