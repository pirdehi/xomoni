import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FormSkeleton } from '@/modules/auth/ui/auth-parts';
import { AuthWindow, AuthWindowPage } from '@/modules/auth/ui/auth-window';
import { HealthAlertStop } from '@/modules/dashboard/ui/health-alert-stop';

export const metadata: Metadata = { title: 'Stop the alerts', robots: { index: false, follow: false } };

/**
 * `/health-alert/stop`: where every alert's stop link leads (#407, ADR-0047). No sign-in needed. In the sign-in window
 * on a page of its own (#606).
 */
export default function HealthAlertStopPage() {
  return (
    <AuthWindowPage>
      <AuthWindow
        eyebrow="Your emails"
        title="Alerts when X warns your account"
        description="An email when X warns one of your X accounts."
      >
        <Suspense fallback={<FormSkeleton />}>
          <HealthAlertStop />
        </Suspense>
      </AuthWindow>
    </AuthWindowPage>
  );
}
