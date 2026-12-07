'use client';
// The advanced level of the brand tests on `/account/billing` (#620, ADR-0042 as amended): where the signed-in person
// stands (never bought, active until a date, or out of date since one), and the one thing they can buy: the level, or
// its refresh at half the price once it ran out. The server decides which, and whether the founding price applies; the
// page shows no amount, which Polar's checkout shows with any tax. A level that couldn't be read is said to be unknown,
// never shown as not bought.
import { Button, MessageBar, MessageBarBody, makeStyles, tokens } from '@fluentui/react-components';
import { useActionState } from 'react';
import { AccountSection } from '@/modules/auth/ui/account-layout';
import type { AdvancedLevel } from '../domain/advanced';
import { type BillingActionState, buyAdvanced } from '../server/actions';
import { ADVANCED_LINES, PRICE_LINE, formatDate } from './content';

const useStyles = makeStyles({
  state: { margin: 0, fontSize: tokens.fontSizeBase400, color: tokens.colorNeutralForeground1 },
  detail: { margin: 0, color: tokens.colorNeutralForeground2 },
});

/** The lines under the section's title for a level that was read. */
function stateLines(level: Exclude<AdvancedLevel, { state: 'signed_out' | 'unavailable' }>): string[] {
  const until = level.validUntil ? formatDate(level.validUntil) : '';
  if (level.state === 'active')
    return [ADVANCED_LINES.activeUntil(until), ...(level.founding ? [ADVANCED_LINES.foundingBought] : [])];
  if (level.state === 'expired') return [ADVANCED_LINES.expiredOn(until), ADVANCED_LINES.expired];
  return [ADVANCED_LINES.none];
}

/**
 * The billing page's section for the advanced level: `level` as the server read it (`advancedAccess()`),
 * `foundingOpen` whether a founding seat is left (null when unknown), and `justPaid` after Polar sends the person back
 * from the level's checkout.
 */
export function AdvancedSection({
  level,
  foundingOpen,
  justPaid = false,
}: {
  level: AdvancedLevel;
  foundingOpen: boolean | null;
  justPaid?: boolean;
}) {
  const s = useStyles();
  const [state, buy, buying] = useActionState<BillingActionState, FormData>(buyAdvanced, {});
  const read = level.state === 'signed_out' || level.state === 'unavailable' ? null : level;
  const button = read?.state === 'expired' ? ADVANCED_LINES.refresh : ADVANCED_LINES.buy;

  return (
    <AccountSection title={ADVANCED_LINES.title} description={ADVANCED_LINES.description} wide>
      {!read && (
        <MessageBar intent="warning">
          <MessageBarBody>{ADVANCED_LINES.unavailable}</MessageBarBody>
        </MessageBar>
      )}
      {read && (
        <div>
          {stateLines(read).map((line, index) => (
            <p key={line} className={index === 0 ? s.state : s.detail}>
              {line}
            </p>
          ))}
        </div>
      )}
      {read && !read.live && read.mark === 'preview' && (
        <MessageBar intent="info">
          <MessageBarBody>{ADVANCED_LINES.preview}</MessageBarBody>
        </MessageBar>
      )}
      {read && read.open && read.mark === null && (
        <MessageBar intent="info">
          <MessageBarBody>{ADVANCED_LINES.noPaywall}</MessageBarBody>
        </MessageBar>
      )}
      {justPaid && read?.state !== 'active' && (
        <MessageBar intent="info" role="status">
          <MessageBarBody>{ADVANCED_LINES.confirming}</MessageBarBody>
        </MessageBar>
      )}
      {state.error && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>{state.error}</MessageBarBody>
        </MessageBar>
      )}
      {/* Something to buy only once sales are open, with the paywall on, and the level not open. */}
      {read && read.live && !read.open && (
        <>
          {read.state === 'none' && foundingOpen === true && <p className={s.detail}>{ADVANCED_LINES.founding}</p>}
          <p className={s.detail}>{PRICE_LINE}</p>
          <form action={buy}>
            <Button type="submit" appearance="primary" disabled={buying}>
              {button}
            </Button>
          </form>
        </>
      )}
    </AccountSection>
  );
}
