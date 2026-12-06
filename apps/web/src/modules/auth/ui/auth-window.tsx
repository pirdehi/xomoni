// The sign-in window (#605, ADR-0059): a small window of the home page's painting that holds a sign-in or a sign-up.
// On the left, a piece of the hero's sky with its lit door at the top of its stairs and the title in the hero's serif;
// on the right, the form on glass. It opens over the page a visitor is on (`auth-modal.tsx`), and stands on a page of
// its own when `/login` or `/signup` is opened directly (`AuthWindowPage`). The code and an emailed link's page, opened
// directly, stand in a dialog over the hero's painting instead (`AuthDialogPage`, #608). Server components: the door is
// static markup and nothing in it moves; only the theme, the logo, the close button and the form run in the browser.
import type { ReactNode } from 'react';
import { DoorVignette } from '@/modules/landing/ui/door-vignette';
import { HERO_FONT_CLASSES } from '@/modules/landing/ui/hero-fonts';
import { HeroScene } from '@/modules/landing/ui/hero-scene';
import { PaintedTheme } from '@/shared/ui/painted-theme';
import { Logo } from '@/shared/ui/site-chrome';
import { ROUTES } from '../domain/routes';
import { AuthDialogClose } from './auth-dialog-close';
import css from './auth-window.module.css';
import { PaintedTitle } from './painted-title';

/**
 * Where a window is: on a page of its own, in the dialog over another page, or in a dialog over the hero's painting
 * when its address is opened directly (#608).
 */
export type AuthWindowPlace = 'page' | 'dialog' | 'painting';

/**
 * The id of a window's title, by which its dialog names itself (`auth-modal.tsx`, `AuthDialogPage`). Each place has its
 * own, as each has its own ids for the door's paint: Next.js keeps a page a visitor left in the document, hidden, so a
 * sign-in page and a window over the home page can be there at once, and an id must still find the one in view.
 */
export function authWindowTitleId(place: AuthWindowPlace): string {
  return `auth-${place}-title`;
}

/**
 * The window: `eyebrow` and `title` over the sky beside the door, and a glass card holding `description` and the form
 * (`children`). The title's text is `title` exactly, its last word in the hero's italic. `place` says where it is. On
 * a page of its own (the default) the title is the page's `h1`. In the dialog over another page, which has its own
 * `h1`, it is an `h2`. Over the painting it is the page's `h1` again: the painting is decoration. In either dialog the
 * window is never taller than the screen: it scrolls inside itself. Inside the card, Fluent is on the painted theme in
 * light and dark alike. The door is decoration, hidden from assistive technology.
 */
export function AuthWindow({
  eyebrow,
  title,
  description,
  place = 'page',
  children,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  place?: AuthWindowPlace;
  children: ReactNode;
}) {
  const Heading = place === 'dialog' ? 'h2' : 'h1';
  return (
    <div className={`${css.window} ${place === 'page' ? '' : css.fit} ${HERO_FONT_CLASSES}`} data-auth-window={place}>
      <div className={css.art}>
        <DoorVignette paint={`${place}-door`} className={css.door} />
        <p className={css.eyebrow}>{eyebrow}</p>
        <Heading id={authWindowTitleId(place)} className={css.title}>
          <PaintedTitle title={title} />
        </Heading>
      </div>
      <div className={css.side}>
        <div className={css.card}>
          <PaintedTheme>
            <div className={css.content}>
              {description && <p className={css.lead}>{description}</p>}
              {children}
            </div>
          </PaintedTheme>
        </div>
      </div>
    </div>
  );
}

/** A quiet, centred line in the window's card, under the form: the way to the other window. */
export function AuthWindowNote({ children }: { children: ReactNode }) {
  return <p className={css.note}>{children}</p>;
}

/**
 * The page a window stands on when its address is opened directly (a link in an email, a redirect from a private
 * page, a reload): the page's `main`, a pale morning sky with the logo in the hero's ink and the window in its middle.
 */
export function AuthWindowPage({ children }: { children: ReactNode }) {
  return (
    <main className={`${css.page} ${HERO_FONT_CLASSES}`} data-auth-page="">
      <div className={css.bar}>
        <Logo className={css.logo} />
      </div>
      <div className={css.stage}>{children}</div>
    </main>
  );
}

/**
 * The page a window stands on when an address that otherwise opens over a page is opened directly, and the address an
 * emailed link opens (#608): the window (`children`, an `AuthWindow` placed on the `painting`) in a dialog over the
 * home page's hero, its sky, door, stairs and traveller, under the veil the window over a page has. The dialog is the
 * page's whole content, named by the window's title, and rendered on the server, so it is there before any script runs.
 * Its close button and Escape go to the home page. The painting has its own ids (`painting`), so it never shares one
 * with the home page's hero, which Next.js may keep in the same document.
 */
export function AuthDialogPage({ children }: { children: ReactNode }) {
  return (
    <main className={`${css.dialogPage} ${HERO_FONT_CLASSES}`} data-auth-dialog-page="">
      <div className={css.painting} aria-hidden>
        <HeroScene paint="painting" />
      </div>
      <div className={css.dialogStage}>
        <div role="dialog" aria-modal="true" aria-labelledby={authWindowTitleId('painting')} className={css.dialogBox}>
          {children}
          <AuthDialogClose href={ROUTES.home} />
        </div>
      </div>
    </main>
  );
}
