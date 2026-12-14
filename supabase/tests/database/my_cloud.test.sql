-- My Cloud's sealed sessions (#698, ADR-0069 §4): a person reads, saves, replaces and removes only their own row, sets
-- neither its owner nor its times, and nobody else (another person, a signed-out visitor) reaches it; the unlocks table
-- is reachable by no client; my_cloud_take_unlock() allows 10 unlocks an hour per person, then refuses; and
-- *Delete my brand data* or deleting the account removes the row and the unlocks. Run with `supabase test db`.
begin;
select plan(31);

-- Ana and Bo each save a session. Dan has an authenticator app.
insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-c000-0000000000c1', 'ana@my-cloud.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c000-0000000000c2', 'bo@my-cloud.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c000-0000000000c4', 'dan@my-cloud.test.xomoni.com', 'authenticated', 'authenticated');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000000c4', '00000000-0000-4000-c000-0000000000c4', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');

-- Claims for `who` at assurance level `aal`.
create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text, true);
end $$;
-- How many unlocks `who` has counted, read as the table owner.
create function pg_temp.unlocks_of(who uuid) returns integer language sql as $$
  select count(*)::integer from public.my_cloud_unlocks where user_id = who
$$;
grant execute on function pg_temp.session(text, text) to authenticated;

-- ── The owner ─────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-c000-0000000000c1', 'aal1');
select lives_ok($$ insert into public.my_cloud_sessions (sealed, key_version) values ('ana-sealed-1', 1) $$,
  'Ana saves her session, the owner taken from her sign-in');
select is((select user_id::text from public.my_cloud_sessions), '00000000-0000-4000-c000-0000000000c1',
  'and reads it back as hers');
select lives_ok(
  $$ insert into public.my_cloud_sessions (sealed, key_version) values ('ana-sealed-2', 2)
     on conflict (user_id) do update set sealed = excluded.sealed, key_version = excluded.key_version $$,
  'she replaces it with an upsert, as the website does');
select is((select sealed || ':' || key_version from public.my_cloud_sessions), 'ana-sealed-2:2', 'one row, the new one');
select throws_ok(
  $$ insert into public.my_cloud_sessions (user_id, sealed, key_version)
     values ('00000000-0000-4000-c000-0000000000c2', 'forged', 1) $$,
  '42501', null, 'she can''t name an owner, hers or anyone else''s');
select throws_ok($$ update public.my_cloud_sessions set created_at = now() - interval '1 year' $$, '42501', null,
  'nor set a time');
select throws_ok($$ insert into public.my_cloud_sessions (sealed, key_version) values ('x', 0) $$, '23514', null,
  'a key version must be positive');
select throws_ok(
  $$ update public.my_cloud_sessions set sealed = repeat('a', 16385) $$, '23514', null,
  'and a sealed value at most 16384 characters');

select pg_temp.session('00000000-0000-4000-c000-0000000000c2', 'aal1');
insert into public.my_cloud_sessions (sealed, key_version) values ('bo-sealed', 1);

-- ── Another person ────────────────────────────────────────────────────────────────────────────────
select is((select count(*)::integer from public.my_cloud_sessions), 1, 'Bo sees only his own row');
update public.my_cloud_sessions set sealed = 'bo-was-here' where user_id = '00000000-0000-4000-c000-0000000000c1';
delete from public.my_cloud_sessions where user_id = '00000000-0000-4000-c000-0000000000c1';
reset role;
select is(
  (select sealed from public.my_cloud_sessions where user_id = '00000000-0000-4000-c000-0000000000c1'), 'ana-sealed-2',
  'and can neither change nor delete Ana''s');

-- ── With an authenticator app, only at aal2 ───────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-c000-0000000000c4', 'aal1');
select throws_ok($$ insert into public.my_cloud_sessions (sealed, key_version) values ('dan', 1) $$, '42501', null,
  'Dan, with an app, can''t save at aal1');
select throws_ok($$ select public.my_cloud_take_unlock() $$, 'P0001',
  'Enter a code from your authenticator app first.', 'nor unlock');
select pg_temp.session('00000000-0000-4000-c000-0000000000c4', 'aal2');
select lives_ok($$ insert into public.my_cloud_sessions (sealed, key_version) values ('dan', 1) $$, 'at aal2 he saves');

-- ── Signed out ────────────────────────────────────────────────────────────────────────────────────
set local role anon;
select throws_ok($$ select * from public.my_cloud_sessions $$, '42501', null, 'anon can''t read the sessions');
select throws_ok($$ insert into public.my_cloud_sessions (sealed, key_version) values ('x', 1) $$, '42501', null,
  'nor write one');
select throws_ok($$ select public.my_cloud_take_unlock() $$, '42501', null, 'nor count an unlock');

-- ── The unlocks: reachable by no client ───────────────────────────────────────────────────────────
select throws_ok($$ select * from public.my_cloud_unlocks $$, '42501', null, 'anon can''t read the unlocks');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-c000-0000000000c1', 'aal1');
select throws_ok($$ select * from public.my_cloud_unlocks $$, '42501', null, 'nor can a signed-in person');
select throws_ok($$ insert into public.my_cloud_unlocks (user_id) values (auth.uid()) $$, '42501', null,
  'nor write one');
select throws_ok($$ delete from public.my_cloud_unlocks $$, '42501', null, 'nor clear their count');

-- ── 10 unlocks an hour ────────────────────────────────────────────────────────────────────────────
select is((select array_agg(public.my_cloud_take_unlock()) from generate_series(1, 10)),
  array_fill(true, array[10]), 'Ana unlocks 10 times');
select is(public.my_cloud_take_unlock(), false, 'the 11th is refused');
select is(public.my_cloud_take_unlock(), false, 'and so is the next');
reset role;
select is(pg_temp.unlocks_of('00000000-0000-4000-c000-0000000000c1'), 10, 'a refusal counts nothing');
update public.my_cloud_unlocks set at = now() - interval '61 minutes'
where id = (select min(id) from public.my_cloud_unlocks where user_id = '00000000-0000-4000-c000-0000000000c1');
set local role authenticated;
select is(public.my_cloud_take_unlock(), true, 'an hour after her first, she unlocks once more');
select pg_temp.session('00000000-0000-4000-c000-0000000000c2', 'aal1');
select is(public.my_cloud_take_unlock(), true, 'Ana''s count is hers alone: Bo unlocks');
reset role;
select is(pg_temp.unlocks_of('00000000-0000-4000-c000-0000000000c1'), 10, 'and the hour-old unlock was cleared');

-- ── Deleting ──────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-c000-0000000000c1', 'aal1');
select lives_ok($$ select public.brand_delete_my_data() $$, 'Ana deletes her brand data');
reset role;
select is(
  (select count(*)::integer from public.my_cloud_sessions where user_id = '00000000-0000-4000-c000-0000000000c1')
    + pg_temp.unlocks_of('00000000-0000-4000-c000-0000000000c1'),
  0, 'which removes her session and her unlocks');
select is((select count(*)::integer from public.my_cloud_sessions where user_id = '00000000-0000-4000-c000-0000000000c2')
    + pg_temp.unlocks_of('00000000-0000-4000-c000-0000000000c2'),
  2, 'and nothing of Bo''s');
delete from auth.users where id = '00000000-0000-4000-c000-0000000000c2';
select is((select count(*)::integer from public.my_cloud_sessions where user_id = '00000000-0000-4000-c000-0000000000c2')
    + pg_temp.unlocks_of('00000000-0000-4000-c000-0000000000c2'),
  0, 'deleting Bo''s account removes his session and unlocks');

select * from finish();
rollback;
