import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FormSkeleton, NoScriptNote } from '@/modules/auth/ui/auth-parts';
import { AuthWindow, AuthWindowPage } from '@/modules/auth/ui/auth-window';
import { currentViewer } from '@/modules/auth/server/session';
import { ConnectPanel } from '@/modules/dashboard/ui/connect-panel';

export const metadata: Metadata = { title: 'Connect this browser', robots: { index: false, follow: false } };

/**
 * `/connect`: finishes connecting the browser whose Xomoni opened this page, with one click (#228, ADR-0024). Open to
 * signed-out visitors, who sign in first while the request is kept. In the sign-in window on a page of its own (#606).
 */
export default function ConnectPage() {
  return (
    <AuthWindowPage>
      <AuthWindow
        eyebrow="One click"
        title="Connect this browser"
        description="Follow Xomoni’s jobs on xomoni.com, from any device."
      >
        <NoScriptNote />
        <Suspense fallback={<FormSkeleton />}>
          <ConnectForViewer />
        </Suspense>
      </AuthWindow>
    </AuthWindowPage>
  );
}

async function ConnectForViewer() {
  const viewer = await currentViewer();
  return <ConnectPanel viewerEmail={viewer?.email ?? null} />;
}
