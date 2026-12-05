// A sign-in page painted as the home page is (ADR-0058): the hero's own sky, door, stairs and traveller behind it
// (`modules/landing/ui/hero-scene.tsx`), its fonts and ink for the words, and the form on a glass card, as the hero's
// words are on a phone. The door is where the visitor is going. A server component: the scene is static markup, and
// nothing in it moves here (the hero's motion starts only under its own `data-motion`), so no pause control is needed.
// Only the logo, the theme and the form run in the browser.
import type { ReactNode } from 'react';
import { HERO_FONT_CLASSES } from '@/modules/landing/ui/hero-fonts';
import { HeroScene } from '@/modules/landing/ui/hero-scene';
import { PaintedTheme } from '@/shared/ui/painted-theme';
import { Logo } from '@/shared/ui/site-chrome';
import css from './sky-auth.module.css';

/** The squiggle under the title's last word, as under the hero's first question. */
function Squiggle() {
  return (
    <svg className={css.squiggle} viewBox="0 0 400 22" preserveAspectRatio="none" focusable="false" aria-hidden>
      <path
        d="M6 12 C 40 2, 70 22, 104 12 S 168 2, 202 12 S 266 22, 300 12 S 364 2, 394 12"
        fill="none"
        stroke="#e8622c"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The painted frame of a sign-in page: the logo, a small line over the title (`eyebrow`), the page's h1 with its last
 * word in the hero's italic over a squiggle, and a glass card holding `description`, the form (`children`) and an
 * optional last line (`footer`). The h1's text is `title` exactly: the italic is only a look. Inside the card, Fluent
 * is on the painted theme in light and dark alike. The scene is decoration, hidden from assistive technology.
 */
export function SkyAuth({
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const cut = title.lastIndexOf(' ');
  return (
    <main className={`${css.page} ${HERO_FONT_CLASSES}`} data-sky-auth="">
      <div className={css.sceneBox} aria-hidden>
        <HeroScene />
      </div>
      <div className={css.bar}>
        <Logo className={css.logo} />
      </div>
      <div className={css.copy}>
        <p className={css.eyebrow}>{eyebrow}</p>
        <h1 className={css.title}>
          {cut < 0 ? (
            title
          ) : (
            <>
              {title.slice(0, cut + 1)}
              <span className={css.accent}>
                <em>{title.slice(cut + 1)}</em>
                <Squiggle />
              </span>
            </>
          )}
        </h1>
        <div className={css.card}>
          <PaintedTheme>
            {description && <p className={css.lead}>{description}</p>}
            {children}
            {footer && <p className={css.footer}>{footer}</p>}
          </PaintedTheme>
        </div>
      </div>
    </main>
  );
}
