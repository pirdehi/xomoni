import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireViewer } from '@/modules/auth/server/session';
import { AuthCard, FormSkeleton } from '@/modules/auth/ui/auth-card';
import { ResetPasswordForm } from '@/modules/auth/ui/reset-password-form';
import { privatePage } from '@/shared/config/page-metadata';

/** Reached only from a reset email's link, so out of search engines (#513). */
export const metadata: Metadata = privatePage('Choose a new password');

/** `/reset-password`: choose a new password; reached through the link in a reset email, which signs the person in. */
export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password" description="You’ll use it the next time you sign in with your email.">
      <Suspense fallback={<FormSkeleton />}>
        <ResetPassword />
      </Suspense>
    </AuthCard>
  );
}

async function ResetPassword() {
  const viewer = await requireViewer('/reset-password');
  return <ResetPasswordForm email={viewer.email} />;
}
