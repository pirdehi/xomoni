import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { consoleSignInStep } from '@/modules/admin/server/access';
import { ConsoleSignInForm } from '@/modules/admin/ui/sign-in-form';
import { FormSkeleton, NoScriptNote } from '@/modules/auth/ui/auth-card';
import { SkyAuth } from '@/modules/auth/ui/sky-auth';

export const metadata: Metadata = { title: 'Console sign-in', robots: { index: false, follow: false } };

/** The query: `next`, the console page to open once signed in. */
type Props = { searchParams: Promise<{ next?: string | string[] }> };

/**
 * `/product/login`: the console's own sign-in (#516), with email, password and the security check. Anyone may open it,
 * signed in or not; a super-admin already signed in goes straight on. Painted as the home page is (ADR-0058): the
 * hero's sky and door behind the form, the form on glass.
 */
export default function ConsoleSignInPage({ searchParams }: Props) {
  return (
    <SkyAuth
      eyebrow="For Xomoni’s team"
      title="Xomoni console"
      description="Sign in with your Xomoni account."
      footer={
        <>
          Not on the team? <Link href="/login">Sign in to your account</Link>
        </>
      }
    >
      <NoScriptNote />
      <Suspense fallback={<FormSkeleton />}>
        <SignIn searchParams={searchParams} />
      </Suspense>
    </SkyAuth>
  );
}

async function SignIn({ searchParams }: Props) {
  const next = (await searchParams).next;
  const targets = await consoleSignInStep(typeof next === 'string' ? next : null);
  return <ConsoleSignInForm next={targets.next} twoFactor={targets.twoFactor} />;
}
