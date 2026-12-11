import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FormSkeleton } from '@/modules/auth/ui/auth-parts';
import { AuthDialogPage, AuthWindow } from '@/modules/auth/ui/auth-window';
import { ConfirmEmailWindow } from '@/modules/auth/ui/confirm-email-window';

export const metadata: Metadata = { title: 'Confirm', robots: { index: false } };

/** The query: `type`, the kind of link Supabase sent, by which the page words itself. The token is read in the browser. */
type Props = { searchParams: Promise<{ type?: string | string[] }> };

/**
 * `/auth/confirm`: where every emailed link (confirmation, reset, email change) lands, in a dialog over the hero's
 * painting (#606, #608). Opening it verifies nothing: only the person's click does (`ConfirmEmailLink`).
 */
export default function ConfirmPage({ searchParams }: Props) {
  return (
    <AuthDialogPage>
      <Suspense
        fallback={
          <AuthWindow eyebrow="One moment" title="Checking your link" place="painting">
            <FormSkeleton />
          </AuthWindow>
        }
      >
        <Confirm searchParams={searchParams} />
      </Suspense>
    </AuthDialogPage>
  );
}

async function Confirm({ searchParams }: Props) {
  const type = (await searchParams).type;
  return <ConfirmEmailWindow type={typeof type === 'string' ? type : null} />;
}
