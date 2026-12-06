import type { Metadata } from 'next';
import { AuthWindowPage } from '@/modules/auth/ui/auth-window';
import { SignUpWindow } from '@/modules/auth/ui/auth-windows';
import { publicPage } from '@/shared/config/page-metadata';

export const metadata: Metadata = publicPage({
  path: '/signup',
  title: 'Create an account',
  description:
    'Create a Xomoni account to follow your cleanups from any device, with your email or with Google. The extension also works without one.',
});

/**
 * `/signup` opened directly: the sign-up window on a page of its own, with Google or email and password. A link on the
 * site opens the same window over the page it is on (`app/@auth/(.)signup`, #605).
 */
export default function SignUpPage() {
  return (
    <AuthWindowPage>
      <SignUpWindow />
    </AuthWindowPage>
  );
}
