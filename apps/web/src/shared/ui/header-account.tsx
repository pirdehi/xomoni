'use client';
// The header's account corner on every page, in Sky material (#687, ADR-0064): *Sign in* and *Create your account*
// for visitors, and for a sign-in that still owes its code (#610); *Dashboard* and the account menu for signed-in
// people, who are never offered an account they already have (#686). On a phone the corner is one button: *Create
// account*, or the person's avatar; the rest is in the phone's menu.
import { getInitials } from '@fluentui/react-avatar';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useRef } from 'react';
import { useBrandBookOn } from './brand-book-switch';
import { HeaderMenu, MenuAction, MenuLink, MenuSeparator } from './header-menu';
import css from './site-chrome.module.css';
import { SkyIcon } from './sky-icon';
import { type SessionPerson, useSession } from './use-session';

/**
 * The site's own paths this corner links to; the auth module owns them (`modules/auth/domain/routes.ts`), and the
 * brand module the brand book's (`modules/brand/domain/routes.ts`).
 */
export const ACCOUNT_PATHS = {
  signIn: '/login',
  signUp: '/signup',
  dashboard: '/dashboard',
  /**
   * Home for a signed-in person: the landing, marked as a sign-in, which decides on the server (#565). With the brand
   * book on for them, that is Your journey, where they see which stop they are at; otherwise the dashboard. A route
   * handler's redirect, so it is followed as a new page (a plain link), never prefetched.
   */
  home: '/auth/landing?from=sign-in',
  /** Your journey, the brand book's home (`modules/brand`'s `BRAND_ROUTES.root`). */
  journey: '/brand',
  account: '/account',
  brandBook: '/brand/book',
  signOut: '/auth/signout',
} as const;

/**
 * How the header around the corner looks: `sky` over the home page's painting at its top, `paper` on the paper bar.
 * On the sky the buttons are paper (on-sky); on paper, *Create your account* is the primary night button with the
 * half sun and *Dashboard* the secondary.
 */
export type HeaderLook = 'sky' | 'paper';

/** The half sun before the one main action's words (`sun-mark`, #645): decoration, its words say what it does. */
export function SunMark({ size = 18 }: { size?: number }) {
  return (
    <span className={css.sun} aria-hidden="true">
      <SkyIcon name="sun-mark" size={size} />
    </span>
  );
}

/** The initials a person's avatar shows: the display name's, else the email's (Fluent's own rule, as the dashboard's). */
export function initialsOf(person: SessionPerson): string {
  return getInitials(person.name || person.email, false);
}

/** A person's avatar: their initials on noon, the account's hour; a person icon when there are none. Decorative. */
export function Avatar({ initials }: { initials: string }) {
  return (
    <span className={`${css.avatar} sky-grain`} aria-hidden="true">
      <span>{initials || <SkyIcon name="user" size={18} />}</span>
    </span>
  );
}

/**
 * The way to make an account: *Create your account* on the sky as the paper on-sky button, with no sun (the hero's
 * own button has it); on the paper bar the primary night button with the half sun. `small` is the phone's.
 */
