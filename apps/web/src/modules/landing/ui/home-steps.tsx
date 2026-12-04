// The home page's second section (#577), *How it works*, painted as the hero is (ADR-0053, ADR-0055): the hero's sky
// carried on below it, the near clouds the hero's bottom edge no longer cuts hanging over its top, more painted clouds
// behind, and the service's four steps on glass cards that climb, each a little higher than the one before, towards
// the light. No door and no stairs: those are the hero's. A server component with no client code: its sky is static
// markup drawn from the seeded geometry of `domain/steps-scene.ts`, and nothing in it moves.
import type { ReactNode } from 'react';
import { SERVICE_STATUS_LABEL, SERVICE_STEPS, type ServiceStep, partText, statusOf } from '../domain/home';
import { STEPS_CANVAS, stepsScene } from '../domain/steps-scene';
import { HERO_FONT_CLASSES } from './hero-fonts';
import { CloudLayer, PaintFilters } from './hero-scene';
import css from './home-steps.module.css';

/** The section's clouds, computed once per server process: they are the same every time. */
const SKY = stepsScene();

/** The h2's id, which names the section. */
const TITLE_ID = 'how-title';

/** The section's heading, as screen readers and the tests read it: the italic part is only a look. */
export const STEPS_TITLE = 'From who you are to what you post, in four steps.';

/** The line under the heading. */
export const STEPS_INTRO =
  'Xomoni starts with you, not with a network: your brand is designed first, and everything you create follows it.';

/** The ink lines of each step's emblem, on a 32-unit square: a compass, an open book, a path to a flag, a sprout. */
const EMBLEMS: Readonly<Record<ServiceStep['id'], ReactNode>> = {
  discover: (
    <>
      <circle cx="16" cy="16" r="11" />
      <path d="M16 6.5v2.4M16 23.1v2.4M6.5 16h2.4M23.1 16h2.4" />
      <path d="m19.8 12.2-2.3 5.3-5.3 2.3 2.3-5.3z" />
    </>
  ),
  design: (
    <>
      <path d="M16 9.5c-2.8-2-6.4-2.6-10-2v15.6c3.6-.6 7.2 0 10 2 2.8-2 6.4-2.6 10-2V7.5c-3.6-.6-7.2 0-10 2z" />
      <path d="M16 9.5v15.6M9.4 12.4c1.6 0 3 .3 4.2.9M9.4 16.2c1.6 0 3 .3 4.2.9" />
    </>
  ),
  plan: (
    <>
      <path d="M6.5 25.5c4.5 0 4-5 8.5-5s4.6-4.5 8-4.5" strokeDasharray="0.1 3.2" />
      <circle cx="6.5" cy="25.5" r="1.6" />
      <path d="M23.5 16V6.5l5 2.4-5 2.4" />
    </>
  ),
  grow: (
    <>
      <path d="M16 26V14.5" />
      <path d="M16 17c0-4.6-3.2-7.4-8.4-7.4 0 4.8 3.4 7.4 8.4 7.4zM16 14.5c0-3.8 2.8-6.6 7.6-6.6 0 4.2-2.9 6.6-7.6 6.6z" />
      <path d="M10.5 26h11" />
    </>
  ),
};

/** A step's emblem: its ink lines in a medallion lit like the hero's doorway. */
function Emblem({ id }: { id: ServiceStep['id'] }) {
  return (
    <span className={css.medallion} aria-hidden>
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {EMBLEMS[id] ?? EMBLEMS.plan}
      </svg>
    </span>
  );
}

/**
 * The sky behind the cards, back to front: the far clouds, the ones behind the cards, the bank at the bottom, then the
 * paper's grain. The sky's colours are the section's background (`home-steps.module.css`).
 */
function StepsSky() {
  const { far, mid, near } = SKY;
  return (
    <div className={css.stage}>
      <svg className={css.defs} focusable="false" aria-hidden>
        <defs>
          <PaintFilters prefix="steps" />
        </defs>
      </svg>
      {[...far, ...mid, ...near].map((c) => (
        <CloudLayer key={c.id} cloud={c} canvas={STEPS_CANVAS} paint="steps" />
      ))}
      <svg
        className={css.grain}
        viewBox={`0 0 ${STEPS_CANVAS.width} ${STEPS_CANVAS.height}`}
        preserveAspectRatio="none"
        focusable="false"
        aria-hidden
      >
        <rect width={STEPS_CANVAS.width} height={STEPS_CANVAS.height} filter="url(#steps-grain)" />
      </svg>
    </div>
  );
}

/**
 * *How it works*, for the brand book's switch (`BRAND_BOOK`, read on the server, #548): each step with where it
 * stands, the first three *Available now* with the brand book on and *Opening soon* while it is off, the content help
 * of the fourth *Coming next* either way, with its coach's own line. `#how` is its address; `#brand`, an older one, is
 * kept at its top.
 */
export function HomeSteps({ brandBook }: { brandBook: boolean }) {
  return (
    <section id="how" className={`${css.steps} ${HERO_FONT_CLASSES}`} aria-labelledby={TITLE_ID}>
      <span id="brand" className={css.anchor} />
      <div className={css.sky} aria-hidden>
        <StepsSky />
      </div>
      <div className={css.inner}>
        <p className={css.eyebrow}>How it works</p>
        <h2 id={TITLE_ID} className={css.title}>
          From who you are to what you post, <em>in four steps.</em>
        </h2>
        <p className={css.intro}>{STEPS_INTRO}</p>
        <ol className={css.cards} aria-label="How Xomoni works, step by step">
          {SERVICE_STEPS.map((step, i) => {
            const status = statusOf(step.opens, brandBook);
            return (
              <li key={step.id} className={css.card} data-status={status} data-step={step.id}>
                <div className={css.cardHead}>
                  <Emblem id={step.id} />
                  <span className={css.chip} data-status={status}>
                    {SERVICE_STATUS_LABEL[status]}
                  </span>
                </div>
                <p className={css.number}>Step {i + 1}</p>
                <h3 className={css.cardTitle}>{step.title}</h3>
                <p className={css.cardText}>{step.body}</p>
                {step.part && (
                  <p className={css.part} data-status={statusOf(step.part.opens, brandBook)}>
                    {partText(step.part, brandBook)}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
