-- The super-admin's view of the brand book (#539, ADR-0050): admin_brand_users, admin_brand_user, admin_brand_answers
-- and admin_brand_funnel refuse anyone but a super-admin whose session meets the two-step rule, as the console's
-- admin_* functions do, and every view they give is written to admin_audit in the same call, a missing account or test
-- included. A refused call writes nothing. Run with `supabase test db`.
--
-- One snapshot for the whole test: the funnel is compared before and after the seed, and the local stack may hold
-- other accounts, or be used by other tests at the same time.
begin isolation level repeatable read;
select plan(66);

-- Ada and Cy are super-admins; Cy has an authenticator app. The others are added after the first funnel below.
insert into auth.users (id, email, aud, role, created_at, email_confirmed_at)
values
  ('00000000-0000-4000-b000-0000000000a1', 'ada@brand-admin.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '60 days', now() - interval '60 days'),
  ('00000000-0000-4000-b000-0000000000a2', 'cy@brand-admin.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '50 days', now() - interval '50 days');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000000a2', '00000000-0000-4000-b000-0000000000a2', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');
insert into public.app_admins (user_id, role)
values ('00000000-0000-4000-b000-0000000000a1', 'superadmin'), ('00000000-0000-4000-b000-0000000000a2', 'superadmin');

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
-- The names of a page of admin_brand_users(), in its order, without the shared domain.
create function pg_temp.names(page jsonb) returns text[] language sql as $$
  select coalesce(array_agg(split_part(r ->> 'email', '@', 1) order by i), '{}')
  from jsonb_array_elements(page -> 'rows') with ordinality as x (r, i)
$$;
-- How much each stage's `accounts` and `reached` rose between the funnel before and after the seed.
create function pg_temp.funnel_rise() returns jsonb language sql as $$
  select jsonb_object_agg(a.s ->> 'stage', jsonb_build_array(
      (a.s ->> 'accounts')::integer - (b.s ->> 'accounts')::integer,
      (a.s ->> 'reached')::integer - (b.s ->> 'reached')::integer))
  from (select x.s, x.n from views v, jsonb_array_elements(v.body -> 'stages') with ordinality as x (s, n)
        where v.name = 'funnel_after') a
  join (select x.s, x.n from views v, jsonb_array_elements(v.body -> 'stages') with ordinality as x (s, n)
        where v.name = 'funnel_before') b on b.n = a.n
$$;
grant execute on function pg_temp.view(text), pg_temp.names(jsonb), pg_temp.funnel_rise() to authenticated;

-- ── The functions ────────────────────────────────────────────────────────────────────────────────
select is(
  (select string_agg(p.proname::text, ', ' order by p.proname)
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_brand\_%'
     and p.prosecdef and p.proconfig = array['search_path=""']
     and has_function_privilege('authenticated', p.oid, 'execute')
     and not has_function_privilege('anon', p.oid, 'execute')),
  'admin_brand_answers, admin_brand_funnel, admin_brand_raters, admin_brand_user, admin_brand_users',
  'the five brand views (with the raters'' view, #619) run as their owner with an empty search path, for signed-in people only');
select throws_ok(
  $$ insert into public.admin_audit (action) values ('view_brand_secrets') $$, '23514', null,
  'the log takes only the actions it knows');

-- ── The funnel, before the seed ──────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000a1', 'aal1');
insert into views select 'funnel_before', public.admin_brand_funnel();
reset role;

-- Ben has tested: two tests done and one in progress, an interview, an analysis, coach messages and AI usage.
-- Dee never started. Eve has her brand book: two versions, the edited one shown, and two section jobs. Fay started.
insert into auth.users (id, email, aud, role, created_at, email_confirmed_at)
values
  ('00000000-0000-4000-b000-0000000000a3', 'ben@brand-admin.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '30 days', now() - interval '30 days'),
  ('00000000-0000-4000-b000-0000000000a4', 'dee@brand-admin.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '10 days', now() - interval '10 days'),
  ('00000000-0000-4000-b000-0000000000a5', 'eve@brand-admin.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '20 days', now() - interval '20 days'),
  ('00000000-0000-4000-b000-0000000000a6', 'fay@brand-admin.test.xomoni.com', 'authenticated', 'authenticated',
   now() - interval '40 days', now() - interval '40 days');
insert into public.brand_profiles (user_id, goal, role, career_stage, stage, consent_at, consent_version, updated_at)
values
  ('00000000-0000-4000-b000-0000000000a3', 'Be known for pastry', 'Pastry chef', 'Mid-career', 'tested',
   now() - interval '4 days', 'v1', now() - interval '4 days'),
  ('00000000-0000-4000-b000-0000000000a5', 'Grow my studio', 'Designer', 'Senior', 'book_ready',
   now() - interval '3 hours', 'v1', now() - interval '2 hours'),
  ('00000000-0000-4000-b000-0000000000a6', 'Find work', 'Writer', 'Early', 'started',
   now() - interval '5 days', 'v1', now() - interval '5 days');

-- Two instruments of this test's own, inactive so no other reader lists them.
insert into public.brand_instruments (key, version, kind, active, definition)
values
  ('zz-admin-likert', 1, 'likert', false, '{
    "key": "zz-admin-likert", "version": 1, "kind": "likert", "title": "Admin inventory", "intro": "Rate each.",
    "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
    "dimensions": [{"key": "sage", "name": "Sage", "description": "S."}, {"key": "hero", "name": "Hero", "description": "H."}],
    "items": [
      {"key": "q1", "text": "I look things up.", "dimension": "sage", "reverse": false},
      {"key": "q2", "text": "I avoid reading.", "dimension": "sage", "reverse": true},
      {"key": "q3", "text": "I like a challenge.", "dimension": "hero", "reverse": false}]}'),
  ('zz-admin-questions', 1, 'questionnaire', false, '{
    "key": "zz-admin-questions", "version": 1, "kind": "questionnaire", "title": "Admin questions", "intro": "About you.",
    "items": [{"key": "role", "text": "What do you do?", "type": "text", "required": true, "maxLength": 100}]}');

insert into public.brand_test_sessions (id, user_id, instrument_id, started_at)
values
  ('00000000-0000-4000-b100-0000000001a3', '00000000-0000-4000-b000-0000000000a3',
   (select id from public.brand_instruments where key = 'zz-admin-likert'), now() - interval '3 days 1 hour'),
  ('00000000-0000-4000-b100-0000000002a3', '00000000-0000-4000-b000-0000000000a3',
   (select id from public.brand_instruments where key = 'zz-admin-questions'), now() - interval '2 days');
-- Answered out of the instrument's order, so the answers view's order is the instrument's.
insert into public.brand_test_answers (session_id, item_key, value)
values
  ('00000000-0000-4000-b100-0000000001a3', 'q3', '4'),
  ('00000000-0000-4000-b100-0000000001a3', 'q1', '5'),
  ('00000000-0000-4000-b100-0000000001a3', 'q2', '2'),
  ('00000000-0000-4000-b100-0000000002a3', 'role', '"Pastry chef in Lyon"');
update public.brand_test_sessions set status = 'completed', completed_at = started_at + interval '10 minutes'
where id in ('00000000-0000-4000-b100-0000000001a3', '00000000-0000-4000-b100-0000000002a3');
insert into public.brand_test_results (session_id, scores)
values
  ('00000000-0000-4000-b100-0000000001a3', '{"dimensions": {"sage": 87.5, "hero": 75.0}}'),
  ('00000000-0000-4000-b100-0000000002a3', '{}');
-- A retake in progress.
insert into public.brand_test_sessions (id, user_id, instrument_id, started_at)
values ('00000000-0000-4000-b100-0000000003a3', '00000000-0000-4000-b000-0000000000a3',
  (select id from public.brand_instruments where key = 'zz-admin-likert'), now() - interval '1 day');
insert into public.brand_test_answers (session_id, item_key, value)
values ('00000000-0000-4000-b100-0000000003a3', 'q1', '3');

insert into public.brand_events (user_id, kind, detail, created_at)
values
  ('00000000-0000-4000-b000-0000000000a3', 'started', '{"consent_version": "v1"}', now() - interval '4 days'),
  ('00000000-0000-4000-b000-0000000000a3', 'test_started', '{}', now() - interval '3 days 1 hour'),
  ('00000000-0000-4000-b000-0000000000a3', 'test_completed', '{}', now() - interval '3 days'),
  ('00000000-0000-4000-b000-0000000000a3', 'analysis_saved', '{"kind": "archetype"}', now() - interval '1 day'),
  ('00000000-0000-4000-b000-0000000000a5', 'started', '{}', now() - interval '3 hours'),
  ('00000000-0000-4000-b000-0000000000a5', 'book_ready', '{}', now() - interval '1 hour');
insert into public.brand_interview_turns (user_id, role, content, created_at)
values
  ('00000000-0000-4000-b000-0000000000a3', 'assistant', 'What do you bake best?', now() - interval '2 days 2 hours'),
  ('00000000-0000-4000-b000-0000000000a3', 'user', 'Croissants.', now() - interval '2 days 1 hour'),
  ('00000000-0000-4000-b000-0000000000a6', 'user', 'I write essays.', now() - interval '4 days');
insert into public.brand_analyses (user_id, kind, inputs, content, model, prompt_version, created_at)
values ('00000000-0000-4000-b000-0000000000a3', 'archetype', '{"primary": "sage"}', '{"text": "A Sage at heart."}',
  'glm-4.7-flash', 2, now() - interval '1 day');
insert into public.brand_coach_messages (user_id, role, content, in_domain, created_at)
values
  ('00000000-0000-4000-b000-0000000000a3', 'user', 'How do I sound warmer?', true, now() - interval '20 hours'),
  ('00000000-0000-4000-b000-0000000000a3', 'assistant', 'Tell one story a week.', null, now() - interval '19 hours');
insert into public.brand_ai_usage (user_id, purpose, model, tokens_in, tokens_out, ms, ok, created_at)
values
  ('00000000-0000-4000-b000-0000000000a3', 'analysis.archetype', 'glm-4.7-flash', 200, 50, 900, true,
   now() - interval '2 days'),
  ('00000000-0000-4000-b000-0000000000a3', 'coach', 'glm-4.7-flash', 100, 20, 30000, false, now());

insert into public.brand_books (id, user_id, title, created_at)
values ('00000000-0000-4000-b200-0000000000a5', '00000000-0000-4000-b000-0000000000a5', 'Eve''s book',
  now() - interval '2 hours');
insert into public.brand_book_versions (id, book_id, sections, source, created_at)
values
  ('00000000-0000-4000-b300-0000000001a5', '00000000-0000-4000-b200-0000000000a5',
   '[{"key": "cover", "title": "Cover", "blocks": [{"type": "heading", "text": "Generated"}]}]', 'generated',
   now() - interval '90 minutes'),
  ('00000000-0000-4000-b300-0000000002a5', '00000000-0000-4000-b200-0000000000a5',
   '[{"key": "cover", "title": "Cover", "blocks": [{"type": "heading", "text": "Edited by Eve"}]}]', 'edited',
   now() - interval '30 minutes');
update public.brand_books set current_version_id = '00000000-0000-4000-b300-0000000002a5'
where id = '00000000-0000-4000-b200-0000000000a5';
-- Out of the book's order, so the jobs' order is the book's.
insert into public.brand_book_sections_jobs (book_id, section_key, status, attempts, error, section)
values
  ('00000000-0000-4000-b200-0000000000a5', 'at-a-glance', 'failed', 2, 'Timed out', null),
  ('00000000-0000-4000-b200-0000000000a5', 'cover', 'done', 1, null,
   '{"key": "cover", "title": "Cover", "blocks": []}');

-- ── Refused: not a super-admin, or one below aal2 with an app, or signed out ─────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000a3', 'aal1');
select throws_ok($$ select public.admin_brand_users() $$, '42501', 'Not allowed.', 'Ben can''t list the brands');
select throws_ok($$ select public.admin_brand_user('00000000-0000-4000-b000-0000000000a5') $$, '42501', 'Not allowed.',
  'nor read Eve''s');
select throws_ok($$ select public.admin_brand_answers('00000000-0000-4000-b100-0000000001a3') $$, '42501',
  'Not allowed.', 'nor read the answers of a test, even his own');
select throws_ok($$ select public.admin_brand_funnel() $$, '42501', 'Not allowed.', 'nor the funnel');

select pg_temp.session('00000000-0000-4000-b000-0000000000a2', 'aal1');
select throws_ok($$ select public.admin_brand_users() $$, '42501', 'Not allowed.',
  'Cy, a super-admin with an app, can''t list the brands at aal1');
select throws_ok($$ select public.admin_brand_user('00000000-0000-4000-b000-0000000000a3') $$, '42501', 'Not allowed.',
  'nor read one');
select throws_ok($$ select public.admin_brand_answers('00000000-0000-4000-b100-0000000001a3') $$, '42501',
  'Not allowed.', 'nor the answers');
select throws_ok($$ select public.admin_brand_funnel() $$, '42501', 'Not allowed.', 'nor the funnel');

reset role;
set local role anon;
select throws_ok($$ select public.admin_brand_users() $$, '42501', null, 'anon can''t call the brands list');
select throws_ok($$ select public.admin_brand_user('00000000-0000-4000-b000-0000000000a3') $$, '42501', null,
  'nor one brand');
select throws_ok($$ select public.admin_brand_answers('00000000-0000-4000-b100-0000000001a3') $$, '42501', null,
  'nor the answers');
select throws_ok($$ select public.admin_brand_funnel() $$, '42501', null, 'nor the funnel');

reset role;
select is(
  (select count(*)::integer from public.admin_audit
   where (actor is null and action like 'view\_brand%')
      or actor in ('00000000-0000-4000-b000-0000000000a2', '00000000-0000-4000-b000-0000000000a3')),
  0, 'a refused call writes nothing to the log');

-- ── Ada, a super-admin without an app, at aal1 ───────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000a1', 'aal1');
insert into views select 'funnel_after', public.admin_brand_funnel();
insert into views select 'users', public.admin_brand_users('brand-admin.test');
insert into views select 'users_signed_up', public.admin_brand_users('brand-admin.test', 'signed_up');
insert into views select 'users_tested', public.admin_brand_users(search => 'BRAND-ADMIN.test', stage => 'tested');
insert into views select 'users_page', public.admin_brand_users('brand-admin.test', null, 2, 1);
insert into views select 'ben', public.admin_brand_user('00000000-0000-4000-b000-0000000000a3');
insert into views select 'eve', public.admin_brand_user('00000000-0000-4000-b000-0000000000a5');
insert into views select 'dee', public.admin_brand_user('00000000-0000-4000-b000-0000000000a4');
insert into views select 'nobody', public.admin_brand_user('00000000-0000-4000-b000-0000000000ff');
insert into views select 'answers_likert', public.admin_brand_answers('00000000-0000-4000-b100-0000000001a3');
insert into views select 'answers_questions', public.admin_brand_answers('00000000-0000-4000-b100-0000000002a3');
insert into views select 'answers_none', public.admin_brand_answers('00000000-0000-4000-b100-0000000000ff');

select throws_ok($$ select public.admin_brand_users(stage => 'done') $$, '22023', null, 'an unknown stage is refused');
select throws_ok($$ select public.admin_brand_users(page_size => 0) $$, '22023', null, 'so is a page of no accounts');
select throws_ok($$ select public.admin_brand_users(page_size => 101) $$, '22023', null, 'or of more than 100');
select throws_ok($$ select public.admin_brand_users(page_size => null) $$, '22023', null, 'or of no size');
select throws_ok($$ select public.admin_brand_users(page_index => -1) $$, '22023', null, 'or a page before the first');
reset role;

-- Each view is one line of the log, in the order she looked, with whom and what; a refused input writes none.
select is(
  (select jsonb_agg(jsonb_build_array(a.action, a.target, a.detail) order by a.id)
   from public.admin_audit a where a.actor = '00000000-0000-4000-b000-0000000000a1'),
  '[["view_brand_funnel", null, {}],
    ["view_brand_funnel", null, {}],
    ["view_brand_users", null, {"search": "brand-admin.test", "page_index": 0}],
    ["view_brand_users", null, {"search": "brand-admin.test", "stage": "signed_up", "page_index": 0}],
    ["view_brand_users", null, {"search": "BRAND-ADMIN.test", "stage": "tested", "page_index": 0}],
    ["view_brand_users", null, {"search": "brand-admin.test", "page_index": 1}],
    ["view_brand", "00000000-0000-4000-b000-0000000000a3", {}],
    ["view_brand", "00000000-0000-4000-b000-0000000000a5", {}],
    ["view_brand", "00000000-0000-4000-b000-0000000000a4", {}],
    ["view_brand", "00000000-0000-4000-b000-0000000000ff", {}],
    ["view_brand_answers", "00000000-0000-4000-b000-0000000000a3",
     {"session_id": "00000000-0000-4000-b100-0000000001a3"}],
    ["view_brand_answers", "00000000-0000-4000-b000-0000000000a3",
     {"session_id": "00000000-0000-4000-b100-0000000002a3"}],
    ["view_brand_answers", null, {"session_id": "00000000-0000-4000-b100-0000000000ff"}]]'::jsonb,
  'every view Ada opened is in the log, once, with its account or test, a missing one too');

-- ── The users list ───────────────────────────────────────────────────────────────────────────────
select is((pg_temp.view('users') ->> 'total')::integer, 6, 'the search finds the six accounts of this test');
select is(pg_temp.names(pg_temp.view('users')), array['ben', 'eve', 'fay', 'dee', 'cy', 'ada'],
  'most recent brand activity first; accounts with none last, newest account first');
select is(
  (select jsonb_object_agg(split_part(r ->> 'email', '@', 1), jsonb_build_array(r -> 'stage', r -> 'stage_rank'))
   from jsonb_array_elements(pg_temp.view('users') -> 'rows') r),
  '{"ben": ["tested", 3], "eve": ["book_ready", 6], "fay": ["started", 1], "dee": ["signed_up", 0],
    "cy": ["signed_up", 0], "ada": ["signed_up", 0]}'::jsonb,
  'each account''s stage, at signed_up without a profile');
select is(
  (select jsonb_object_agg(split_part(r ->> 'email', '@', 1), jsonb_build_array(r -> 'tests_completed', r -> 'has_book',
      r -> 'consent_at' <> 'null'::jsonb))
   from jsonb_array_elements(pg_temp.view('users') -> 'rows') r),
  '{"ben": [2, false, true], "eve": [0, true, true], "fay": [0, false, true], "dee": [0, false, false],
    "cy": [0, false, false], "ada": [0, false, false]}'::jsonb,
  'the tests each finished, whether they have a book, and whether they consented');
select is(
  (select jsonb_object_agg(split_part(r ->> 'email', '@', 1), r -> 'last_activity_at')
   from jsonb_array_elements(pg_temp.view('users') -> 'rows') r
   where split_part(r ->> 'email', '@', 1) in ('ben', 'eve', 'fay', 'dee')),
  jsonb_build_object('ben', now(), 'eve', now() - interval '1 hour', 'fay', now() - interval '4 days', 'dee', null),
  'the last activity: an answer, an event, an interview message, or nothing at all');
select is(pg_temp.names(pg_temp.view('users_signed_up')), array['dee', 'cy', 'ada'],
  'filtered by a stage, the accounts that never started are at signed_up');
select is(pg_temp.names(pg_temp.view('users_tested')), array['ben'], 'the search ignores case, and the filter holds');
select is(
  jsonb_build_object('total', pg_temp.view('users_page') -> 'total', 'names', to_jsonb(pg_temp.names(pg_temp.view('users_page')))),
  '{"total": 6, "names": ["fay", "dee"]}'::jsonb, 'a page at a time, with the total of every page');

-- ── One account ──────────────────────────────────────────────────────────────────────────────────
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.view('ben')) k),
  array['ai_usage', 'analyses', 'books', 'coach', 'consents', 'created_at', 'email', 'events', 'id', 'interview', 'profile', 'stage',
    'tests'],
  'one account''s brand has its parts');
