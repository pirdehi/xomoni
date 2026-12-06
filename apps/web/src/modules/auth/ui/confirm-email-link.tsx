'use client';

import { makeStyles, tokens } from '@fluentui/react-components';
import { useState, useTransition } from 'react';
import { useSearchParams } from 'next/navigation';
import { browserAuth } from '../client/auth';
import { AUTH_ERROR_MESSAGES } from '../domain/auth-error';
import { isLandingPath } from '../domain/routes';
import { SubmitButton } from './fields';
import { FormAlert } from './form-alert';
import { replacePage, useSignedInNavigation } from './navigation';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
});

/**
 * The one button behind every link Xomoni emails, with `action` as its words (`confirm-email-window.tsx` words the
 * window around it). It verifies the link in the address only when the person clicks, because mail scanners open links
 * on their own and would otherwise use up the one-time token. A link that fails says why, and can't be tried again.
 */
export function ConfirmEmailLink({ action }: { action: string }) {
  const s = useStyles();
  const params = useSearchParams();
  const query = { token_hash: params.get('token_hash'), type: params.get('type'), next: params.get('next') };
  const navigate = useSignedInNavigation();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function confirm() {
    startTransition(async () => {
      const result = await browserAuth.confirmEmailLink(query);
      if (!result.ok) setError(AUTH_ERROR_MESSAGES[result.code]);
      // A sign-up's confirmation goes through the landing, a route handler, so the server decides where it lands (#544).
      else if (isLandingPath(result.next)) replacePage(result.next);
      else navigate(result.next);
    });
  }

  return (
    <div className={s.stack}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          confirm();
        }}
      >
        <SubmitButton pending={pending} disabled={!!error}>
          {action}
        </SubmitButton>
      </form>
      {error && <FormAlert message={error} />}
    </div>
  );
}
