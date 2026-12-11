import type { Metadata } from 'next';
import { requireSecondFactorStep } from '@/modules/auth/server/session';
import { AuthDialogPage } from '@/modules/auth/ui/auth-window';
import { TwoFactorWindow } from '@/modules/auth/ui/auth-windows';
import { TwoFactorForm } from '@/modules/auth/ui/two-factor-form';

export const metadata: Metadata = { title: 'Two-step verification', robots: { index: false, follow: false } };

/** The query: `next`, the same-site page to open once the code is verified. */
type Props = { searchParams: Promise<{ next?: string | string[] }> };

/**
 * `/login/two-factor`: the second step of signing in to an account with an authenticator app (#173, ADR-0036). Only
 * for a session that owes a code; anyone else goes on (or to sign in) on the server. Opened directly (after Google, a
 * redirect, a reload), the code window stands in a dialog over the hero's painting (#608); after the password in the
 * sign-in window over a page, it opens over that page instead (`app/@auth`).
 */
export default function TwoFactorPage({ searchParams }: Props) {
  return (
    <AuthDialogPage>
      <TwoFactorWindow>
        <TwoFactorStep searchParams={searchParams} />
      </TwoFactorWindow>
    </AuthDialogPage>
  );
}

/** The form, only for a session that owes a code: anyone else goes on, or to sign in, from the server. */
async function TwoFactorStep({ searchParams }: Props) {
  const next = (await searchParams).next;
  const viewer = await requireSecondFactorStep(typeof next === 'string' ? next : null);
  return <TwoFactorForm email={viewer.email} />;
}
