// The windows a visitor can open over a page, whole (#605, #606, #608, ADR-0059): what is in each, in the order a
// visitor meets it. The sign-in and the sign-up have Google first, the one button that both signs in and signs up; then
// email and password; then the way to the other window. *Forgot password?* is the third: it asks for an email. The code
// from an authenticator app is the fourth, after a password. The routes put them in the dialog over a page (`modal`)
// or on a page of their own (`app/login`, `app/signup`, `app/forgot-password`); the code's, opened directly, in a
// dialog over the hero's painting (`app/login/two-factor`). The sign-in and the sign-up reset the dashboard sidebar's
// folds, so a sign-in, in the same tab too, finds them as they start (#694).
import { type ReactNode, Suspense } from 'react';
import { ResetMenuFolds } from '@/modules/dashboard/ui/menu-folds';
import { ROUTES } from '../domain/routes';
import { AuthLegalNote, AuthLink, AuthSwitchLink, FormSkeleton, NoScriptNote, OrDivider } from './auth-parts';
import { AuthWindow, AuthWindowNote, type AuthWindowPlace } from './auth-window';
import { ForgotPasswordForm } from './forgot-password-form';
import { CallbackError, GoogleButton } from './google-button';
import { SignInForm } from './sign-in-form';
import { SignUpForm } from './sign-up-form';

/** Where a window is: in the dialog over a page (`modal`), or on a page of its own. */
interface Placement {
  modal?: boolean;
}

/**
 * The sign-in window: *Continue with Google*, or email and password, then the way to the sign-up. An error
 * `/auth/callback` passed back comes first. In the dialog its title is an `h2`, it fits the screen, and the links to
 * the sign-up and to *Forgot password?* change the window in place.
 */
export function SignInWindow({ modal = false }: Placement) {
  return (
    <AuthWindow
      eyebrow="Welcome back"
      title="Sign in to Xomoni"
      description="Follow your cleanups from any device."
      place={modal ? 'dialog' : 'page'}
    >
      {!modal && <NoScriptNote />}
      <ResetMenuFolds />
      <Suspense fallback={<FormSkeleton />}>
        <CallbackError />
        <GoogleButton />
        <OrDivider />
        <SignInForm inPlace={modal} />
      </Suspense>
      <AuthWindowNote>
        New to Xomoni?{' '}
        <AuthSwitchLink href={ROUTES.signUp} inPlace={modal}>
          Create an account
        </AuthSwitchLink>
      </AuthWindowNote>
      <AuthLegalNote />
    </AuthWindow>
  );
}

/**
 * The sign-up window: *Sign up with Google*, or a name, an email and a password, then the way to the sign-in. In the
 * dialog its title is an `h2`, it fits the screen, and the link to the sign-in changes the window in place.
 */
export function SignUpWindow({ modal = false }: Placement) {
  return (
    <AuthWindow
      eyebrow="Start here"
      title="Create your Xomoni account"
      description="An account lets you follow your cleanups from any device. The extension also works without one."
      place={modal ? 'dialog' : 'page'}
    >
      {!modal && <NoScriptNote />}
      <ResetMenuFolds />
      <Suspense fallback={<FormSkeleton />}>
        <GoogleButton label="Sign up with Google" />
        <OrDivider />
        <SignUpForm />
      </Suspense>
      <AuthWindowNote>
        Already have an account?{' '}
        <AuthSwitchLink href={ROUTES.signIn} inPlace={modal}>
          Sign in
        </AuthSwitchLink>
      </AuthWindowNote>
      <AuthLegalNote />
    </AuthWindow>
  );
}

/**
 * The *Forgot password?* window (#606): an email to send a reset link to, then the way back to the sign-in. In the
 * dialog its title is an `h2`, it fits the screen, and the way back changes the window in place; on a page of its own
 * the sign-in is another page, loaded anew.
 */
export function ForgotPasswordWindow({ modal = false }: Placement) {
  return (
    <AuthWindow
      eyebrow="Lost the key?"
      title="Reset your password"
      description="Enter the email you use for Xomoni and we’ll send you a link to choose a new password."
      place={modal ? 'dialog' : 'page'}
    >
      <ForgotPasswordForm />
      <AuthWindowNote>
        Remembered it?{' '}
        <AuthLink href={ROUTES.signIn} reload={!modal} replace={modal}>
          Sign in
        </AuthLink>
      </AuthWindowNote>
    </AuthWindow>
  );
}

/**
 * The code window (#173, #608): the code from the account's authenticator app, for a sign-in that owes one. `children`
 * is the form, which the route renders once the server has checked that the session owes a code (a route may ask the
 * server, a window may not); it waits under a skeleton. In the dialog over a page (`place="dialog"`) it takes the
 * sign-in window's place after the password, its title an `h2`. Opened directly, it stands in a dialog over the hero's
 * painting (the default), with a note for a browser with JavaScript off.
 */
export function TwoFactorWindow({ place = 'painting', children }: { place?: AuthWindowPlace; children: ReactNode }) {
  return (
    <AuthWindow
      eyebrow="One more step"
      title="Two-step verification"
      description="Enter the code from your authenticator app to finish signing in."
      place={place}
    >
      {place !== 'dialog' && <NoScriptNote />}
      <Suspense fallback={<FormSkeleton />}>{children}</Suspense>
    </AuthWindow>
  );
}
