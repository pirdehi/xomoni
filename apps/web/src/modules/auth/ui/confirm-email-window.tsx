// The window behind every link Xomoni emails (#606, #608): the sign-in window, worded for what the link does, around
// the one button that verifies it (`confirm-email-link.tsx`), in a dialog over the hero's painting (`AuthDialogPage`).
// A server component: only the button and the links run in the browser.
import { ROUTES } from '../domain/routes';
import { AuthLink } from './auth-parts';
import { AuthWindow, AuthWindowNote, type AuthWindowPlace } from './auth-window';
import { ConfirmEmailLink } from './confirm-email-link';

/** What the window says for a kind of email link. */
export interface ConfirmCopy {
  /** The small line over the title. */
  eyebrow: string;
  title: string;
  description: string;
  /** The button's words. */
  action: string;
}

const CONFIRM_ACCOUNT: ConfirmCopy = {
  eyebrow: 'Almost there',
  title: 'Confirm your email address',
  description: 'One more click and your Xomoni account is ready.',
  action: 'Confirm and continue',
};

/** The copy for each kind of link Supabase sends (its `type`). */
const COPY = {
  email: CONFIRM_ACCOUNT,
  signup: CONFIRM_ACCOUNT,
  recovery: {
    eyebrow: 'A new key',
    title: 'Reset your password',
    description: 'Continue to choose a new password for your Xomoni account.',
    action: 'Continue',
  },
  email_change: {
    eyebrow: 'A new address',
    title: 'Confirm the email change',
    description: 'Confirm this address for your Xomoni account.',
    action: 'Confirm',
  },
} satisfies Record<string, ConfirmCopy>;

/** Whether `type` is a kind of link this window has its own copy for. An own key only: `type` is a visitor's text. */
const isKnownType = (type: string | null): type is keyof typeof COPY => !!type && Object.hasOwn(COPY, type);

/** The copy for a link's `type`, or the account confirmation's for a type this window doesn't know. */
export function confirmCopy(type: string | null): ConfirmCopy {
  return isKnownType(type) ? COPY[type] : CONFIRM_ACCOUNT;
}

/**
 * The sign-in window for an emailed link of the kind `type` (the address's `?type=`): its title and description say
 * what the link does, its button does it, and under it are the ways on when the link doesn't work. The sign-in is
 * loaded anew, and so is *Forgot password?*: followed by the client router, each would open as a window over this page.
 * `place` is where it stands: over the hero's painting, the only place an emailed link opens.
 */
export function ConfirmEmailWindow({ type, place = 'painting' }: { type: string | null; place?: AuthWindowPlace }) {
  const copy = confirmCopy(type);
  return (
    <AuthWindow eyebrow={copy.eyebrow} title={copy.title} description={copy.description} place={place}>
      <ConfirmEmailLink action={copy.action} />
      <AuthWindowNote>
        Link not working?{' '}
        <AuthLink href={ROUTES.signIn} reload>
          Sign in
        </AuthLink>{' '}
        or{' '}
        <AuthLink href={ROUTES.forgotPassword} reload>
          reset your password
        </AuthLink>
        .
      </AuthWindowNote>
    </AuthWindow>
  );
}
