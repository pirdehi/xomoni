import { requireSecondFactorStep } from '@/modules/auth/server/session';
import { AuthModal } from '@/modules/auth/ui/auth-modal';
import { TwoFactorWindow } from '@/modules/auth/ui/auth-windows';
import { TwoFactorForm } from '@/modules/auth/ui/two-factor-form';

/** The query: `next`, the same-site page to open once the code is verified. */
type Props = { searchParams: Promise<{ next?: string | string[] }> };

/**
 * `/login/two-factor` reached by the client router (#608, ADR-0059): after the password in the sign-in window over a
 * page, the code window takes its place over the same page. Opened directly, the address is the page
 * `app/login/two-factor`: the same window, over the hero's painting.
 */
export default function TwoFactorOverPage({ searchParams }: Props) {
  return (
    <AuthModal>
      <TwoFactorWindow place="dialog">
        <TwoFactorStep searchParams={searchParams} />
      </TwoFactorWindow>
    </AuthModal>
  );
}

/** The form, only for a session that owes a code: anyone else goes on, or to sign in, from the server. */
async function TwoFactorStep({ searchParams }: Props) {
  const next = (await searchParams).next;
  const viewer = await requireSecondFactorStep(typeof next === 'string' ? next : null);
  return <TwoFactorForm email={viewer.email} />;
}
