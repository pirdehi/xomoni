-- The console's users list with each account's brand stage and last brand activity (#545, ADR-0050): admin_users
-- takes a stage, returns `stage` and `brand_activity_at` on each row and sorts by the latter, refuses an unknown stage,
-- and, since a stage is brand data, writes `view_brand_users` to admin_audit on every call it answers and none it
-- refuses. brand_last_activity, which it reads, is the database's own. Also the bounds of admin_brand_users' pages and
-- stages, and the two lists agreeing. Run with `supabase test db`.
begin;
select plan(41);

-- Ada and Cy are super-admins; Cy has an authenticator app. Ben is tested, Eve has her book, Fay started, Gil only
-- signed up, Dee never came near the brand book.
insert into auth.users (id, email, aud, role, created_at, email_confirmed_at)
values
  ('00000000-0000-4000-b500-0000000000a1', 'ada@brand-users.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '60 days', now() - interval '60 days'),
  ('00000000-0000-4000-b500-0000000000a2', 'cy@brand-users.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '50 days', now() - interval '50 days'),
  ('00000000-0000-4000-b500-0000000000a3', 'ben@brand-users.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '30 days', now() - interval '30 days'),
  ('00000000-0000-4000-b500-0000000000a4', 'dee@brand-users.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '10 days', now() - interval '10 days'),
  ('00000000-0000-4000-b500-0000000000a5', 'eve@brand-users.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '20 days', now() - interval '20 days'),
  ('00000000-0000-4000-b500-0000000000a6', 'fay@brand-users.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '40 days', now() - interval '40 days'),
  ('00000000-0000-4000-b500-0000000000a7', 'gil@brand-users.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '7 days', now() - interval '7 days');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f500-0000000000a2', '00000000-0000-4000-b500-0000000000a2', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');
insert into public.app_admins (user_id, role)
values ('00000000-0000-4000-b500-0000000000a1', 'superadmin'), ('00000000-0000-4000-b500-0000000000a2', 'superadmin');

insert into public.brand_profiles (user_id, goal, role, career_stage, stage, consent_at, consent_version, updated_at)
values
  ('00000000-0000-4000-b500-0000000000a3', 'Be known for pastry', 'Pastry chef', 'Mid-career', 'tested',
   now() - interval '4 days', 'v1', now() - interval '4 days'),
  ('00000000-0000-4000-b500-0000000000a5', 'Grow my studio', 'Designer', 'Senior', 'book_ready',
   now() - interval '3 hours', 'v1', now() - interval '2 hours'),
  ('00000000-0000-4000-b500-0000000000a6', 'Find work', 'Writer', 'Early', 'started',
   now() - interval '5 days', 'v1', now() - interval '5 days'),
  ('00000000-0000-4000-b500-0000000000a7', null, null, null, 'signed_up', null, null, now() - interval '6 days');

-- Each kind of activity is someone's newest: Ben's an answer (stamped with the database's time, now), Eve's an event,
-- Fay's an interview message; Gil's coach message is older than his profile's change, which counts.
insert into public.brand_instruments (key, version, kind, active, definition)
values ('zz-users-likert', 1, 'likert', false, '{
  "key": "zz-users-likert", "version": 1, "kind": "likert", "title": "Users inventory", "intro": "Rate each.",
  "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
  "dimensions": [{"key": "sage", "name": "Sage", "description": "S."}],
  "items": [{"key": "q1", "text": "I look things up.", "dimension": "sage", "reverse": false}]}');
insert into public.brand_test_sessions (id, user_id, instrument_id, started_at)
values ('00000000-0000-4000-b510-0000000000a3', '00000000-0000-4000-b500-0000000000a3',
  (select id from public.brand_instruments where key = 'zz-users-likert'), now() - interval '2 hours');
insert into public.brand_test_answers (session_id, item_key, value)
values ('00000000-0000-4000-b510-0000000000a3', 'q1', '4');
insert into public.brand_events (user_id, kind, detail, created_at)
values
  ('00000000-0000-4000-b500-0000000000a3', 'started', '{}', now() - interval '4 days'),
  ('00000000-0000-4000-b500-0000000000a5', 'book_ready', '{}', now() - interval '30 minutes'),
  ('00000000-0000-4000-b500-0000000000a7', 'signed_up', '{}', now() - interval '8 days');
insert into public.brand_interview_turns (user_id, role, content, created_at)
values ('00000000-0000-4000-b500-0000000000a6', 'user', 'I write essays.', now() - interval '4 days');
insert into public.brand_coach_messages (user_id, role, content, in_domain, created_at)
values ('00000000-0000-4000-b500-0000000000a7', 'user', 'Hello?', true, now() - interval '9 days');

-- Claims for `who` at assurance level `aal`, signed in a minute ago.
create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', aal,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
grant execute on function pg_temp.session(text, text) to authenticated;

-- What each call returned, by name, to check after.
create temporary table views (name text primary key, body jsonb) on commit drop;
grant all on views to authenticated;
create function pg_temp.view(which text) returns jsonb language sql as $$
  select v.body from views v where v.name = which
$$;
-- The names of a page of accounts, in its order, without the shared domain.
create function pg_temp.names(page jsonb) returns text[] language sql as $$
  select coalesce(array_agg(split_part(r ->> 'email', '@', 1) order by i), '{}')
  from jsonb_array_elements(page -> 'rows') with ordinality as x (r, i)
$$;
grant execute on function pg_temp.view(text), pg_temp.names(jsonb) to authenticated;

-- ── The functions ────────────────────────────────────────────────────────────────────────────────
select ok(
  (select p.prosecdef and p.proconfig = array['search_path=""'] and p.provolatile = 'v'
     and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
   from pg_proc p where p.oid = 'public.admin_users(text, text, boolean, integer, integer, text)'::regprocedure),
  'admin_users runs as its owner with an empty search path, for signed-in people only, and may write (its log line)');
select is(
  (select count(*)::integer from pg_proc where pronamespace = 'public'::regnamespace and proname = 'admin_users'), 1,
  'the list without a stage is gone: one admin_users');
select ok(
  (select not p.prosecdef and p.proconfig = array['search_path=""']
     and not has_function_privilege('authenticated', p.oid, 'execute')
     and not has_function_privilege('anon', p.oid, 'execute')
   from pg_proc p where p.oid = 'public.brand_last_activity(uuid)'::regprocedure),
  'brand_last_activity is the database''s own: neither signed-in people nor anon call it');

-- ── Refused ──────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b500-0000000000a3', 'aal1');
select throws_ok($$ select public.admin_users() $$, '42501', 'Not allowed.', 'Ben can''t list the accounts');
select throws_ok($$ select public.admin_users(stage => 'tested') $$, '42501', 'Not allowed.', 'nor by stage');
select throws_ok($$ select public.brand_last_activity('00000000-0000-4000-b500-0000000000a5') $$, '42501', null,
  'nor read anyone''s last activity');
select pg_temp.session('00000000-0000-4000-b500-0000000000a2', 'aal1');
select throws_ok($$ select public.admin_users() $$, '42501', 'Not allowed.',
  'Cy, a super-admin with an app, can''t at aal1');
reset role;
set local role anon;
select throws_ok($$ select public.admin_users(stage => 'tested') $$, '42501', null, 'nor can anon');
reset role;
select is(
  (select count(*)::integer from public.admin_audit
   where actor in ('00000000-0000-4000-b500-0000000000a2', '00000000-0000-4000-b500-0000000000a3')
      or (actor is null and action = 'view_brand_users')),
  0, 'a refused call writes nothing to the log');

-- ── Ada, a super-admin without an app ────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b500-0000000000a1', 'aal1');
insert into views select 'all', public.admin_users('brand-users.test');
insert into views select 'tested', public.admin_users('brand-users.test', stage => 'tested');
insert into views select 'signed_up', public.admin_users('BRAND-USERS.test', stage => 'signed_up');
insert into views select 'edited', public.admin_users('brand-users.test', stage => 'book_edited');
insert into views select 'active_desc', public.admin_users('brand-users.test', 'brand_activity_at', true);
insert into views select 'active_asc', public.admin_users('brand-users.test', 'brand_activity_at', false);
insert into views select 'signed_up_page', public.admin_users('brand-users.test', 'email', false, 2, 1, 'signed_up');
insert into views select 'brand_list', public.admin_brand_users('brand-users.test', page_size => 100);
insert into views select 'brand_past_end', public.admin_brand_users('brand-users.test', null, 5, 3);
insert into views select 'brand_book_ready', public.admin_brand_users('brand-users.test', 'book_ready');

select throws_ok($$ select public.admin_users(stage => 'done') $$, '22023', 'No such stage.',
  'an unknown stage is refused');
select throws_ok($$ select public.admin_users(stage => 'Tested') $$, '22023', 'No such stage.',
  'a stage is its key, exactly');
select throws_ok($$ select public.admin_users(stage => '') $$, '22023', 'No such stage.', 'an empty one too');
select throws_ok($$ select public.admin_users(sort => 'brand_activity') $$, '22023', null,
  'a sort by anything but the six columns is refused');
select throws_ok($$ select public.admin_users(sort => 'stage') $$, '22023', null, 'the stage included');
select throws_ok($$ select public.admin_brand_users(page_size => 100, page_index => null) $$, '22023', null,
  'admin_brand_users refuses a page of no number');
select throws_ok($$ select public.admin_brand_user('not-a-uuid') $$, '22P02', null,
  'and admin_brand_user an id that isn''t one (the console reads it as no account)');
select throws_ok($$ select public.admin_brand_answers('not-a-uuid') $$, '22P02', null,
  'as admin_brand_answers does a test''s');
reset role;

-- Each list she opened is one line of the log, with what it asked for; the refused ones none.
select is(
  (select jsonb_agg(jsonb_build_array(a.action, a.target, a.detail) order by a.id)
   from public.admin_audit a where a.actor = '00000000-0000-4000-b500-0000000000a1'),
  '[["view_brand_users", null, {"search": "brand-users.test", "page_index": 0}],
    ["view_brand_users", null, {"search": "brand-users.test", "stage": "tested", "page_index": 0}],
    ["view_brand_users", null, {"search": "BRAND-USERS.test", "stage": "signed_up", "page_index": 0}],
    ["view_brand_users", null, {"search": "brand-users.test", "stage": "book_edited", "page_index": 0}],
    ["view_brand_users", null, {"search": "brand-users.test", "page_index": 0}],
    ["view_brand_users", null, {"search": "brand-users.test", "page_index": 0}],
    ["view_brand_users", null, {"search": "brand-users.test", "stage": "signed_up", "page_index": 1}],
    ["view_brand_users", null, {"search": "brand-users.test", "page_index": 0}],
    ["view_brand_users", null, {"search": "brand-users.test", "page_index": 3}],
    ["view_brand_users", null, {"search": "brand-users.test", "stage": "book_ready", "page_index": 0}]]'::jsonb,
  'every list Ada opened is in the log once, the console''s and the brand one''s alike; no refused one');

-- ── The users list's stage and last brand activity ───────────────────────────────────────────────
select is((pg_temp.view('all') ->> 'total')::integer, 7, 'the search finds the seven accounts of this test');
select is(pg_temp.names(pg_temp.view('all')), array['gil', 'dee', 'eve', 'ben', 'fay', 'cy', 'ada'],
  'by default still the newest account first');
select is(
  (select jsonb_object_agg(split_part(r ->> 'email', '@', 1), r -> 'stage')
   from jsonb_array_elements(pg_temp.view('all') -> 'rows') r),
  '{"ada": "signed_up", "cy": "signed_up", "ben": "tested", "dee": "signed_up", "eve": "book_ready",
    "fay": "started", "gil": "signed_up"}'::jsonb,
  'each row has its stage, signed_up without a profile');
select is(
  (select jsonb_object_agg(split_part(r ->> 'email', '@', 1), r -> 'brand_activity_at')
   from jsonb_array_elements(pg_temp.view('all') -> 'rows') r),
  jsonb_build_object('ada', null, 'cy', null, 'dee', null, 'ben', now(),
    'eve', now() - interval '30 minutes', 'fay', now() - interval '4 days', 'gil', now() - interval '6 days'),
  'and its last brand activity: an answer, an event, an interview message, a profile''s change, or none');
select ok(
  (select bool_and(r ?& array['id', 'email', 'created_at', 'last_sign_in_at', 'confirmed', 'providers', 'mfa', 'banned',
     'superadmin', 'devices', 'last_seen_at', 'jobs', 'tier', 'stage', 'brand_activity_at'])
   from jsonb_array_elements(pg_temp.view('all') -> 'rows') r),
  'with every column the list had before');

select is(pg_temp.names(pg_temp.view('tested')), array['ben'], 'filtered by a stage');
select is((pg_temp.view('tested') ->> 'total')::integer, 1, 'with the total of that stage');
select is(pg_temp.names(pg_temp.view('signed_up')), array['gil', 'dee', 'cy', 'ada'],
  'signed_up holds the accounts that never started too; the search ignores case');
select is(pg_temp.view('edited'), '{"total": 0, "rows": []}'::jsonb, 'a stage nobody is at: none, and a total of 0');
select is(
  jsonb_build_object('total', pg_temp.view('signed_up_page') -> 'total',
    'names', to_jsonb(pg_temp.names(pg_temp.view('signed_up_page')))),
  '{"total": 4, "names": ["dee", "gil"]}'::jsonb,
  'a stage, a sort and a page together');

select is(pg_temp.names(pg_temp.view('active_desc')), array['ben', 'eve', 'fay', 'gil', 'ada', 'cy', 'dee'],
  'by last brand activity, the most recent first and those with none last');
select is(pg_temp.names(pg_temp.view('active_asc')), array['gil', 'fay', 'eve', 'ben', 'ada', 'cy', 'dee'],
  'or the oldest first, those with none still last');

-- ── admin_brand_users' bounds, and the two lists agreeing ────────────────────────────────────────
select is(jsonb_array_length(pg_temp.view('brand_list') -> 'rows'), 7, 'admin_brand_users takes a page of 100');
select is(pg_temp.view('brand_past_end'), '{"total": 7, "rows": []}'::jsonb,
  'and a page past the end is empty, with the total');
select is(pg_temp.names(pg_temp.view('brand_book_ready')), array['eve'], 'its stage filter holds');
select is(
  (select jsonb_object_agg(r ->> 'id', jsonb_build_array(r -> 'stage', r -> 'last_activity_at'))
   from jsonb_array_elements(pg_temp.view('brand_list') -> 'rows') r),
  (select jsonb_object_agg(r ->> 'id', jsonb_build_array(r -> 'stage', r -> 'brand_activity_at'))
   from jsonb_array_elements(pg_temp.view('all') -> 'rows') r),
  'the console''s list and the brand list agree on every stage and last activity');
select is((pg_temp.names(pg_temp.view('brand_list')))[1:4], (pg_temp.names(pg_temp.view('active_desc')))[1:4],
  'and on the order by last activity, those with none aside');

-- ── brand_last_activity ──────────────────────────────────────────────────────────────────────────
select is(public.brand_last_activity('00000000-0000-4000-b500-0000000000a3'), now(),
  'Ben''s last activity is his answer');
select is(public.brand_last_activity('00000000-0000-4000-b500-0000000000a4'), null, 'Dee has none');
select is(public.brand_last_activity('00000000-0000-4000-b500-0000000000ff'), null, 'nor has nobody');

-- ── Cy, with her app, at aal2 ────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b500-0000000000a2', 'aal2');
select is(pg_temp.names(public.admin_users('brand-users.test', stage => 'started')), array['fay'],
  'Cy at aal2 lists by stage');
select is(
  (select jsonb_agg(jsonb_build_array(a.action, a.detail))
   from public.admin_audit a where a.actor = '00000000-0000-4000-b500-0000000000a2'),
  '[["view_brand_users", {"search": "brand-users.test", "stage": "started", "page_index": 0}]]'::jsonb,
  'and her list is in the log, which she may read');
reset role;

-- A look changes nothing of anyone's brand.
select is(
  (select jsonb_object_agg(user_id, stage) from public.brand_profiles
   where user_id::text like '00000000-0000-4000-b500-%'),
  '{"00000000-0000-4000-b500-0000000000a3": "tested", "00000000-0000-4000-b500-0000000000a5": "book_ready",
    "00000000-0000-4000-b500-0000000000a6": "started", "00000000-0000-4000-b500-0000000000a7": "signed_up"}'::jsonb,
  'every stage is as it was');

select * from finish();
rollback;
