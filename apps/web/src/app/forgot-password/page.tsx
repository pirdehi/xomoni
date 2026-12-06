import type { Metadata } from 'next';
import { AuthWindowPage } from '@/modules/auth/ui/auth-window';
import { ForgotPasswordWindow } from '@/modules/auth/ui/auth-windows';

export const metadata: Metadata = { title: 'Reset your password' };

/**
 * `/forgot-password` opened directly: request a link to choose a new password, in the sign-in window on a page of its
 * own (#606). From the sign-in window over a page it opens in that window instead (`app/@auth`).
 */
export default function ForgotPasswordPage() {
  return (
    <AuthWindowPage>
      <ForgotPasswordWindow />
    </AuthWindowPage>
  );
}