function SignUpLink({
  look,
  href,
  small = false,
  className = '',
  children,
}: {
  look: HeaderLook;
  href: string;
  small?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const appearance = look === 'sky' ? 'on-sky' : 'primary';
  return (
    <Link
      href={href}
      className={`${css.button} ${look === 'sky' ? css.onSky : css.primary} ${small ? css.small : ''} ${className}`}
      data-appearance={appearance}
    >
      {look === 'paper' && <SunMark size={small ? 14 : 18} />}
      {children}
    </Link>
  );
}

/**
 * The account corner. For a visitor: *Sign in*, a quiet link, and *Create your account* (`signUpHref`, `/signup` by
 * default) on a computer, *Create account* alone on a phone. For a signed-in person: *Dashboard* (home, decided on the
 * server: Your journey with the brand book on, #736; never on the dashboard or the journey itself) and the account menu
 * on a computer, their avatar, leading to their account's settings, on a phone; never
 * *Sign in* or *Create your account*. While the session is read, a placeholder holds the space and nothing is offered,
 * so neither flashes. The session comes from this browser's cookie (`useSession`), so it only decides what is shown.
 *
 * Until the code from the account's authenticator app is entered, the person is a visitor here (#610): *Sign in* then
 * leads to the code, since the proxy sends a session that owes one there.
 */
export function HeaderAccount({
  look = 'paper',
  signUpHref = ACCOUNT_PATHS.signUp,
}: { look?: HeaderLook; signUpHref?: string } = {}) {
  const pathname = usePathname();
  const person = useSession();

  if (person === undefined) return <span className={css.accountLoading} aria-hidden data-testid="account-loading" />;
  if (person === null) {
    return (
      <span className={css.corner}>
        <Link href={ACCOUNT_PATHS.signIn} className={css.quiet} data-appearance="quiet">
          Sign in
        </Link>
        <SignUpLink look={look} href={signUpHref} className={css.wideOnly}>
          Create your account
        </SignUpLink>
        <SignUpLink look={look} href={signUpHref} small className={`${css.phoneOnly} ${css.phoneCta}`}>
          Create account
        </SignUpLink>
      </span>
    );
  }
  const initials = initialsOf(person);
  const name = person.email || 'your account';
  return (
    <span className={css.corner}>
      {pathname !== ACCOUNT_PATHS.dashboard && pathname !== ACCOUNT_PATHS.journey && (
        // Home, decided on the server: Your journey with the brand book on, else the dashboard (a plain link, as it is
        // a redirect).
        <a
          href={ACCOUNT_PATHS.home}
          className={`${css.button} ${look === 'sky' ? css.onSky : css.secondary} ${css.wideOnly}`}
          data-appearance={look === 'sky' ? 'on-sky' : 'secondary'}
        >
          Dashboard
        </a>
      )}
      <span className={css.wideOnly}>
        <AccountMenu person={person} initials={initials} />
      </span>
      <Link
        href={ACCOUNT_PATHS.account}
        className={`${css.avatarLink} ${css.phoneOnly}`}
        // The initials it shows are in its name too, so speech input can say them (WCAG 2.5.3, #342).
        aria-label={`Account settings for ${name}${initials ? `, ${initials}` : ''}`}
      >
        <Avatar initials={initials} />
      </Link>
    </span>
  );
}

/**
 * The menu of a signed-in person, opened by their avatar: who they are, then the dashboard, their brand book (only
 * while its pages are shown to everyone, `BRAND_BOOK=on`), the settings and *Sign out*. Its button's name carries the
 * initials it shows, as a word of its own (WCAG 2.5.3, #342). Signing out posts the form the server expects, from this
 * page (Origin checked).
 */
function AccountMenu({ person, initials }: { person: SessionPerson; initials: string }) {
  const signOut = useRef<HTMLFormElement>(null);
  const brandBook = useBrandBookOn();
  const name = person.email || 'your account';
  return (
    <>
      <HeaderMenu
        label={<Avatar initials={initials} />}
        buttonName={`Account menu for ${name}${initials ? `, ${initials}` : ''}`}
        buttonClassName={css.accountButton}
        menuName="Your account"
        panelClassName={css.accountPanel}
        head={
          <div className={css.who}>
            <Avatar initials={initials} />
            <div className={css.whoText}>
              <span className={css.srOnly}>Signed in as </span>
              {person.name || name}
              {person.name && person.email && <small>{person.email}</small>}
            </div>
          </div>
        }
      >
        <MenuSeparator />
        <MenuLink href={ACCOUNT_PATHS.home} reload className={`${css.row} ${css.accountRow}`}>
          <SkyIcon name="home" size={20} />
          Dashboard
        </MenuLink>
        {brandBook && (
          <MenuLink href={ACCOUNT_PATHS.brandBook} className={`${css.row} ${css.accountRow}`}>
            <SkyIcon name="book" size={20} />
            Your brand book
          </MenuLink>
        )}
        <MenuLink href={ACCOUNT_PATHS.account} className={`${css.row} ${css.accountRow}`}>
          <SkyIcon name="settings" size={20} />
          Settings
        </MenuLink>
        <MenuSeparator />
        <MenuAction onSelect={() => signOut.current?.requestSubmit()} className={`${css.row} ${css.accountRow}`}>
          <SkyIcon name="sign-out" size={20} />
          Sign out
        </MenuAction>
      </HeaderMenu>
      <form ref={signOut} action={ACCOUNT_PATHS.signOut} method="post" hidden aria-hidden>
        <button type="submit" tabIndex={-1}>
          Sign out
        </button>
      </form>
    </>
  );
}