select is((pg_temp.view('ben') -> 'profile') - 'consent_at' - 'updated_at',
  '{"goal": "Be known for pastry", "role": "Pastry chef", "career_stage": "Mid-career", "stage": "tested",
    "consent_version": "v1"}'::jsonb,
  'its profile');
select is(pg_temp.view('ben') ->> 'stage', 'tested', 'its stage');
select is(
  (select jsonb_agg(e ->> 'kind' order by i) from jsonb_array_elements(pg_temp.view('ben') -> 'events') with ordinality as x (e, i)),
  '["analysis_saved", "test_completed", "test_started", "started"]'::jsonb, 'its timeline, newest first');
select is(
  (select jsonb_agg(jsonb_build_array(t #>> '{instrument,key}', t ->> 'status', t -> 'answers', t -> 'scores') order by i)
   from jsonb_array_elements(pg_temp.view('ben') -> 'tests') with ordinality as x (t, i)),
  '[["zz-admin-likert", "in_progress", 1, null],
    ["zz-admin-questions", "completed", 1, {}],
    ["zz-admin-likert", "completed", 3, {"dimensions": {"sage": 87.5, "hero": 75.0}}]]'::jsonb,
  'its tests, newest first, with their scores and how many answers');
select ok(strpos(pg_temp.view('ben')::text, 'Pastry chef in Lyon') = 0
    and strpos(pg_temp.view('ben')::text, '"item_key"') = 0,
  'but not the answers themselves, which come on demand');
select is(
  (select jsonb_agg(jsonb_build_array(t ->> 'role', t ->> 'content') order by i)
   from jsonb_array_elements(pg_temp.view('ben') -> 'interview') with ordinality as x (t, i)),
  '[["assistant", "What do you bake best?"], ["user", "Croissants."]]'::jsonb, 'its interview, in order');
select is(
  (select jsonb_agg(a - 'id' - 'created_at') from jsonb_array_elements(pg_temp.view('ben') -> 'analyses') a),
  '[{"kind": "archetype", "inputs": {"primary": "sage"}, "content": {"text": "A Sage at heart."},
     "model": "glm-4.7-flash", "prompt_version": 2}]'::jsonb,
  'its analyses');
