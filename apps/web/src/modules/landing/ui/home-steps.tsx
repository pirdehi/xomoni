// The home page's second section (#577, the redesign of 2026-12-05), *How it works*, painted as the hero is (ADR-0053,
// ADR-0056): the hero's sky carried on below it, the near clouds the hero's bottom edge no longer cuts hanging over its
// top, and the four steps of the founder's story on glass cards (the brand book, the content strategy, the publishing
// rhythm and the digital footprint), then where they lead. On a wide screen the cards climb towards the light, as the
// stairs did; on a phone they stand down a dotted path, the stairs turned into a trail. No door and no stairs: those
// are the hero's. A server component with no client code: its sky is static markup drawn from the seeded geometry of
// `domain/steps-scene.ts`, and nothing in it moves.
import type { ReactNode } from 'react';
import { SERVICE_STATUS_LABEL, SERVICE_STEPS, STEPS_GOAL, type ServiceStep, partText, statusOf } from '../domain/home';
import { STEPS_CANVAS, stepsScene } from '../domain/steps-scene';
import { HERO_FONT_CLASSES } from './hero-fonts';
import { CloudLayer, PaintFilters } from './hero-scene';
import css from './home-steps.module.css';

/** The section's clouds, computed once per server process: they are the same every time. */
const SKY = stepsScene();

/** The h2's id, which names the section. */
const TITLE_ID = 'how-title';

/** The section's heading, as screen readers and the tests read it: the italic part is only a look. */
export const STEPS_TITLE = 'From who you are to what the world sees.';

/** The line under the heading. */
export const STEPS_INTRO =
  'Everyone leaves traces online. Xomoni helps you make yours say something true: first your brand book, then a content strategy, then a rhythm for what to share and when, while you tend what you have already left behind.';

/**
 * The ink lines of each emblem, on a 32-unit square: an open book, three pillars joined, the sun's arc over the
 * horizon, two footprints, and a star for where the steps lead.
 */
const EMBLEMS: Readonly<Record<ServiceStep['id'] | 'goal', ReactNode>> = {
  'brand-book': (
    <>
      <path d="M16 9.5c-2.8-2-6.4-2.6-10-2v15.6c3.6-.6 7.2 0 10 2 2.8-2 6.4-2.6 10-2V7.5c-3.6-.6-7.2 0-10 2z" />
      <path d="M16 9.5v15.6M9.4 12.4c1.6 0 3 .3 4.2.9M9.4 16.2c1.6 0 3 .3 4.2.9" />
    </>
  ),
  strategy: (
    <>
      <circle cx="8" cy="22" r="3.2" />
      <circle cx="24" cy="22" r="3.2" />
      <circle cx="16" cy="8.5" r="3.2" />
      <path d="M10 19.4l4.2-8.2M22 19.4l-4.2-8.2M11.4 22h9.2" />
    </>
  ),
  rhythm: (
    <>
      <path d="M4 23a12 12 0 0 1 24 0" strokeDasharray="0.1 3" />
      <circle cx="16" cy="11" r="3.4" />
      <path d="M4 26.5h24" />
    </>
  ),
  footprint: (
    <>
      <path d="M10.5 6.5c2 0 3 2.4 3 5s-1.2 4.4-3 4.4-3-1.8-3-4.4 1-5 3-5zM10.7 19.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z" />
      <path
        d="M21.5 9.5c2 0 3 2.4 3 5s-1.2 4.4-3 4.4-3-1.8-3-4.4 1-5 3-5zM21.3 22.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z"
        opacity="0.55"
      />
    </>
  ),
  goal: <path d="M16 5l3 7.6 8 .6-6.1 5.1 2 7.9L16 21.9l-6.9 4.3 2-7.9L5 13.2l8-.6z" />,
};

/** A step's emblem: its ink lines in a medallion lit like the hero's doorway. */
function Emblem({ id }: { id: ServiceStep['id'] | 'goal' }) {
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
        {EMBLEMS[id]}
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
 * stands, the brand book and the strategy in it *Available now* with the switch on and *Opening soon* while it is off,
 * the rhythm *Coming next* either way with its coach's own line, and the footprint *Available on X today*; then where
 * the steps lead, with no status. Each step's card links to its chapter below. `#how` is its address; `#brand`, an
 * older one, is kept at its top.
 */
export function HomeSteps({ brandBook }: { brandBook: boolean }) {
  return (
    <section id="how" className={`${css.steps} ${HERO_FONT_CLASSES}`} aria-labelledby={TITLE_ID}>
      <span id="brand" className={css.anchor} />
      <div className={css.sky} aria-hidden>
        <StepsSky />
      </div>
      <div className={css.inner}>
        <p className={css.eyebrow}>How Xomoni works</p>
        <h2 id={TITLE_ID} className={css.title}>
          From who you are <em>to what the world sees.</em>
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
                <div className={css.cardBody}>
                  <p className={css.number}>Step {i + 1}</p>
                  <h3 className={css.cardTitle}>
                    <a href={`#${step.id}`} className={css.cardLink}>
                      {step.title}
                    </a>
                  </h3>
                  <p className={css.cardText}>{step.body}</p>
                  {step.part && (
                    <p className={css.part} data-status={statusOf(step.part.opens, brandBook)}>
                      {partText(step.part, brandBook)}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
          <li className={`${css.card} ${css.goal}`} data-step="goal">
            <div className={css.cardHead}>
              <Emblem id="goal" />
            </div>
            <div className={css.cardBody}>
              <p className={css.number}>Where it leads</p>
              <h3 className={css.cardTitle}>
                <a href="#values" className={css.cardLink}>
                  {STEPS_GOAL.title}
                </a>
              </h3>
              <p className={css.cardText}>{STEPS_GOAL.body}</p>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}
