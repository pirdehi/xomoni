import type { Metadata } from 'next';
import { Suspense } from 'react';
import {
  AuthCard,
  AuthLegalNote,
  AuthSwitchLink,
  FormSkeleton,
  NoScriptNote,
  OrDivider,
} from '@/modules/auth/ui/auth-card';
import { CallbackError, GoogleButton } from '@/modules/auth/ui/google-button';
import { SignInForm } from '@/modules/auth/ui/sign-in-form';
import { publicPage } from '@/shared/config/page-metadata';

export const metadata: Metadata = publicPage({
  path: '/login',
  title: 'Sign in',
  description:
    'Sign in to Xomoni to follow your cleanups from any device, with your email and password or with Google.',
});

/** `/login`: sign in with email and password, or with Google. */
export default function LoginPage() {
  return (
    <AuthCard
      title="Sign in to Xomoni"
      description="Follow your cleanups from any device."
      footer={
        <>
          New to Xomoni? <AuthSwitchLink href="/signup">Create an account</AuthSwitchLink>
        </>
      }
    >
      <NoScriptNote />
      <Suspense fallback={<FormSkeleton />}>
        <CallbackError />
        <SignInForm />
        <OrDivider />
        <GoogleButton />
      </Suspense>
      <AuthLegalNote />
    </AuthCard>
  );
}
