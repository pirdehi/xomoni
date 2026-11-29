'use client';
// The one gate of a paid part of xomoni.com (#423, CB.4.4, ADR-0042 decision 7), as `PlanGate` is in the extension.
// The server decides (`featureAccess` in `server/plan.ts`, with `planAccess` from `@xomoni/entitlements`) from the
// plan it read with the person's own session; this only draws its answer. A closed part never mounts what it holds,
// so nothing behind it runs: no read of Xomoni, and nothing of the person's data on the page. Open, the part says its
// plan: *Plus · preview* before sales open, *Plus* once they are. Nothing behind a gate is ever deleted.
import { Badge, makeStyles, tokens, typographyStyles } from '@fluentui/react-components';
import { LockClosed20Regular, Warning20Regular } from '@fluentui/react-icons';
import type { ReactNode } from 'react';
import { TextLink } from '@/shared/ui/links';
import type { FeatureAccess } from '../domain/plan';
import { PREVIEW_LINE, TIER_NAMES } from './content';

export type { FeatureAccess } from '../domain/plan';

/**
 * An answer no server gave: closed, as a plan that couldn't be read, with no link. A page handed no answer opens
 * nothing.
 */
export const UNCHECKED: FeatureAccess = { open: false, reason: 'unavailable', needs: 'plus', pricing: false };

const useStyles = makeStyles({
  mark: {
    ...typographyStyles.caption1,
    margin: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    padding: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadius2XLarge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  title: {
    ...typographyStyles.subtitle2,
    margin: 0,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground1,
  },
  text: { ...typographyStyles.body1, margin: 0, color: tokens.colorNeutralForeground2 },
});

/**
 * The words of an open part's badge: its plan and *preview* before sales open ("Plus · preview"), its plan once they
 * are ("Plus"); null for a closed part, and in a build without the paywall, which marks nothing.
 */
export function planMarkWords(access: FeatureAccess): string | null {
  if (!access.open || access.mark === null) return null;
  const name = TIER_NAMES[access.needs];
  return access.mark === 'preview' ? `${name} · preview` : name;
}

/** The badge of an open paid part, from `planMarkWords`; nothing when it has none. */
export function PlanMark({ access }: { access: FeatureAccess }) {
  const words = planMarkWords(access);
  return words ? (
    <Badge appearance="tint" color="brand" size="small">
      {words}
    </Badge>
  ) : null;
}

/**
 * A paid part of a page, by the server's answer `access`. Open: `children`, under a line with the part's badge that
 * says it is part of Plus (and, before sales open, that every Plus feature is a preview until then). Closed: a calm
 * card instead, *Part of Plus*, saying the data stays in Xomoni, with *See plans* while `/pricing` is shown; or *We
 * couldn't check your plan* when the plan couldn't be read, never Free. `what` names the part in those sentences;
 * `closed` adds to either card, such as a way to the same part in Xomoni. `children` never mount while it is closed.
 */
export function PlanGate({
  access,
  what,
  closed,
  children,
}: {
  access: FeatureAccess;
  what: string;
  closed?: ReactNode;
  children: ReactNode;
}) {
  const s = useStyles();
  const plan = TIER_NAMES[access.needs];
  if (access.open)
    return (
      <>
        {access.mark && (
          <p className={s.mark}>
            <PlanMark access={access} />
            <span>
              {access.mark === 'preview'
                ? `${what} is part of ${plan}. ${PREVIEW_LINE}`
                : `${what} is part of ${plan}, which your plan includes.`}
            </span>
          </p>
        )}
        {children}
      </>
    );
  if (access.reason === 'unavailable')
    return (
      <section className={s.card} aria-label="We couldn’t check your plan" data-plan-gate="unavailable">
        <h2 className={s.title}>
          <Warning20Regular aria-hidden />
          We couldn’t check your plan
        </h2>
        <p className={s.text}>
          {what} is part of {plan}, and opens once your plan is checked. Reload the page in a moment. Nothing was
          deleted.
        </p>
        {closed}
      </section>
    );
  return (
    <section className={s.card} aria-label={`Part of ${plan}`} data-plan-gate="plan">
      <h2 className={s.title}>
        <LockClosed20Regular aria-hidden />
        Part of {plan}
      </h2>
      <p className={s.text}>
        {what} is part of {plan}. Your data stays in Xomoni either way.
      </p>
      {access.pricing && (
        <p className={s.text}>
          <TextLink href="/pricing">See plans</TextLink>
        </p>
      )}
      {closed}
    </section>
  );
}
