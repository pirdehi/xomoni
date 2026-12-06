'use client';
// The sign-in window as a dialog over the page a visitor is on (#605, #606, #608, ADR-0059). Next.js shows it in the
// root layout's `@auth` slot when the client router goes to `/login`, `/signup`, `/forgot-password` or the code page,
// `/login/two-factor` (an intercepting route): the page stays behind it, and the address is the window's own. Fluent's
// `Dialog` keeps focus inside, closes on Escape and on a click beside the window, hides the page from assistive
// technology and stops it scrolling. Closing goes back in the history, to the page as it was; so does the browser's own
// Back.
import { Dialog, DialogSurface, makeStyles } from '@fluentui/react-components';
import { Dismiss20Regular } from '@fluentui/react-icons';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { ROUTES } from '../domain/routes';
import { useCloseStyles } from './auth-dialog-close';
import { authWindowTitleId } from './auth-window';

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
});

/** The window's own addresses: the ones the `@auth` slot has a route for. */
const WINDOW_PATHS: readonly string[] = [ROUTES.signIn, ROUTES.signUp, ROUTES.forgotPassword, ROUTES.twoFactor];

/** Whether `pathname` is one of the window's own addresses. */
function isWindowPath(pathname: string | null): boolean {
  return pathname !== null && WINDOW_PATHS.includes(pathname);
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

/** The marker on the dialog's surface, by which the page's own elements are told from a window's. */
const MODAL = 'data-auth-modal';

/** `target` when it is an element of the page itself that can hold the focus: not the body, and not inside a window. */
function onPage(target: EventTarget | null): HTMLElement | null {
  const page = target instanceof HTMLElement && target !== document.body && !target.closest(`[${MODAL}]`);
  return page ? target : null;
}

/**
 * The last element of the page itself that had the focus: what opened the window that is open now, such as the header's
 * *Sign in*, and where focus goes back when it closes. Followed from the document, not read as a window opens: Next.js
 * keeps a window it showed before and shows it again, and one window can take another's place (*Create an account*,
 * *Forgot password?*), where the link pressed is inside the window that goes.
 */
let lastOnPage: HTMLElement | null = null;

if (typeof document !== 'undefined') {
  lastOnPage = onPage(document.activeElement);
  document.addEventListener('focusin', (event) => {
    lastOnPage = onPage(event.target) ?? lastOnPage;
  });
}

/** The windows in view now: more than one for a moment, while one takes another's place. */
const inViewNow = new Set<object>();

/**
 * The dialog around a sign-in window (`children`, an `AuthWindow` placed in the `dialog`), named by the window's
 * title. It is in the document only while it is in view at one of the slot's addresses (`/login`, `/signup`,
 * `/forgot-password`, `/login/two-factor`):
 *
 * - The layout's slot keeps what it last showed when the site moves on to an address the slot has no route for (after
 *   a sign-in, such as the code page or the person's own pages), and the window must not stay over that page.
 * - Next.js keeps a route a visitor left in the document, hidden. A hidden window would keep what was typed in it, and
 *   its ids would be there twice once the other window opens: the dialog would take the hidden title's name and the
 *   door its hidden paint, which draws nothing.
 *
 * When it goes, focus returns to what opened it, such as the header's *Sign in*: unless another window has taken its
 * place, which has the focus now and hands it back to the same link when it goes in turn.
 */
export function AuthModal({ children }: { children: ReactNode }) {
  const s = useStyles();
  const closeStyles = useCloseStyles();
  const router = useRouter();
  const inView = useInView();
  const open = isWindowPath(usePathname()) && inView;
  useLayoutEffect(() => {
    if (!open) return;
    const self = {};
    inViewNow.add(self);
    return () => {
      inViewNow.delete(self);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    return () => {
      // Another window has taken this one's place: it has the focus, and hands it back when it goes in turn.
      if (inViewNow.size > 0) return;
      if (lastOnPage?.isConnected) lastOnPage.focus();
    };
  }, [open]);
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
        {...{ [MODAL]: '' }}
      >
        {children}
        <button type="button" className={closeStyles.close} aria-label="Close" onClick={close}>
          <Dismiss20Regular aria-hidden />
        </button>
      </DialogSurface>
    </Dialog>
  );
}
