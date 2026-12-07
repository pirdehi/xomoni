-- The advanced level of the brand tests (#620, ADR-0042 as amended): one purchase on Polar, valid six months, a refresh
-- once it ran out, a refund that ends it, and a founding price for the first beta buyers. Proves that the orders hold no
-- email, card or amount; that only service_role writes them, through apply_advanced_purchase_event(), once per webhook
-- and never undone by an older event; that the six months are held to the calendar; that the rule says none, active
-- and expired (at exactly six months) as the website's does; that each person reads only their own orders, at aal2
-- with an authenticator app; that the founding cap holds on the server; and that deleting the account deletes it all.
-- Run with `supabase test db`.
begin;
select plan(57);

-- Bea buys, Cal never does, Dan has an authenticator app, Eve and Fay want founding seats.
insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-a000-0000000006b1', 'bea@advanced.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-a000-0000000006b2', 'cal@advanced.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-a000-0000000006b3', 'dan@advanced.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-a000-0000000006b4', 'eve@advanced.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-a000-0000000006b5', 'fay@advanced.test.xomoni.com', 'authenticated', 'authenticated');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000006b3', '00000000-0000-4000-a000-0000000006b3', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');

-- Claims for `who` at assurance level `aal`, signed in a minute ago.
create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', aal,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
grant execute on function pg_temp.session(text, text) to authenticated;

-- Six calendar months after `at`, in UTC, as the website computes it.
create function pg_temp.six(at timestamptz) returns timestamptz language sql as $$
  select ((at at time zone 'UTC') + interval '6 months') at time zone 'UTC'
$$;
grant execute on function pg_temp.six(timestamptz) to service_role;

-- One of Polar's order events, as the webhook route passes it on.
create function pg_temp.order_event(id text, who uuid, ord text, kind text, bought timestamptz, at timestamptz,
  refunded boolean default false, founding boolean default false) returns text language sql as $$
  select public.apply_advanced_purchase_event(id, case when refunded then 'order.refunded' else 'order.paid' end, at,
    ord, who, kind, bought, pg_temp.six(bought), refunded, founding, 'cus_' || left(who::text, 8))
$$;
grant execute on function pg_temp.order_event(text, uuid, text, text, timestamptz, timestamptz, boolean, boolean)
  to service_role;

create function pg_temp.state(who uuid) returns text language sql as $$
  select public.advanced_access_of(who) ->> 'state'
$$;

-- ── What the tables hold, and who may reach them ─────────────────────────────────────────────────
select is_empty(
  $$ select table_name || '.' || column_name from information_schema.columns
     where table_schema = 'public' and table_name in ('advanced_purchases', 'advanced_founding_claims')
       and column_name ~ '(^|_)(email|name|address|card|amount|price|currency|handle|post|body|text|phone|ip)(_|$)' $$,
  'no column holds an email, a name, a card, an amount or X content');
select is_empty(
  $$ select table_name || ' ' || privilege_type from information_schema.role_table_grants
     where grantee = 'anon' and table_name in ('advanced_purchases', 'advanced_founding_claims') $$,
  'anon has no privilege on the orders or the seats');
select is(
  (select string_agg(table_name || ' ' || privilege_type, ', ')::text from information_schema.role_table_grants
   where grantee = 'authenticated' and table_name in ('advanced_purchases', 'advanced_founding_claims')),
  'advanced_purchases SELECT', 'a signed-in person may only read orders, and nothing of the seats');
select ok(
  has_function_privilege('service_role',
    'public.apply_advanced_purchase_event(text, text, timestamptz, text, uuid, text, timestamptz, timestamptz, boolean, boolean, text)',
    'execute')
  and not has_function_privilege('authenticated',
    'public.apply_advanced_purchase_event(text, text, timestamptz, text, uuid, text, timestamptz, timestamptz, boolean, boolean, text)',
    'execute')
  and not has_function_privilege('anon',
    'public.apply_advanced_purchase_event(text, text, timestamptz, text, uuid, text, timestamptz, timestamptz, boolean, boolean, text)',
    'execute'),
  'only service_role may apply an order');
select ok(
  not has_function_privilege('authenticated', 'public.advanced_access_of(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.has_advanced_level(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.advanced_founding_taken()', 'execute')
    and not has_function_privilege('anon', 'public.advanced_access_of(uuid)', 'execute'),
  'nobody asks for another account''s level, or the count of seats, directly');
select ok(
  has_function_privilege('authenticated', 'public.my_advanced_purchases()', 'execute')
    and has_function_privilege('authenticated', 'public.claim_advanced_founding_seat()', 'execute')
    and has_function_privilege('authenticated', 'public.advanced_founding_open()', 'execute')
    and not has_function_privilege('anon', 'public.my_advanced_purchases()', 'execute')
    and not has_function_privilege('anon', 'public.claim_advanced_founding_seat()', 'execute')
    and not has_function_privilege('anon', 'public.advanced_founding_open()', 'execute'),
  'a signed-in person reads their own orders and claims a seat; a visitor does neither');
select is((select advanced_founding_cap from public.billing_settings), 100, 'the founding offer has 100 seats');

-- ── The only writer ──────────────────────────────────────────────────────────────────────────────
set local role service_role;
select is(pg_temp.order_event('msg_a1', '00000000-0000-4000-a000-0000000006b1', 'ord_bea_1', 'full',
  now() - interval '10 days', now() - interval '10 days'), 'applied', 'a paid order is applied');
select is(pg_temp.order_event('msg_a1', '00000000-0000-4000-a000-0000000006b1', 'ord_bea_1', 'full',
  now() - interval '10 days', now() - interval '1 day', true), 'ignored',
  'the same webhook again is ignored, whatever it says now');
select is(pg_temp.order_event('msg_a0', '00000000-0000-4000-a000-0000000006b1', 'ord_bea_1', 'full',
  now() - interval '10 days', now() - interval '11 days'), 'stale', 'an older event than the order''s is stale');
select is(pg_temp.order_event('msg_a2', '00000000-0000-4000-a000-0000000006b2', 'ord_bea_1', 'full',
  now() - interval '10 days', now()), 'stale', 'an event can''t move an order to another account');
select is(pg_temp.order_event('msg_a3', '00000000-0000-4000-a000-0000000006ff', 'ord_ghost', 'full',
  now(), now()), 'ignored', 'an order for an account that doesn''t exist is ignored');
select is((select result from public.billing_events where webhook_id = 'msg_a3'), 'ignored',
  'and the shared ledger says so');
select throws_ok(
  $$ select pg_temp.order_event('msg_a4', '00000000-0000-4000-a000-0000000006b1', 'ord_future', 'full',
       now(), now() + interval '1 hour') $$,
  '22023', 'An event needs a time that has come.', 'an event from the future is refused');
select throws_ok(
  $$ select public.apply_advanced_purchase_event('msg_a5', 'order.paid', now(), 'ord_long', '00000000-0000-4000-a000-0000000006b1',
       'full', now() - interval '1 day', now() + interval '1 year') $$,
  '23514', null, 'a validity other than six months is refused');
select throws_ok(
  $$ select pg_temp.order_event('msg_a6', '00000000-0000-4000-a000-0000000006b1', 'ord_pass', 'pass', now(), now()) $$,
  '23514', null, 'a kind other than the level or its refresh is refused');
reset role;
select is((select user_id::text from public.advanced_purchases where order_id = 'ord_bea_1'),
  '00000000-0000-4000-a000-0000000006b1', 'the order stays with its account');
select is((select count(*)::integer from public.advanced_purchases where order_id in ('ord_ghost', 'ord_long')), 0,
  'and nothing refused was written');

-- ── Six calendar months ───────────────────────────────────────────────────────────────────────────
set local role service_role;
select is(pg_temp.order_event('msg_cal', '00000000-0000-4000-a000-0000000006b2', 'ord_cal_short', 'full',
  '2026-08-31T10:00:00Z', '2026-08-31T10:00:00Z', true), 'applied', 'a purchase on August 31 is taken');
reset role;
select is((select valid_until from public.advanced_purchases where order_id = 'ord_cal_short'),
  '2027-02-28T10:00:00Z'::timestamptz, 'and it ends on the last day of February, as the website says');

-- ── The rule: none, active, expired, refresh, refund ──────────────────────────────────────────────
select is(pg_temp.state('00000000-0000-4000-a000-0000000006b4'), 'none', 'an account that never bought has none');
select is(pg_temp.state('00000000-0000-4000-a000-0000000006b2'), 'none', 'nor does one whose only order was refunded');
select is(public.advanced_access_of('00000000-0000-4000-a000-0000000006b1'),
  jsonb_build_object('state', 'active', 'valid_until', pg_temp.six(now() - interval '10 days'),
    'refresh_eligible', false, 'founding', false),
  'a purchase ten days ago is active until six months after it, with no refresh to buy');

-- Bea's purchase moved back to exactly six months ago: it ends now.
update public.advanced_purchases set purchased_at = now() - interval '6 months',
  valid_until = pg_temp.six(now() - interval '6 months') where order_id = 'ord_bea_1';
select is(public.advanced_access_of('00000000-0000-4000-a000-0000000006b1') ->> 'state', 'expired',
  'a purchase made exactly six months ago has ended');
select is((public.advanced_access_of('00000000-0000-4000-a000-0000000006b1') ->> 'refresh_eligible')::boolean, true,
  'and a refresh may be bought');

set local role service_role;
select is(pg_temp.order_event('msg_r1', '00000000-0000-4000-a000-0000000006b1', 'ord_bea_2', 'refresh',
  now() - interval '1 minute', now() - interval '1 minute'), 'applied', 'a refresh is applied');
reset role;
select is(public.advanced_access_of('00000000-0000-4000-a000-0000000006b1') ->> 'state', 'active',
  'and the level is active again');
select is((public.advanced_access_of('00000000-0000-4000-a000-0000000006b1') ->> 'valid_until')::timestamptz,
  pg_temp.six(now() - interval '1 minute'), 'for six months from the refresh');

set local role service_role;
select is(pg_temp.order_event('msg_r2', '00000000-0000-4000-a000-0000000006b1', 'ord_bea_2', 'refresh',
  now() - interval '1 minute', now(), true), 'applied', 'the refresh''s refund is applied');
select is(pg_temp.order_event('msg_r3', '00000000-0000-4000-a000-0000000006b1', 'ord_bea_2', 'refresh',
  now() - interval '1 minute', now() - interval '1 minute'), 'stale', 'and its late paid event can''t undo it');
reset role;
select is(pg_temp.state('00000000-0000-4000-a000-0000000006b1'), 'expired',
  'a refunded refresh leaves the level out of date again');

set local role service_role;
select is(pg_temp.order_event('msg_f1', '00000000-0000-4000-a000-0000000006b5', 'ord_fay_refresh', 'refresh',
  now() - interval '1 day', now() - interval '1 day'), 'applied', 'a refresh with no purchase before it is recorded');
reset role;
select is(pg_temp.state('00000000-0000-4000-a000-0000000006b5'), 'none', 'but opens nothing');

-- ── The level for the database's own functions, with the sales switch ────────────────────────────
update public.billing_settings set live = false;
select ok(public.has_advanced_level('00000000-0000-4000-a000-0000000006b4'),
  'before sales open, every account has the level as a preview');
update public.billing_settings set live = true;
select ok(not public.has_advanced_level('00000000-0000-4000-a000-0000000006b4'),
  'once they open, an account that never bought hasn''t');
select ok(not public.has_advanced_level('00000000-0000-4000-a000-0000000006b1'), 'nor has one whose level ran out');

-- ── Each person reads their own orders ───────────────────────────────────────────────────────────
set local role authenticated;
do $$ begin perform pg_temp.session('00000000-0000-4000-a000-0000000006b1', 'aal1'); end $$;
select is((select count(*)::integer from public.advanced_purchases), 2, 'Bea reads her two orders');
select is(jsonb_array_length(public.my_advanced_purchases() -> 'purchases'), 2, 'and so does my_advanced_purchases()');
select is((public.my_advanced_purchases() -> 'purchases' -> 0 ->> 'order_id'), 'ord_bea_1', 'oldest first');
select is((public.my_advanced_purchases() ->> 'billing_live')::boolean, true, 'with whether sales are open');
select throws_ok($$ insert into public.advanced_purchases (order_id, user_id, kind, purchased_at, valid_until, event_at)
  values ('ord_free', '00000000-0000-4000-a000-0000000006b1', 'full', now(), now() + interval '6 months', now()) $$,
  '42501', null, 'she can''t write an order of her own');
select throws_ok($$ select public.apply_advanced_purchase_event('msg_x', 'order.paid', now(), 'ord_x',
  '00000000-0000-4000-a000-0000000006b1', 'full', now(), now() + interval '6 months') $$,
  '42501', null, 'nor call the webhook''s writer');
select throws_ok($$ update public.advanced_purchases set valid_until = now() + interval '10 years' $$,
  '42501', null, 'nor lengthen one');

do $$ begin perform pg_temp.session('00000000-0000-4000-a000-0000000006b2', 'aal1'); end $$;
select is((select count(*)::integer from public.advanced_purchases where user_id = '00000000-0000-4000-a000-0000000006b1'), 0,
  'Cal reads none of Bea''s orders');
select ok(not (public.my_advanced_purchases()::text ~ 'ord_bea'), 'and my_advanced_purchases() gives him only his own');

do $$ begin perform pg_temp.session('00000000-0000-4000-a000-0000000006b3', 'aal1'); end $$;
select throws_ok($$ select public.my_advanced_purchases() $$, 'P0001', null,
  'an account with an authenticator app is refused below aal2, never told it bought nothing');

reset role;
set local role anon;
select throws_ok($$ select count(*) from public.advanced_purchases $$, '42501', null, 'a visitor reads no order');
reset role;

-- ── The founding seats, held on the server ───────────────────────────────────────────────────────
update public.billing_settings set advanced_founding_cap = 2;
set local role authenticated;
do $$ begin perform pg_temp.session('00000000-0000-4000-a000-0000000006b4', 'aal1'); end $$;
select ok(public.claim_advanced_founding_seat(), 'Eve holds the first of two seats');
select ok(public.claim_advanced_founding_seat(), 'and asking again keeps the same seat');
do $$ begin perform pg_temp.session('00000000-0000-4000-a000-0000000006b2', 'aal1'); end $$;
select ok(public.claim_advanced_founding_seat(), 'Cal, whose only order was refunded, holds the second');
select ok(not public.advanced_founding_open(), 'every seat is taken');
do $$ begin perform pg_temp.session('00000000-0000-4000-a000-0000000006b1', 'aal1'); end $$;
select ok(not public.claim_advanced_founding_seat(), 'Bea has bought before: the founding price isn''t hers');
reset role;

-- Eve pays with the founding discount: her seat becomes her purchase. Cal's hold lapses.
set local role service_role;
select is(pg_temp.order_event('msg_e1', '00000000-0000-4000-a000-0000000006b4', 'ord_eve_1', 'full', now(), now(),
  false, true), 'applied', 'a founding purchase is applied');
reset role;
select is((select count(*)::integer from public.advanced_founding_claims where user_id = '00000000-0000-4000-a000-0000000006b4'),
  0, 'and takes the seat its checkout held');
update public.advanced_founding_claims set expires_at = now() - interval '1 second'
  where user_id = '00000000-0000-4000-a000-0000000006b2';
select is(public.advanced_founding_taken(), 1, 'a hold past its hour frees its seat');
update public.billing_settings set advanced_founding_cap = 1;
set local role authenticated;
do $$ begin perform pg_temp.session('00000000-0000-4000-a000-0000000006b2', 'aal1'); end $$;
select ok(not public.claim_advanced_founding_seat(), 'once the cap is reached, no seat is held');
reset role;

-- ── Deleting the account deletes its orders and its seat ─────────────────────────────────────────
delete from auth.users where id in ('00000000-0000-4000-a000-0000000006b1', '00000000-0000-4000-a000-0000000006b4');
select is((select count(*)::integer from public.advanced_purchases
  where user_id in ('00000000-0000-4000-a000-0000000006b1', '00000000-0000-4000-a000-0000000006b4')), 0,
  'deleting an account deletes its orders');

select * from finish();
rollback;
