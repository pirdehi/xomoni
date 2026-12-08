'use client';
// *Your consents to the five tests* on the account page (#622, ADR-0061): each active consent (the five tests, the mood
// checks, each opt-in section) with the day it was given, and *Withdraw*, which says first what it deletes and asks to
// confirm. Withdrawing goes through a Server Action that checks the session again; the database ends the consent and
// deletes what it covered in one transaction, and the card shows the consents it ended as gone. Ended consents stay
// in the person's download. The page shows the card only to someone who gave a consent.
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  MessageBar,
  MessageBarBody,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useState, useTransition } from 'react';
import { AccountSection } from '@/modules/auth/ui/account-layout';
import {
  CONSENT_V2_WORDS,
  type ConsentRecord,
  type ConsentScope,
  activeConsents,
  consentName,
  endedByWithdrawing,
  type WithdrawState,
  kindOf,
} from '../domain/consent-v2';
import { formatDay } from '../domain/history';
import { withdrawConsent } from '../server/actions';
import { callAction } from './action-call';

const useStyles = makeStyles({
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, margin: 0, padding: 0 },
  item: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
    listStyle: 'none',
    paddingBottom: tokens.spacingVerticalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  name: { margin: 0, fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  meta: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  plain: { margin: 0 },
});

/** One active consent, with *Withdraw* behind a dialog that says what it deletes. */
function ConsentRow({
  record,
  busy,
  onWithdraw,
}: {
  record: ConsentRecord;
  busy: boolean;
  onWithdraw: (scope: ConsentScope) => void;
}) {
  const s = useStyles();
  const name = consentName(record);
  return (
    <li className={s.item}>
      <div>
        <p className={s.name}>{name}</p>
        <p className={s.meta}>
          Agreed on {formatDay(record.givenAt)}, 18 or over confirmed (version {record.version})
        </p>
      </div>
      <Dialog>
        <DialogTrigger disableButtonEnhancement>
          <Button disabled={busy} aria-label={`Withdraw: ${name}`}>
            Withdraw
          </Button>
        </DialogTrigger>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Withdraw your consent?</DialogTitle>
            <DialogContent>
              <p className={s.plain}>
                <strong>{name}.</strong> {CONSENT_V2_WORDS.withdraw[kindOf(record.scope)]} This can’t be undone.
              </p>
            </DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button>Keep it</Button>
              </DialogTrigger>
              <DialogTrigger disableButtonEnhancement>
                <Button appearance="primary" onClick={() => onWithdraw(record.scope)}>
                  Withdraw and delete
                </Button>
              </DialogTrigger>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </li>
  );
}

/**
 * The account page's consents card, drawn only when `consents` holds one (the server read them); `withdraw` is the
 * Server Action, swapped in tests.
 */
export function ConsentsCard({
  consents,
  withdraw = withdrawConsent,
}: {
  consents: readonly ConsentRecord[] | null;
  withdraw?: (scope: ConsentScope) => Promise<WithdrawState>;
}) {
  const s = useStyles();
  const [records, setRecords] = useState<readonly ConsentRecord[]>(consents ?? []);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (!consents || consents.length === 0) return null;
  const active = activeConsents(records);
  const ended = records.length - active.length;

  function onWithdraw(scope: ConsentScope) {
    setDone(null);
    setError(null);
    startTransition(async () => {
      const result = await callAction(() => withdraw(scope));
      if (result.error !== undefined) {
        setError(result.error);
        return;
      }
      const now = new Date().toISOString();
      setRecords((all) =>
        all.map((r) =>
          r.endedAt === null && endedByWithdrawing(scope, r) ? { ...r, endedAt: now, endReason: 'withdrawn' } : r,
        ),
      );
      setDone('Withdrawn. What it covered is deleted from Xomoni’s server.');
    });
  }

  return (
    <AccountSection
      title="Your consents to the five tests"
      description="What you agreed to for the five brand tests. Withdraw any of them at any time: what it covered is deleted at once."
      wide
    >
      {active.length === 0 ? (
        <p className={s.plain}>You have no active consent to the five tests.</p>
      ) : (
        <ul className={s.list} aria-label="Active consents">
          {active.map((record) => (
            <ConsentRow key={record.id} record={record} busy={pending} onWithdraw={onWithdraw} />
          ))}
        </ul>
      )}
      {ended > 0 && (
        <p className={s.meta}>
          {ended === 1 ? 'One earlier consent is' : `${String(ended)} earlier consents are`} in your brand data
          download.
        </p>
      )}
      {done && (
        <MessageBar intent="success" role="status">
          <MessageBarBody>{done}</MessageBarBody>
        </MessageBar>
      )}
      {error && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
    </AccountSection>
  );
}
