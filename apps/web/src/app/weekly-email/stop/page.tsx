import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FormSkeleton } from '@/modules/auth/ui/auth-parts';
import { AuthWindow, AuthWindowPage } from '@/modules/auth/ui/auth-window';
import { WeeklyEmailStop } from '@/modules/dashboard/ui/weekly-email-stop';

export const metadata: Metadata = { title: 'Stop the weekly email', robots: { index: false, follow: false } };

/**
 * `/weekly-email/stop`: where every weekly email's stop link leads (#257, ADR-0031). No sign-in needed. In the sign-in
 * window on a page of its own (#606).
 */
export default function WeeklyEmailStopPage() {
  return (
    <AuthWindowPage>
      <AuthWindow
        eyebrow="Your emails"
        title="Weekly email"
        description="Your numbers from the week before, every Monday."
      >
        <Suspense fallback={<FormSkeleton />}>
          <WeeklyEmailStop />
        </Suspense>
      </AuthWindow>
    </AuthWindowPage>
  );
}
