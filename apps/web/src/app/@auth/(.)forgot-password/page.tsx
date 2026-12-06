import { AuthModal } from '@/modules/auth/ui/auth-modal';
import { ForgotPasswordWindow } from '@/modules/auth/ui/auth-windows';

/**
 * `/forgot-password` reached by a link on the site (#606, ADR-0059): *Forgot password?* in the sign-in window over a
 * page changes that window in place, and the page stays behind it. Opened directly, the address is the page
 * `app/forgot-password`.
 */
export default function ForgotPasswordOverPage() {
  return (
    <AuthModal>
      <ForgotPasswordWindow modal />
    </AuthModal>
  );
}
