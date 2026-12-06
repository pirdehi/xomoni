import type { Metadata } from 'next';
import { AuthWindow, AuthWindowPage } from '@/modules/auth/ui/auth-window';
import { Welcome } from '@/modules/extension/ui/welcome';

export const metadata: Metadata = { title: 'Welcome', robots: { index: false, follow: false } };

/**
 * `/welcome`: what Xomoni opens once installed (#244): the one sign-in, or going on without an account. In the sign-in
 * window on a page of its own (#606).
 */
export default function WelcomePage() {
  return (
    <AuthWindowPage>
      <AuthWindow
        eyebrow="Thanks for installing"
        title="Welcome to Xomoni"
        description="Three steps, and you can follow Xomoni from any device."
      >
        <Welcome />
      </AuthWindow>
    </AuthWindowPage>
  );
}
