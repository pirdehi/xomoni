import type { Metadata } from 'next';
import { AuthWindowPage } from '@/modules/auth/ui/auth-window';
import { SignUpWindow } from '@/modules/auth/ui/auth-windows';

export const metadata: Metadata = { title: 'Create an account' };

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
