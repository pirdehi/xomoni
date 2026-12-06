// The two sign-in windows, whole (#605, ADR-0059): what is in each, in the order a visitor meets it. Google first, the
// one button that both signs in and signs up; then email and password; then the way to the other window. The routes
// put them in the dialog over a page (`modal`) or on a page of their own (`app/login`, `app/signup`).
import { Suspense } from 'react';
import { ROUTES } from '../domain/routes';
import { AuthLegalNote, AuthSwitchLink, FormSkeleton, NoScriptNote, OrDivider } from './auth-card';
import { AuthWindow, AuthWindowNote } from './auth-window';
import { CallbackError, GoogleButton } from './google-button';
import { SignInForm } from './sign-in-form';
import { SignUpForm } from './sign-up-form';

/** Where a window is: in the dialog over a page (`modal`), or on a page of its own. */
interface Placement {
  modal?: boolean;
}

/**
 * The sign-in window: *Continue with Google*, or email and password, then the way to the sign-up. An error
 * `/auth/callback` passed back comes first. In the dialog its title is an `h2`, it fits the screen, and the link to
 * the sign-up changes the window in place.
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
      <Suspense fallback={<FormSkeleton />}>
        <CallbackError />
        <GoogleButton />
        <OrDivider />
        <SignInForm />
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