select is(
  (select jsonb_agg(jsonb_build_array(m ->> 'role', m ->> 'content', m -> 'in_domain') order by i)
   from jsonb_array_elements(pg_temp.view('ben') -> 'coach') with ordinality as x (m, i)),
  '[["user", "How do I sound warmer?", true], ["assistant", "Tell one story a week.", null]]'::jsonb,
  'its coach messages, in order, with the guardrail''s answer');
select is(pg_temp.view('ben') -> 'books', '[]'::jsonb, 'no book yet');
select is((pg_temp.view('ben') -> 'ai_usage') - 'last_at',
  '{"calls": 2, "failed": 1, "today": 1, "tokens_in": 300, "tokens_out": 70}'::jsonb,
  'and a summary of its AI usage');
select is((pg_temp.view('ben') #>> '{ai_usage,last_at}')::timestamptz, now(), 'with its last call');

select is(
  (pg_temp.view('eve') -> 'books' -> 0) - 'id' - 'created_at' - 'updated_at' - 'current' - 'versions' - 'jobs',
  '{"title": "Eve''s book"}'::jsonb, 'Eve''s book');
select is((pg_temp.view('eve') #> '{books,0,current}') - 'created_at',
  '{"id": "00000000-0000-4000-b300-0000000002a5", "source": "edited",
    "sections": [{"key": "cover", "title": "Cover", "blocks": [{"type": "heading", "text": "Edited by Eve"}]}]}'::jsonb,
  'its current version, whole');
select is(
  (select jsonb_agg(jsonb_build_array(v ->> 'id', v ->> 'source') order by i)
   from jsonb_array_elements(pg_temp.view('eve') #> '{books,0,versions}') with ordinality as x (v, i)),
  '[["00000000-0000-4000-b300-0000000002a5", "edited"], ["00000000-0000-4000-b300-0000000001a5", "generated"]]'::jsonb,
  'the list of its versions, newest first, without their sections');
select is(
  (select jsonb_agg(j - 'updated_at' order by i)
   from jsonb_array_elements(pg_temp.view('eve') #> '{books,0,jobs}') with ordinality as x (j, i)),
  '[{"section_key": "cover", "status": "done", "attempts": 1, "error": null},
    {"section_key": "at-a-glance", "status": "failed", "attempts": 2, "error": "Timed out"}]'::jsonb,
  'and its section jobs, in the book''s order');
select is(
  (select jsonb_agg(e ->> 'kind' order by i) from jsonb_array_elements(pg_temp.view('eve') -> 'events') with ordinality as x (e, i)),
  '["book_ready", "started"]'::jsonb, 'Eve''s timeline');

select is(pg_temp.view('dee') - 'id' - 'created_at',
  '{"email": "dee@brand-admin.test.xomoni.com", "stage": "signed_up", "profile": null, "events": [], "tests": [],
    "interview": [], "analyses": [], "coach": [], "books": [], "consents": [],
    "ai_usage": {"calls": 0, "failed": 0, "today": 0, "tokens_in": 0, "tokens_out": 0, "last_at": null}}'::jsonb,
  'an account that never started: signed_up, and nothing else');
select is(pg_temp.view('nobody'), null, 'no such account: null');

-- ── A test's answers, on demand ──────────────────────────────────────────────────────────────────
select is((pg_temp.view('answers_likert') -> 'session') - 'started_at' - 'completed_at',
  '{"id": "00000000-0000-4000-b100-0000000001a3", "user_id": "00000000-0000-4000-b000-0000000000a3",
    "status": "completed"}'::jsonb,
  'a test''s answers come with the test');
select is(pg_temp.view('answers_likert') -> 'instrument',
  '{"key": "zz-admin-likert", "version": 1, "kind": "likert", "title": "Admin inventory"}'::jsonb,
  'and its instrument');
select is(
  (select jsonb_agg(a - 'answered_at' order by i)
   from jsonb_array_elements(pg_temp.view('answers_likert') -> 'answers') with ordinality as x (a, i)),
  '[{"item_key": "q1", "text": "I look things up.", "dimension": "sage", "reverse": false, "value": 5},
    {"item_key": "q2", "text": "I avoid reading.", "dimension": "sage", "reverse": true, "value": 2},
    {"item_key": "q3", "text": "I like a challenge.", "dimension": "hero", "reverse": false, "value": 4}]'::jsonb,
  'each answer with its question, its dimension and keying, in the instrument''s order');
select is(
  (select jsonb_agg(a - 'answered_at') from jsonb_array_elements(pg_temp.view('answers_questions') -> 'answers') a),
  '[{"item_key": "role", "text": "What do you do?", "value": "Pastry chef in Lyon"}]'::jsonb,
  'a questionnaire''s answers, which have no scoring key');
select is(pg_temp.view('answers_none'), null, 'no such test: null');

-- ── The funnel ───────────────────────────────────────────────────────────────────────────────────
select is(
  (select jsonb_agg(jsonb_build_array(s -> 'stage', s -> 'rank') order by i)
   from jsonb_array_elements(pg_temp.view('funnel_after') -> 'stages') with ordinality as x (s, i)),
  '[["signed_up", 0], ["started", 1], ["testing", 2], ["tested", 3], ["interviewed", 4], ["analysed", 5],
    ["book_ready", 6], ["book_edited", 7]]'::jsonb,
  'the funnel has the eight stages, in order');
select is(
  (pg_temp.view('funnel_after') ->> 'total')::integer - (pg_temp.view('funnel_before') ->> 'total')::integer, 4,
  'four accounts more');
select is(pg_temp.funnel_rise(),
  '{"signed_up": [1, 4], "started": [1, 3], "testing": [0, 2], "tested": [1, 2], "interviewed": [0, 1],
    "analysed": [0, 1], "book_ready": [1, 1], "book_edited": [0, 0]}'::jsonb,
  'Dee at signed_up, Fay started, Ben tested, Eve with her book: each where they are, and every stage they reached');
