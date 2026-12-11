// A sign-in page painted as the home page is (ADR-0058): the hero's own sky, door, stairs and traveller behind it
// (`modules/landing/ui/hero-scene.tsx`), its fonts and ink for the words, and the form on a glass card, as the hero's
// words are on a phone. The door is where the visitor is going. The scene has its own ids (`sky-auth`), so it never
// shares one with the home page's hero, which Next.js may keep in the same document. A server component: the scene is
// static markup, and nothing in it moves here (the hero's motion starts only under its own `data-motion`), so no pause
// control is needed. Only the logo, the theme and the form run in the browser.
import type { ReactNode } from 'react';
import { HERO_FONT_CLASSES } from '@/modules/landing/ui/hero-fonts';
import { HeroScene } from '@/modules/landing/ui/hero-scene';
import { PaintedTheme } from '@/shared/ui/painted-theme';
import { Logo } from '@/shared/ui/site-chrome';
import { PaintedTitle } from './painted-title';
import css from './sky-auth.module.css';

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
  return (
    <main className={`${css.page} ${HERO_FONT_CLASSES}`} data-sky-auth="">
      <div className={css.sceneBox} aria-hidden>
        <HeroScene paint="sky-auth" />
      </div>
      <div className={css.bar}>
        <Logo className={css.logo} />
      </div>
      <div className={css.copy}>
        <p className={css.eyebrow}>{eyebrow}</p>
        <h1 className={css.title}>
          <PaintedTitle title={title} />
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
