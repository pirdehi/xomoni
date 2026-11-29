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
import { GoogleButton } from '@/modules/auth/ui/google-button';
import { SignUpForm } from '@/modules/auth/ui/sign-up-form';
import { publicPage } from '@/shared/config/page-metadata';

export const metadata: Metadata = publicPage({
  path: '/signup',
  title: 'Create an account',
  description:
    'Create a Xomoni account to follow your cleanups from any device, with your email or with Google. The extension also works without one.',
});

/** `/signup`: create a Xomoni account with email and password, or with Google. */
export default function SignUpPage() {
  return (
    <AuthCard
      title="Create your Xomoni account"
      description="An account lets you follow your cleanups from any device. The extension also works without one."
      footer={
        <>
          Already have an account? <AuthSwitchLink href="/login">Sign in</AuthSwitchLink>
        </>
      }
    >
      <NoScriptNote />
      <Suspense fallback={<FormSkeleton />}>
        <SignUpForm />
        <OrDivider />
        <GoogleButton label="Sign up with Google" />
      </Suspense>
      <AuthLegalNote />
    </AuthCard>
  );
}
