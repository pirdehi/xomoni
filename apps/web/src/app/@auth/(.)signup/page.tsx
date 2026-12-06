import { AuthModal } from '@/modules/auth/ui/auth-modal';
import { SignUpWindow } from '@/modules/auth/ui/auth-windows';

/**
 * `/signup` reached by a link on the site (#605, ADR-0059): the sign-up window in a dialog over the page the visitor
 * was on, which stays behind it. Opened directly, the address is the page `app/signup`.
 */
export default function SignUpOverPage() {
  return (
    <AuthModal>
      <SignUpWindow modal />
    </AuthModal>
  );
}
