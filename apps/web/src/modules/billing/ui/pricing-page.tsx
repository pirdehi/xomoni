'use client';
// `/pricing` (#422, ADR-0042; in Sky material since #688, ADR-0064): Free, Plus and Pro with their prices and what each
// includes, from `domain/pricing.ts`, the one place they are written; what stays free on every plan; and who takes the
// payment. Public: anyone may read the plans. Plus is the plan the page puts first, with a 2 px night edge and the one
// main action, the night button with the half sun.
//
// Nothing can be bought while sales are closed: Plus's and Pro's buttons say *Coming soon*, keep their place and their
// focus, and start nothing. Once sales are open, a visitor signs in to buy, a person on Free starts a checkout on Polar
// (a Server Action, monthly or yearly, or the one-time pass), and a person who pays manages their plan instead.
import Link from 'next/link';
import { type ReactNode, useActionState, useId, useState } from 'react';
import { SkyIcon } from '@/shared/ui/sky-icon';
import {
  type Offer,
  PLAN_CARDS,
  PRICING_PAGE,
  type PlanCard,
  currentTier,
  freeAction,
  offerFor,
  priceText,
} from '../domain/pricing';
import type { PlanView } from '../domain/plan';
import { type BillingActionState, startCheckout } from '../server/actions';
import { UNAVAILABLE_LINE } from './content';
import css from './pricing.module.css';

/** A button's look: the one main action, or the others. */
type Look = 'primary' | 'secondary';

/** The half sun before the one main action's label. */
function Sun() {
  return <SkyIcon name="sun-mark" size={18} className={css.sun} />;
}

/** A link drawn as a button. */
function LinkButton({ href, look, children }: { href: string; look: Look; children: string }) {
  return (
    <Link href={href} className={`${css.button} ${css[look]}`}>
      {look === 'primary' && <Sun />}
      {children}
    </Link>
  );
}

/**
 * The button of one paid plan (`plus`, `pro`, or the pass), with an accessible name that says what it does. While
 * sales are closed, or it couldn't be told whether they are open, it says *Coming soon*: focusable, named
 * *<plan>: coming soon*, and it does nothing.
 */
function PlanAction({
  offer,
  plan,
  interval,
  name,
  look,
  pending,
  action,
}: {
  offer: Offer;
  plan: 'plus' | 'pro' | 'pass';
  interval: 'month' | 'year';
  name: string;
  look: Look;
  pending: boolean;
  action: (form: FormData) => void;
}) {
  if (offer === 'closed' || offer === 'unavailable')
    return (
      <button
        type="button"
        className={`${css.button} ${css.soon}`}
        aria-disabled="true"
        aria-label={`${name}: coming soon`}
      >
        Coming soon
      </button>
    );
  if (offer === 'sign_in')
    return (
      <LinkButton href="/login?next=%2Fpricing" look={look}>
        {`Sign in to buy ${name}`}
      </LinkButton>
    );
  if (offer === 'manage')
    return (
      <LinkButton href="/account/billing" look={look}>
        Manage your plan
      </LinkButton>
    );
  const label = plan === 'pass' ? `Buy ${name}` : `Buy ${name}, ${interval === 'month' ? 'monthly' : 'yearly'}`;
  return (
    <form action={action} className={css.form}>
      <input type="hidden" name="plan" value={plan} />
      {plan !== 'pass' && <input type="hidden" name="interval" value={interval} />}
      <button type="submit" className={`${css.button} ${css[look]}`} disabled={pending}>
        {look === 'primary' && <Sun />}
        {label}
      </button>
    </form>
  );
}

