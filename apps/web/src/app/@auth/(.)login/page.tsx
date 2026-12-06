import { AuthModal } from '@/modules/auth/ui/auth-modal';
import { SignInWindow } from '@/modules/auth/ui/auth-windows';

/**
 * `/login` reached by a link on the site (#605, ADR-0059): the sign-in window in a dialog over the page the visitor
 * was on, which stays behind it. Opened directly, the address is the page `app/login`.
 */
export default function SignInOverPage() {
  return (
    <AuthModal>
      <SignInWindow modal />
    </AuthModal>
  );
}
