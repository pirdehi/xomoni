// The home page's first section (#571), *the threshold scene*: on the right, stairs rise to a door standing in the sky,
// with a traveller climbing them; on the left, the four questions every personal brand begins with take turns, then
// what Xomoni does about them and the calls to action; along the bottom, the four questions in a row, the current one
// marked. On a phone (the redesign of 2026-12-05) the question comes first, then the scene, then the words and the calls
// to action on a glass card, then the four questions two by two, so the door and the traveller are on the first
// screen. A server component: the scene and the words are static markup, and only the question cycle and the pause
// control run in the browser (`hero-motion.tsx`). Styled by its own CSS Module, a painting with its own colours in
// light and dark alike (ADR-0053).
//
// The page's one h1 is here. Sighted readers see the questions take turns in it; its text for screen readers and
// search engines is the four questions, once, in order, and the moving letters are hidden from them.
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { BRAND_BOOK_SECTION_COUNT } from '@/modules/brand/ui/facts';
import { HERO_EYEBROW, HERO_QUESTIONS, HERO_QUESTIONS_TEXT, QUESTION_PERIOD, heroLead } from '../domain/hero';
import { type Action, heroActions } from './actions';
import { HERO_FONT_CLASSES } from './hero-fonts';
import { HeroMotion, MotionToggle, QuestionCycle } from './hero-motion';
import { HeroScene } from './hero-scene';
import css from './home-hero.module.css';

/** The h1's id, which names the hero's section. */
const TITLE_ID = 'hero-title';

/** An arrow in the calls to action's round end: across for the way in, down for *See how it works*. */
function Arrow({ down }: { down: boolean }) {
  return (
    <span className={css.arrow} aria-hidden>
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        <path d={down ? 'M8 3v10M4 9l4 4 4-4' : 'M3 8h10M9 4l4 4-4 4'} />
      </svg>
    </span>
  );
}

/** A call to action as a pill: a site page through next/link, the page's own section as a plain link. */
function HeroLink({ action, appearance }: { action: Action; appearance: 'primary' | 'secondary' }) {
  const className = `${css.button} ${appearance === 'primary' ? css.primary : css.secondary}`;
  const content = (
    <>
      {action.label}
      <Arrow down={action.href.startsWith('#')} />
    </>
  );
  return action.href.startsWith('/') ? (
    <Link href={action.href} className={className} data-appearance={appearance} data-dock-hide="">
      {content}
    </Link>
  ) : (
    <a href={action.href} className={className} data-appearance={appearance} data-dock-hide="">
      {content}
    </a>
  );
}

/**
 * The hero, for the brand book's switch (`BRAND_BOOK`, read on the server, #548). On: *Get your brand book* and that
 * Xomoni helps you answer the questions, its line counting the tests as the five tests' switch says (`fiveTests`,
 * #680). Off: *Create your account*, that its brand book *will* help, and the line that it opens soon. *See how it
 * works* either way.
 */
export function HomeHero({ brandBook, fiveTests = false }: { brandBook: boolean; fiveTests?: boolean }) {
  const { primary, secondary, note } = heroActions(brandBook, fiveTests);
  return (
    <HeroMotion
      className={`${css.hero} ${HERO_FONT_CLASSES}`}
      style={{ '--period': `${QUESTION_PERIOD}ms` } as CSSProperties}
      labelledBy={TITLE_ID}
    >
      {/* First, so the keyboard reaches it before the moving words. */}
      <MotionToggle />
      <div className={css.sceneBox} aria-hidden>
        <HeroScene />
      </div>
      <div className={css.copy}>
        <p className={css.eyebrow}>{HERO_EYEBROW}</p>
        <h1 id={TITLE_ID} className={css.title}>
          <span className={css.srOnly}>{HERO_QUESTIONS_TEXT}</span>
          <QuestionCycle />
        </h1>
        {/* On a phone, a glass card under the scene; on a wide screen, simply the words under the question. */}
        <div className={css.card}>
          <p className={css.lead}>{heroLead(brandBook, BRAND_BOOK_SECTION_COUNT)}</p>
          <div className={css.actions}>
            <HeroLink action={primary} appearance="primary" />
            <HeroLink action={secondary} appearance="secondary" />
          </div>
          <p className={css.note}>{note}</p>
        </div>
      </div>
      <ol className={css.index} aria-hidden>
        {HERO_QUESTIONS.map((q, i) => (
          <li key={q.id} className={css.item} data-question={q.id}>
            <span className={css.marker} />
            <span className={css.number}>{String(i + 1).padStart(2, '0')}</span>
            <span className={css.itemQuestion}>{q.text}</span>
            <span className={css.caption}>{q.caption}</span>
          </li>
        ))}
      </ol>
    </HeroMotion>
  );
}