/** Monthly or yearly, offered only while sales are open: what a checkout is for. */
function Period({ interval, onChange }: { interval: 'month' | 'year'; onChange: (value: 'month' | 'year') => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Billing period" className={css.period}>
      {(
        [
          ['month', 'Monthly'],
          ['year', 'Yearly'],
        ] as const
      ).map(([value, label]) => (
        <label key={value} className={css.periodOption}>
          <input
            type="radio"
            name={name}
            value={value}
            checked={interval === value}
            onChange={() => onChange(value)}
            className={css.periodInput}
          />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );
}

/** One plan's card: its name and tags, its price, who it is for, what it includes, and its button. */
function Plan({ card, current, children }: { card: PlanCard; current: boolean; children: ReactNode }) {
  const heading = `plan-${card.tier}`;
  return (
    <section className={`${css.plan} sky-squircle`} data-lead={card.tag ? '' : undefined} aria-labelledby={heading}>
      <div className={css.planHead}>
        <h2 id={heading} className={css.planName}>
          {card.name}
        </h2>
        {card.tag && <span className={css.tag}>{card.tag}</span>}
        {current && <span className={css.yours}>Your plan</span>}
      </div>
      <p className={css.price}>
        {priceText(card.price)}
        {card.price.per && <small> a {card.price.per}</small>}
      </p>
      <p className={css.summary}>{card.summary}</p>
      <ul className={css.includes}>
        {card.includes.map((line) => (
          <li key={line}>
            <SkyIcon name="check" size={18} className={css.check} />
            {line}
          </li>
        ))}
      </ul>
      <div className={css.action}>{children}</div>
    </section>
  );
}

/**
 * The pricing page's body, for `plan`: the signed-in person's plan, or a visitor's view with whether sales are open.
 * `legal` says whether the terms of sale and the refund policy are shown (`BILLING_PAGES`), so the page links them only
 * then.
 */
export function PricingPage({ plan, legal }: { plan: PlanView; legal: boolean }) {
  const [interval, setInterval] = useState<'month' | 'year'>('month');
  const [state, action, pending] = useActionState<BillingActionState, FormData>(startCheckout, {});
  const offer = offerFor(plan);
  const current = currentTier(plan);
  const free = freeAction(plan);
  const open = plan.live === true;

  return (
    <main className={css.page}>
      <div className={css.wrap}>
        <header className={css.head}>
          <p className={css.kicker}>{PRICING_PAGE.kicker}</p>
          <h1 className={css.title}>{PRICING_PAGE.title}</h1>
          <p className={css.lead}>{PRICING_PAGE.lead}</p>
        </header>
        {offer === 'unavailable' && (
          <p className={`${css.notice} ${css.warning}`} role="status">
            {UNAVAILABLE_LINE}
          </p>
        )}
        {state.error && (
          <p className={`${css.notice} ${css.error}`} role="alert">
            {state.error}
          </p>
        )}
        {open && <Period interval={interval} onChange={setInterval} />}
        <div className={css.plans}>
          {PLAN_CARDS.map((card) => (
            <Plan key={card.tier} card={card} current={current === card.tier}>
              {card.tier === 'free' ? (
                <LinkButton href={free.href} look="secondary">
                  {free.label}
                </LinkButton>
              ) : (
                <PlanAction
                  offer={offer}
                  plan={card.tier}
                  interval={interval}
                  name={card.name}
                  look={card.tag ? 'primary' : 'secondary'}
                  pending={pending}
                  action={action}
                />
              )}
            </Plan>
          ))}
        </div>
        {open && (
          <section className={`${css.pass} sky-squircle`} aria-labelledby="plan-pass">
            <div>
              <h2 id="plan-pass" className={css.planName}>
                {PRICING_PAGE.pass.name}
              </h2>
              <p className={css.summary}>{PRICING_PAGE.pass.summary}</p>
            </div>
            <PlanAction
              offer={offer}
              plan="pass"
              interval={interval}
              name={PRICING_PAGE.pass.name}
              look="secondary"
              pending={pending}
              action={action}
            />
          </section>
        )}
        <div className={`${css.free} sky-squircle sky-grain`}>
          <SkyIcon name="success" size={22} className={css.freeIcon} />
          <p className={css.freeText}>
            <strong>{PRICING_PAGE.alwaysFree.title}</strong> {PRICING_PAGE.alwaysFree.body}
          </p>
        </div>
        <p className={css.fine}>
          {!open && `${PRICING_PAGE.closed} `}
          {PRICING_PAGE.payment}
          {legal && (
            <>
              {' '}
              <Link href="/terms-of-sale">Terms of sale</Link> and <Link href="/refunds">Refund policy</Link>.
            </>
          )}
        </p>
      </div>
    </main>
  );
}
