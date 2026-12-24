// Your brand book before it can be written (#760): the book as an empty book, so *Brand Book* in the menus always
// opens it. The steps that fill it come first, each done, current with its way on, or waiting; then the open book, its
// blank cover on one page and its contents on the other, each section ready or marked with the step it needs; then the
// Premium edition, locked. Which step a section waits for is the domain's (`book-outline.ts`). In Sky material
// (ADR-0064): a step wears its hour's colour, as the journey's stops do.
import NextLink from 'next/link';
import type { BookOutline, OutlineSection, OutlineStep } from '../domain/book-outline';
import { OUTLINE_STEP_SHORT } from '../domain/book-outline';
import type { JourneyStepId } from '../domain/journey';
import { OUTLINE_COVER_NOTE, OUTLINE_EDITION, OUTLINE_HOW, OUTLINE_LEAD, readyText } from './book-content';
import s from './book-outline.module.css';
import { PremiumEdition } from './premium-edition';

/** Each step's hour of the day, its colour: dawn for the first step, meadow for writing the book. */
const HOURS: Readonly<Record<JourneyStepId, string>> = {
  start: s.dawn ?? '',
  tests: s.morning ?? '',
  interview: s.noon ?? '',
  analyses: s.dusk ?? '',
  book: s.meadow ?? '',
};

/** A tick, beside words that say *Done*. */
function Tick() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M5 12l5 5L19 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** What a step gives the book: the sections it makes ready, or all twenty written. */
function fillsText(step: OutlineStep): string {
  if (step.id === 'book') return `Writes all ${String(step.fills)}`;
  return `Fills ${String(step.fills)} section${step.fills === 1 ? '' : 's'}`;
}

/** One step: its number in its hour's colour, its name, what it is, where it is, and its way on when it's current. */
function Step({ step, index }: { step: OutlineStep; index: number }) {
  return (
    <li
      className={[s.step, HOURS[step.id], step.status === 'upcoming' ? s.upcoming : ''].join(' ')}
      aria-current={step.status === 'current' ? 'step' : undefined}
    >
      <div className={s.stepBand}>
        <span>Step {index + 1}</span>
        {step.status === 'done' && <Tick />}
      </div>
      <div className={s.stepBody}>
        <h3 className={s.stepName}>{step.name}</h3>
        <p className={s.stepSummary}>{step.summary}</p>
        <p className={step.status === 'done' ? `${s.stepState} ${s.stateDone}` : s.stepState}>{step.state}</p>
        <p className={s.stepFills}>{fillsText(step)}</p>
        {step.action && (
          <NextLink href={step.action.href} className={s.action}>
            {step.action.label}
          </NextLink>
        )}
      </div>
    </li>
  );
}

/** One line of the contents: the section's number and title, and whether it is ready or the step it needs. */
function Section({ section }: { section: OutlineSection }) {
  const mark = section.ready ? 'Ready' : `Needs ${OUTLINE_STEP_SHORT[section.waitsFor]}`;
  const markClass = section.ready
    ? `${s.mark} ${s.markReady}`
    : section.next
      ? `${s.mark} ${HOURS[section.waitsFor]} ${s.markNext}`
      : s.mark;
  return (
    <li className={section.ready || section.next ? s.line : `${s.line} ${s.upcoming}`}>
      <span className={s.lineNumber}>{String(section.number).padStart(2, '0')}</span>
      <span className={s.lineTitle}>{section.title}</span>
      <span className={markClass}>{mark}</span>
    </li>
  );
}

/** Your brand book as an empty book: the steps that fill it, its blank cover and contents, and Premium, locked. */
export function BookOutlineView({ outline }: { outline: BookOutline }) {
  const ready = readyText(outline.ready, outline.total);
  return (
    <div className={s.outline}>
      <header className={s.header}>
        <div className={s.heading}>
          <p className={s.edition}>{OUTLINE_EDITION}</p>
          <h1 className={s.title}>Your brand book</h1>
          <p className={s.lead}>{OUTLINE_LEAD}</p>
        </div>
        <div className={s.meter}>
          <p className={s.meterText}>{ready}</p>
          <div
            className={s.meterTrack}
            role="progressbar"
            aria-label="Sections ready"
            aria-valuemin={0}
            aria-valuemax={outline.total}
            aria-valuenow={outline.ready}
            aria-valuetext={ready}
          >
            <div className={s.meterFill} style={{ width: `${String((outline.ready / outline.total) * 100)}%` }} />
          </div>
        </div>
      </header>

      <section aria-labelledby="outline-steps-title">
        <h2 id="outline-steps-title" className={s.visuallyHidden}>
          The steps that fill your book
        </h2>
        <ol className={s.steps}>
          {outline.steps.map((step, index) => (
            <Step key={step.id} step={step} index={index} />
          ))}
        </ol>
      </section>

      <section className={s.book} aria-label="Your book">
        <div className={s.pageLeft}>
          <div className={s.cover}>
            <p className={s.coverEdition}>Xomoni · {OUTLINE_EDITION}</p>
            <p className={s.coverTitle}>Your brand book</p>
            <p className={s.coverNote}>{OUTLINE_COVER_NOTE}</p>
          </div>
          <p className={s.how}>{OUTLINE_HOW}</p>
        </div>
        <div className={s.pageRight}>
          <h2 className={s.contentsTitle}>Contents</h2>
          <ol className={s.contents}>
            {outline.sections.map((section) => (
              <Section key={section.key} section={section} />
            ))}
          </ol>
        </div>
      </section>

      <PremiumEdition />
    </div>
  );
}
