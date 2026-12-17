'use client';
// The phone's menu in Sky material (#687, ADR-0064; #242 and #345 before): below 960 px the header's links fold into
// one button, which opens a paper drawer from the right over the night scrim. It is a modal dialog: focus moves to
// *Close* and stays inside, and Escape, *Close* or a tap on the scrim closes it and gives focus back to the button.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ACCOUNT_PATHS, Avatar, SunMark, initialsOf } from './header-account';
import css from './site-chrome.module.css';
import { MAIN_LINKS, SERVICE_MENU, currentSection, hourStyle } from './site-nav';
import { SkyIcon } from './sky-icon';
import { useSession } from './use-session';

/** From this width the header shows its links, and the phone's menu closes (#345). */
export const WIDE_SCREEN = '(min-width: 960px)';

/** What can take focus in the drawer, in order, for keeping Tab inside it. */
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The phone's menu button and its drawer. The drawer holds, signed in, who the person is; then the services with
 * their hours' discs, How it works, Pricing and Resources (the page the person is on carries the sun dot), *Sign out*
 * for a signed-in person, and at the thumb the one action: *Create your account* and *Sign in* for a visitor,
 * *Dashboard* for a signed-in person. `logo` is the logotype the drawer shows at its top; `onOpenChange` tells the
 * header, which then rises above the page. A screen made wide enough for the header's links (a phone turned on its
 * side, #345) or a link followed closes it. Each page renders its own header, so the next page opens with it closed.
 */
export function PhoneMenu({
  signUpHref = ACCOUNT_PATHS.signUp,
  logo,
  onOpenChange,
}: {
  signUpHref?: string;
  logo: ReactNode;
  onOpenChange: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const person = useSession();
  const id = useId();
  const drawerId = `${id}-drawer`;
  const current = currentSection(pathname);

  const change = (next: boolean, returnFocus = false) => {
    setOpen(next);
    onOpenChange(next);
    if (!next && returnFocus) button.current?.focus();
  };

  // The screen turned wide: the button is hidden, so the drawer goes with it.
  useEffect(() => {
    const wide = window.matchMedia(WIDE_SCREEN);
    const onWide = () => {
      if (wide.matches) {
        setOpen(false);
        onOpenChange(false);
      }
    };
    wide.addEventListener('change', onWide);
    return () => wide.removeEventListener('change', onWide);
  }, [onOpenChange]);

  // While open: focus on Close, and the page behind it doesn't scroll.
  useEffect(() => {
    if (!open) return;
    close.current?.focus();
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = before;
    };
  }, [open]);

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      change(false, true);
      return;
    }
    if (event.key !== 'Tab') return;
    const items = Array.from(drawer.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = items[0];
    const last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  const followed = () => change(false);
  // A link to a section of the home page (How it works) is a plain link, as before #687: chosen again at /#how,
  // scrolled away from it, the browser brings the section back with no new history entry, which next/link doesn't.
  const plain = (href: string, label: string, isCurrent = false) => (
    <li>
      {href.includes('#') ? (
        <a href={href} className={css.plain} onClick={followed}>
          {label}
        </a>
      ) : (
        <Link href={href} className={css.plain} aria-current={isCurrent ? 'page' : undefined} onClick={followed}>
          {label}
        </Link>
      )}
    </li>
  );

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${css.iconButton} ${css.menuButton}`}
        aria-label="Menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? drawerId : undefined}
        onClick={() => change(!open)}
      >
        <SkyIcon name="menu" size={22} />
      </button>
      {open && (
        <>
          <div className={css.scrim} aria-hidden="true" data-testid="menu-scrim" onClick={() => change(false, true)} />
          <div
            ref={drawer}
            id={drawerId}
            className={css.drawer}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            onKeyDown={onKey}
          >
            <div className={css.drawerHead}>
              {logo}
              <button
                ref={close}
                type="button"
                className={css.iconButton}
                aria-label="Close menu"
                onClick={() => change(false, true)}
              >
                <SkyIcon name="close" size={22} />
              </button>
            </div>
            {person && (
              <div className={css.me}>
                <Avatar initials={initialsOf(person)} />
                <div>
                  <span className={css.srOnly}>Signed in as </span>
                  {person.name || person.email || 'your account'}
                  {person.name && person.email && <small>{person.email}</small>}
                </div>
              </div>
            )}
            <div>
              <p className={css.caption} id={`${id}-services`}>
                {SERVICE_MENU.label}
              </p>
              <ul className={css.drawerList} aria-labelledby={`${id}-services`}>
                {SERVICE_MENU.items.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={css.row}
                      style={hourStyle(item.hour) as CSSProperties}
                      aria-current={pathname === item.href ? 'page' : undefined}
                      onClick={followed}
                    >
                      <span className={`${css.disc} sky-grain`} aria-hidden="true">
                        <SkyIcon name={item.icon} size={17} />
                      </span>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className={css.drawerRule} />
              <ul className={css.drawerList}>
                {plain(MAIN_LINKS.how.href, MAIN_LINKS.how.label)}
                {plain(MAIN_LINKS.pricing.href, MAIN_LINKS.pricing.label, current === 'pricing')}
                {plain(MAIN_LINKS.resources.href, MAIN_LINKS.resources.label, current === 'resources')}
              </ul>
            </div>
            {person && (
              <form action={ACCOUNT_PATHS.signOut} method="post">
                <button type="submit" className={`${css.plain} ${css.signOut}`}>
                  <SkyIcon name="sign-out" size={18} />
                  Sign out
                </button>
              </form>
            )}
            <div className={css.drawerFoot}>
              {person === null && (
                <>
                  <Link
                    href={signUpHref}
                    className={`${css.button} ${css.primary} ${css.big}`}
                    data-appearance="primary"
                    onClick={followed}
                  >
                    <SunMark />
                    Create your account
                  </Link>
                  <Link
                    href={ACCOUNT_PATHS.signIn}
                    className={`${css.button} ${css.secondary} ${css.big}`}
                    data-appearance="secondary"
                    onClick={followed}
                  >
                    Sign in
                  </Link>
                </>
              )}
              {person && (
                // Home, decided on the server (Your journey with the brand book on): a plain link, as it redirects.
                <a
                  href={ACCOUNT_PATHS.home}
                  className={`${css.button} ${css.primary} ${css.big}`}
                  data-appearance="primary"
                  onClick={followed}
                >
                  <SunMark />
                  Dashboard
                </a>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
