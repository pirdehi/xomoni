import type { Metadata } from 'next';
import { AuthWindowPage } from '@/modules/auth/ui/auth-window';
import { SignInWindow } from '@/modules/auth/ui/auth-windows';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * `/login` opened directly (a link in an email, a redirect from a private page, a reload): the sign-in window on a
 * page of its own, with Google or email and password. A link on the site opens the same window over the page it is on
 * (`app/@auth/(.)login`, #605).
 */
export default function LoginPage() {
  return (
    <AuthWindowPage>
      <SignInWindow />
    </AuthWindowPage>
  );
}
