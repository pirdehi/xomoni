-- The advanced level of the brand tests (#620, ADR-0042 as amended): the basic level is free; the advanced level of all
-- five tests and the advanced brand book are one purchase on Polar, not a subscription. It is valid for six months
-- from the purchase. After that it is out of date: the results stay readable, and a refresh, a second product at half
-- the price, opens it again for six months. The first beta buyers pay a founding price, a Polar discount the server
-- applies while seats are left; the number of seats (100) is kept here and enforced here.
--
-- As for the plan (20261123100000_billing.sql): the cloud keeps the order and nothing else about the payment (no email,
-- name, card, amount or event body), only the signed webhook writes, through apply_advanced_purchase_event(), which only
-- service_role may run, a person reads only their own orders, and deleting the account deletes them. No amount is
-- stored anywhere: prices live on Polar, set by the maintainer.

-- ── The orders: one row per one-time purchase ────────────────────────────────────────────────────
create table public.advanced_purchases (
  -- Polar's order id: the same order's later events (its refund) find it by this.
  order_id text primary key check (char_length(order_id) between 1 and 100),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- full: the advanced level bought; refresh: bought again at half the price once the first ran out.
  kind text not null check (kind in ('full', 'refresh')),
  -- Bought with the founding discount, by one of the first beta buyers.
  founding boolean not null default false,
  purchased_at timestamptz not null,
  -- Six calendar months after the purchase, in UTC (the website's `advancedValidUntil`, held to it here).
  valid_until timestamptz not null,
  -- A refund ends the level at once.
  refunded_at timestamptz,
  polar_customer_id text check (char_length(polar_customer_id) between 1 and 100),
  -- When Polar made the event this row comes from: an older one changes nothing.
  event_at timestamptz not null,
  updated_at timestamptz not null default now(),
  constraint advanced_purchases_six_months
    check (valid_until = ((purchased_at at time zone 'UTC') + interval '6 months') at time zone 'UTC'),
  constraint advanced_purchases_refund_after_purchase check (refunded_at is null or refunded_at >= purchased_at)
);

create index advanced_purchases_user_idx on public.advanced_purchases (user_id, purchased_at);

alter table public.advanced_purchases enable row level security;

create policy "Owners read their advanced purchases" on public.advanced_purchases
  for select to authenticated using ((select auth.uid()) = user_id);

-- As for the account's other data (ADR-0036): an account with an authenticator app reads it only at aal2.
create policy "Accounts with an authenticator app need aal2" on public.advanced_purchases
  as restrictive for select to authenticated
  using ((select public.mfa_satisfied()));

-- Read only: every write goes through apply_advanced_purchase_event().
grant select on public.advanced_purchases to authenticated;
grant select on public.advanced_purchases to service_role;

-- ── The founding offer: how many seats, and who holds one while they pay ─────────────────────────
-- The number of founding seats, beside the sales switch; the maintainer may change it from the SQL editor.
alter table public.billing_settings
  add column advanced_founding_cap integer not null default 100 check (advanced_founding_cap between 0 and 100000);
-- As for the switch (20261125180000): the admin role may change it, so the browser tests can fill the seats.
grant update (advanced_founding_cap) on public.billing_settings to service_role;

-- A seat held while a person is on Polar's checkout with the founding discount, so two people can't both take the last
-- seat. It lapses after an hour, the life of a checkout; a founding purchase replaces it.
create table public.advanced_founding_claims (
  user_id uuid primary key references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);

-- Row Level Security with no policy: nobody reads or writes the claims through the Data API.
alter table public.advanced_founding_claims enable row level security;
grant select on public.advanced_founding_claims to service_role;

-- The founding seats taken now: founding purchases not refunded, and live claims of people who haven't bought.
create function public.advanced_founding_taken() returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
    (select count(distinct p.user_id) from public.advanced_purchases p
     where p.founding and p.refunded_at is null)
    + (select count(*) from public.advanced_founding_claims c
       where c.expires_at > now()
         and not exists (select 1 from public.advanced_purchases p
                         where p.user_id = c.user_id and p.founding and p.refunded_at is null))
  )::integer
$$;

revoke execute on function public.advanced_founding_taken() from public, anon, authenticated;

-- Whether a founding seat is left, for the billing page's line about the founding price.
create function public.advanced_founding_open() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.advanced_founding_taken()
    < coalesce((select s.advanced_founding_cap from public.billing_settings s where s.id), 0)
$$;

revoke execute on function public.advanced_founding_open() from public, anon;
grant execute on function public.advanced_founding_open() to authenticated;

-- Holds a founding seat for the caller while they pay, or says none is left. Called by the website's checkout with the
-- person's own session, just before it asks Polar for a checkout with the founding discount. True when the caller
-- already holds a live seat (it is renewed) or a seat is free; false when every seat is taken, or the caller has an
-- order that wasn't refunded (the founding price is for a first purchase). Serialised, so the cap holds under races.
create function public.claim_advanced_founding_seat() returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cap integer;
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  perform public.require_second_factor();
  perform pg_advisory_xact_lock(hashtext('xomoni.advanced_founding'));

  if exists (select 1 from public.advanced_purchases p where p.user_id = me and p.refunded_at is null) then
    return false;
  end if;
  if exists (select 1 from public.advanced_founding_claims c where c.user_id = me and c.expires_at > now()) then
    update public.advanced_founding_claims set expires_at = now() + interval '1 hour' where user_id = me;
    return true;
  end if;
  cap := coalesce((select s.advanced_founding_cap from public.billing_settings s where s.id), 0);
  if public.advanced_founding_taken() >= cap then
    return false;
  end if;
  insert into public.advanced_founding_claims as c (user_id, expires_at) values (me, now() + interval '1 hour')
  on conflict on constraint advanced_founding_claims_pkey do update set expires_at = excluded.expires_at;
  return true;
end;
$$;

revoke execute on function public.claim_advanced_founding_seat() from public, anon;
grant execute on function public.claim_advanced_founding_seat() to authenticated;

-- ── The only writer: a webhook Polar signed ──────────────────────────────────────────────────────
-- Applies one of Polar's order events for the advanced level, already verified and parsed by the website's webhook
-- route (or by *Refresh*, which asks Polar for the account's orders). Each event takes effect once: a webhook id seen
-- before is `ignored`, an event older than the order's row is `stale`, as is one that names another account than the
-- order's, and an event for an account that no longer exists is `ignored`. A refund ends the level at once. An event
-- from more than 10 minutes in the future is refused, as for the plan.
create function public.apply_advanced_purchase_event(
  webhook_id text,
  event_type text,
  event_at timestamptz,
  order_id text,
  user_id uuid,
  kind text,
  purchased_at timestamptz,
  valid_until timestamptz,
  refunded boolean default false,
  founding boolean default false,
  polar_customer_id text default null
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  outcome text;
  changed integer;
begin
  if apply_advanced_purchase_event.webhook_id is null
     or char_length(apply_advanced_purchase_event.webhook_id) not between 1 and 200 then
    raise exception 'An event needs its webhook id.' using errcode = '22023', hint = 'bad_event';
  end if;
  if apply_advanced_purchase_event.event_type is null
     or apply_advanced_purchase_event.event_type !~ '^[a-z][a-z_.]{0,63}$' then
    raise exception 'An event needs its type.' using errcode = '22023', hint = 'bad_event';
  end if;
  if apply_advanced_purchase_event.event_at is null
     or apply_advanced_purchase_event.event_at > now() + interval '10 minutes' then
    raise exception 'An event needs a time that has come.' using errcode = '22023', hint = 'bad_event';
  end if;
  if apply_advanced_purchase_event.user_id is null or apply_advanced_purchase_event.order_id is null
     or apply_advanced_purchase_event.purchased_at is null then
    raise exception 'An event needs the order, the account and the purchase''s time.'
      using errcode = '22023', hint = 'bad_event';
  end if;

  -- The ledger first, shared with the plan's events: a repeat delivery stops here.
  insert into public.billing_events (webhook_id, type, result)
  values (apply_advanced_purchase_event.webhook_id, apply_advanced_purchase_event.event_type, 'applied')
  on conflict on constraint billing_events_pkey do nothing;
  get diagnostics changed = row_count;
  if changed = 0 then
    return 'ignored';
  end if;

  if not exists (select 1 from auth.users u where u.id = apply_advanced_purchase_event.user_id) then
    outcome := 'ignored';
  else
    insert into public.advanced_purchases as p (
      order_id, user_id, kind, founding, purchased_at, valid_until, refunded_at, polar_customer_id, event_at, updated_at
    ) values (
      apply_advanced_purchase_event.order_id, apply_advanced_purchase_event.user_id, apply_advanced_purchase_event.kind,
      coalesce(apply_advanced_purchase_event.founding, false), apply_advanced_purchase_event.purchased_at,
      apply_advanced_purchase_event.valid_until,
      case when apply_advanced_purchase_event.refunded then apply_advanced_purchase_event.event_at end,
      apply_advanced_purchase_event.polar_customer_id, apply_advanced_purchase_event.event_at, now()
    )
    on conflict on constraint advanced_purchases_pkey do update set
      kind = excluded.kind, founding = excluded.founding, purchased_at = excluded.purchased_at,
      valid_until = excluded.valid_until, refunded_at = excluded.refunded_at,
      polar_customer_id = excluded.polar_customer_id, event_at = excluded.event_at, updated_at = now()
    -- An older event changes nothing, and an order never moves to another account.
    where p.event_at <= excluded.event_at and p.user_id = excluded.user_id;
    get diagnostics changed = row_count;
    outcome := case when changed = 0 then 'stale' else 'applied' end;
    -- A founding purchase takes the seat its checkout held.
    if outcome = 'applied' then
      delete from public.advanced_founding_claims c where c.user_id = apply_advanced_purchase_event.user_id;
    end if;
  end if;

  update public.billing_events b set result = outcome where b.webhook_id = apply_advanced_purchase_event.webhook_id;
  return outcome;
end;
$$;

revoke execute on function public.apply_advanced_purchase_event(
  text, text, timestamptz, text, uuid, text, timestamptz, timestamptz, boolean, boolean, text
) from public, anon, authenticated;
grant execute on function public.apply_advanced_purchase_event(
  text, text, timestamptz, text, uuid, text, timestamptz, timestamptz, boolean, boolean, text
) to service_role;

-- ── The rule: whether the advanced level is open for an account ──────────────────────────────────
-- The same rule as the website's `advancedAccessOf` (modules/billing/domain/advanced.ts), for the database's own
-- functions (the tests' pages, #617): an order counts unless it was refunded, and a refresh counts only after a full
-- purchase that counts. `active` while the latest end is still ahead, `expired` once it has passed (exactly at
-- `valid_until`), when a refresh may be bought; `none` with no order that counts. Nobody calls it directly.
create function public.advanced_access_of(owner uuid) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with counting as (
    select p.* from public.advanced_purchases p
    where p.user_id = owner and p.refunded_at is null
      and (p.kind = 'full' or exists (
        select 1 from public.advanced_purchases f
        where f.user_id = owner and f.kind = 'full' and f.refunded_at is null and f.purchased_at <= p.purchased_at))
  ), latest as (
    select max(c.valid_until) as valid_until, coalesce(bool_or(c.founding and c.kind = 'full'), false) as founding,
           count(*) as orders
    from counting c
  )
  select case
    when l.orders = 0 then
      jsonb_build_object('state', 'none', 'valid_until', null, 'refresh_eligible', false, 'founding', false)
    when l.valid_until > now() then
      jsonb_build_object('state', 'active', 'valid_until', l.valid_until, 'refresh_eligible', false,
        'founding', l.founding)
    else
      jsonb_build_object('state', 'expired', 'valid_until', l.valid_until, 'refresh_eligible', true,
        'founding', l.founding)
  end
  from latest l
$$;

revoke execute on function public.advanced_access_of(uuid) from public, anon, authenticated;

-- Whether an account may take or read the advanced level now: an active purchase, or every account before sales open
-- (ADR-0042, decision 8: a preview). For the database's own functions; nobody calls it directly.
create function public.has_advanced_level(owner uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public.billing_live() or (public.advanced_access_of(owner) ->> 'state') = 'active'
$$;

revoke execute on function public.has_advanced_level(uuid) from public, anon, authenticated;

-- ── Reading one's own orders on the website ──────────────────────────────────────────────────────
-- The signed-in person's advanced orders, oldest first, with whether sales are open: the website works out the level
-- from them with the same rule. At aal2 for an account with an authenticator app, so a session short of it is refused
-- rather than told it has bought nothing.
create function public.my_advanced_purchases() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  perform public.require_second_factor();
  return jsonb_build_object(
    'purchases', coalesce((
      select jsonb_agg(jsonb_build_object(
        'order_id', p.order_id, 'kind', p.kind, 'founding', p.founding, 'purchased_at', p.purchased_at,
        'valid_until', p.valid_until, 'refunded_at', p.refunded_at) order by p.purchased_at, p.order_id)
      from public.advanced_purchases p where p.user_id = me), '[]'::jsonb),
    'billing_live', public.billing_live());
end;
$$;

revoke execute on function public.my_advanced_purchases() from public, anon;
grant execute on function public.my_advanced_purchases() to authenticated;
