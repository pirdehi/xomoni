'use client';
// /brand, My Brand Book's overview (#544): the person's journey as a list of steps from their stored stage, what is
// done and what is next, one button for the next step, the note that this is brand insight and not a diagnosis, and the
// extension as a later, optional step. A step whose page isn't in this build is never a link: its button says it opens
// soon. On Fluent UI (ADR-0019).
import { Badge, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { CheckmarkCircle20Filled, Circle20Regular, CircleHalfFill20Regular } from '@fluentui/react-icons';
import type { ReactNode } from 'react';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import type { Journey, JourneyStep } from '../domain/journey';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { EXTENSION_OPTIONAL, OVERVIEW_EMPTY, OVERVIEW_LEAD, STEP_SOON } from './content';

/** The extension's checklist after it is installed (#244), `modules/extension`'s page: install, sign in, connect. */
const WELCOME_PATH = '/welcome';

const useStyles = makeStyles({
  steps: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, margin: 0, padding: 0 },
  step: {
    listStyleType: 'none',
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  stepCurrent: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke1}`,
    backgroundColor: tokens.colorBrandBackground2,
  },
  marker: { display: 'inline-flex', flexShrink: 0, paddingTop: '2px', color: tokens.colorNeutralForeground3 },
  markerDone: { color: tokens.colorPaletteGreenForeground1 },
  markerCurrent: { color: tokens.colorBrandForeground1 },
  stepBody: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, flexGrow: 1, minWidth: 0 },
  stepTitle: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  soon: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, margin: 0 },
});

/** Each step's badge: done, next, later, or not open yet. */
function StepBadge({ step }: { step: JourneyStep }) {
  if (step.status === 'done')
    return (
      <Badge appearance="tint" color="success">
        Done
      </Badge>
    );
  if (!step.built)
    return (
      <Badge appearance="tint" color="informative">
        Soon
      </Badge>
    );
  if (step.status === 'current')
    return (
      <Badge appearance="filled" color="brand">
        Next
      </Badge>
    );
  return (
    <Badge appearance="outline" color="informative">
      Later
    </Badge>
  );
}

/** The step's marker: a filled check once done, half filled while it is the one to do, empty after. */
function StepMarker({ step }: { step: JourneyStep }) {
  const s = useStyles();
  const Icon =
    step.status === 'done'
      ? CheckmarkCircle20Filled
      : step.status === 'current'
        ? CircleHalfFill20Regular
        : Circle20Regular;
  return (
    <span
      className={mergeClasses(
        s.marker,
        step.status === 'done' && s.markerDone,
        step.status === 'current' && s.markerCurrent,
      )}
      aria-hidden
    >
      <Icon />
    </span>
  );
}

/**
 * My Brand Book's overview for `journey`. `glance`, once the book is ready, is the person's brand at a glance (#566),
 * shown right under the next step.
 */
export function BrandOverview({ journey, glance }: { journey: Journey; glance?: ReactNode }) {
  const b = useBrandStyles();
  const s = useStyles();
  const { next } = journey;
  return (
    <>
      <h1 className={b.title}>My Brand Book</h1>
      <p className={b.lead}>{OVERVIEW_LEAD}</p>

      <section className={b.card} aria-labelledby="brand-next-title">
        <h2 id="brand-next-title" className={b.subtitle}>
          {journey.complete ? 'Your brand book is ready' : journey.started ? 'Your next step' : 'Start here'}
        </h2>
        <p className={b.text}>{journey.started ? next.note : OVERVIEW_EMPTY}</p>
        {next.href ? (
          <div className={b.row}>
            <ButtonLink href={next.href} appearance="primary">
              {next.label}
            </ButtonLink>
          </div>
        ) : (
          <p className={s.soon}>
            <Badge appearance="tint" color="informative">
              Soon
            </Badge>
            <span className={b.text}>
              {next.label}. {STEP_SOON}
            </span>
          </p>
        )}
      </section>

      {glance}

      <section className={b.stack} aria-labelledby="brand-journey-title">
        <h2 id="brand-journey-title" className={b.subtitle}>
          Your journey
        </h2>
        <ol className={s.steps}>
          {journey.steps.map((step, index) => (
            <li
              key={step.id}
              className={mergeClasses(s.step, step.status === 'current' && s.stepCurrent)}
              aria-current={step.status === 'current' ? 'step' : undefined}
            >
              <StepMarker step={step} />
              <div className={s.stepBody}>
                <h3 className={s.stepTitle}>
                  {index + 1}. {step.href ? <TextLink href={step.href}>{step.title}</TextLink> : step.title}
                </h3>
                <p className={b.muted}>{step.summary}</p>
              </div>
              <StepBadge step={step} />
            </li>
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
          <ButtonLink href={WELCOME_PATH}>Install the extension</ButtonLink>
        </div>
      </section>
    </>
  );
}
