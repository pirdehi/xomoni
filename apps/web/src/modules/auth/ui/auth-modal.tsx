'use client';
// The sign-in window as a dialog over the page a visitor is on (#605, ADR-0059). Next.js shows it in the root layout's
// `@auth` slot when a link on the site leads to `/login` or `/signup` (an intercepting route): the page stays behind
// it, and the address is the window's own. Fluent's `Dialog` keeps focus inside, closes on Escape and on a click
// beside the window, hides the page from assistive technology and stops it scrolling. Closing goes back in the
// history, to the page as it was; so does the browser's own Back.
import { Dialog, DialogSurface, makeStyles } from '@fluentui/react-components';
import { Dismiss20Regular } from '@fluentui/react-icons';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { ROUTES } from '../domain/routes';
import { authWindowTitleId } from './auth-window';

/** The painting's ink, for the close button: the same in light and dark (ADR-0053). */
const INK = '#10302a';

const useStyles = makeStyles({
  // The window paints itself: the surface only places it, in the middle of the screen with a gutter around it.
  surface: {
    width: 'calc(100% - 32px)',
    maxWidth: '920px',
    maxHeight: 'none',
    padding: 0,
    border: 'none',
    borderRadius: '28px',
    backgroundColor: 'transparent',
    boxShadow: 'none',
    overflowY: 'visible',
    '@media (max-width: 759px)': { width: 'calc(100% - 24px)', maxWidth: '480px', borderRadius: '24px' },
    '@media (max-height: 359px)': { padding: 0, border: 'none', overflowY: 'visible' },
  },
  // A veil of evening sky over the page, which shows through it, out of focus.
  backdrop: {
    backgroundColor: 'rgba(18, 30, 78, 0.52)',
    backdropFilter: 'blur(7px) saturate(1.1)',
  },
  close: {
    position: 'absolute',
    top: '24px',
    right: '24px',
    zIndex: 2,
    display: 'grid',
    placeItems: 'center',
    width: '36px',
    height: '36px',
    padding: 0,
    border: '1px solid rgba(16, 48, 42, 0.22)',
    borderRadius: '50%',
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    color: INK,
    cursor: 'pointer',
    ':hover': { backgroundColor: '#ffffff', border: '1px solid rgba(16, 48, 42, 0.5)' },
    ':focus-visible': { outline: `3px solid ${INK}`, outlineOffset: '2px' },
    '@media (max-width: 759px)': { top: '12px', right: '12px', backgroundColor: 'rgba(255, 255, 255, 0.8)' },
  },
});

/** Whether `pathname` is one of the window's own addresses. */
function isWindowPath(pathname: string | null): boolean {
  return pathname === ROUTES.signIn || pathname === ROUTES.signUp;
}

/** Whether a part of the page is in view, as something to subscribe to. */
interface View {
  get: () => boolean;
  set: (inView: boolean) => void;
  subscribe: (onChange: () => void) => () => void;
}

function createView(): View {
  let inView = true;
  const listeners = new Set<() => void>();
  return {
    get: () => inView,
    set(next) {
      if (next === inView) return;
      inView = next;
      for (const listener of listeners) listener();
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
}

/**
 * Whether this part of the page is in view, rather than kept by Next.js, hidden, after the visitor moved on (its
 * `Activity`, `preserving-ui-state.md`): a layout effect is undone when its tree is hidden and run again when it is
 * shown, and each tells the view, which the component reads as it would any outside state.
 */
function useInView(): boolean {
  const [view] = useState(createView);
  useLayoutEffect(() => {
    view.set(true);
    return () => view.set(false);
  }, [view]);
  return useSyncExternalStore(view.subscribe, view.get, () => true);
}

/**
 * The dialog around a sign-in window (`children`, an `AuthWindow` placed in the `dialog`), named by the window's
 * title. It is in the document only while it is in view at `/login` or `/signup`:
 *
 * - The layout's slot keeps what it last showed when the site moves on to an address the slot has no route for (after
 *   a sign-in, or by *Forgot password?*), and the window must not stay over that page.
 * - Next.js keeps a route a visitor left in the document, hidden. A hidden window would keep what was typed in it, and
 *   its ids would be there twice once the other window opens: the dialog would take the hidden title's name and the
 *   door its hidden paint, which draws nothing.
 *
 * When it goes, focus returns to what opened it, such as the header's *Sign in*.
 */
export function AuthModal({ children }: { children: ReactNode }) {
  const s = useStyles();
  const router = useRouter();
  const inView = useInView();
  const open = isWindowPath(usePathname()) && inView;
  // Read once, on the first render: the dialog moves focus into itself as soon as it is in the page.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useEffect(() => {
    if (!open) return;
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [open, opener]);
  if (!open) return null;
  const close = () => router.back();

  return (
    <Dialog
      open
      onOpenChange={(_, data) => {
        if (!data.open) close();
      }}
    >
      <DialogSurface
        className={s.surface}
        backdrop={{ className: s.backdrop }}
        aria-labelledby={authWindowTitleId('dialog')}
        data-auth-modal=""
      >
        {children}
        <button type="button" className={s.close} aria-label="Close" onClick={close}>
          <Dismiss20Regular aria-hidden />
        </button>
      </DialogSurface>
    </Dialog>
  );
}
