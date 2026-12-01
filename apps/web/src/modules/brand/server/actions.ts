'use server';
// The brand data's Server Action (#547, ADR-0050): *Delete my brand data*, from the account page. It checks the session
// again (a visitor goes to sign in and back to /account; a session that owes a code from an authenticator app goes to
// the code page, ADR-0036), then the typed word, before the database is asked. The database deletes the caller's rows
// only, in one transaction. Nothing here acts on X (ADR-0006).
import { requireViewer } from '@/modules/auth/server/session';
import { deleteBrandData } from '../application/my-data';
import { DELETE_MESSAGES } from '../domain/my-data';
import { brandDataStore } from './brand-data';

/** What the deletion hands back to the card: done, or a message safe to show. */
export interface BrandDataActionState {
  /** The brand data is gone. */
  deleted?: boolean;
  /** Why nothing was deleted. */
  error?: string;
}

/** Deletes all of the signed-in person's brand data, when the form's `confirm` field is exactly `delete`. */
export async function deleteMyBrandData(form: FormData): Promise<BrandDataActionState> {
  await requireViewer('/account');
  const outcome = await deleteBrandData(await brandDataStore(), form.get('confirm'));
  return outcome.ok ? { deleted: true } : { error: DELETE_MESSAGES[outcome.problem] };
}