select is(pg_temp.view('funnel_after') #>> '{stages,0,reached}', pg_temp.view('funnel_after') ->> 'total',
  'every account reached signed_up');
select is(
  (select sum((s ->> 'accounts')::integer)::integer from jsonb_array_elements(pg_temp.view('funnel_after') -> 'stages') s),
  (pg_temp.view('funnel_after') ->> 'total')::integer, 'and each account is at one stage');

-- ── Cy, with her app, at aal2 ────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000a2', 'aal2');
select is((public.admin_brand_funnel() ->> 'total')::integer, (pg_temp.view('funnel_after') ->> 'total')::integer,
  'Cy at aal2 reads the funnel');
select is((public.admin_brand_users('brand-admin.test') ->> 'total')::integer, 6, 'and the brands list');
select is(public.admin_brand_user('00000000-0000-4000-b000-0000000000a5') ->> 'stage', 'book_ready', 'and one brand');
select is(jsonb_array_length(public.admin_brand_answers('00000000-0000-4000-b100-0000000001a3') -> 'answers'), 3,
  'and a test''s answers');
select is(
  (select jsonb_agg(jsonb_build_array(a.action, a.target) order by a.id)
   from public.admin_audit a where a.actor = '00000000-0000-4000-b000-0000000000a2'),
  '[["view_brand_funnel", null], ["view_brand_users", null], ["view_brand", "00000000-0000-4000-b000-0000000000a5"],
    ["view_brand_answers", "00000000-0000-4000-b000-0000000000a3"]]'::jsonb,
  'each in the log, which she may read at aal2');

-- A super-admin's view of a brand changes nothing of it.
reset role;
select is(
  (select stage from public.brand_profiles where user_id = '00000000-0000-4000-b000-0000000000a3'), 'tested',
  'Ben''s stage is as it was');
select is(
  (select count(*)::integer from public.brand_events where user_id = '00000000-0000-4000-b000-0000000000a3'), 4,
  'and his timeline');
select is(
  (select count(*)::integer from public.brand_profiles where user_id = '00000000-0000-4000-b000-0000000000a4'), 0,
  'and Dee still has no profile');

select * from finish();
rollback;
