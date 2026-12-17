-- Row Level Security on the brand book's tables (#539, ADR-0050): every table has it; a person reads only their own
-- rows in each of the twelve tables of their brand, and writes directly only what they type, column by column, never
-- into anyone else's; everything Xomoni makes, the stage, the times and the owners are out of their reach; an account
-- with an authenticator app sees nothing below aal2; anon sees nothing. Run with `supabase test db`.
begin;
select plan(72);

-- Ada and Bob each have a row in every table of their brand; Cy has an authenticator app.
insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-0000000001a1', 'ada@brand-rls.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000001a2', 'bob@brand-rls.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000001a3', 'cy@brand-rls.test.xomoni.com', 'authenticated', 'authenticated');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000001a3', '00000000-0000-4000-b000-0000000001a3', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');

insert into public.brand_instruments (key, version, kind, definition, active) values ('values', 9201, 'likert', '{
  "key": "values", "version": 9201, "kind": "likert", "title": "Values", "intro": "Rate each.",
  "scale": {"min": 0, "max": 4, "labels": ["0", "1", "2", "3", "4"]},
  "dimensions": [{"key": "calm", "name": "Calm", "description": "C."}],
  "items": [{"key": "v1", "text": "v1", "dimension": "calm", "reverse": false},
    {"key": "v2", "text": "v2", "dimension": "calm", "reverse": false}]}', false);

-- A row in each of the twelve tables for `who`, its text marked with `tag`: a finished test with its result, a test
-- in progress with an answer, and a book with a version and a job.
create function pg_temp.seed_brand(who uuid, tag text) returns void language plpgsql as $$
declare
  instrument bigint := (select id from public.brand_instruments where key = 'values' and version = 9201);
  finished uuid;
  open_test uuid;
  book uuid;
  version_id uuid;
begin
  insert into public.brand_profiles (user_id, goal, role, career_stage, stage, consent_at, consent_version)
  values (who, tag || ' goal', 'Role', 'Mid', 'testing', now(), 'v1');
  insert into public.brand_test_sessions (user_id, instrument_id) values (who, instrument) returning id into finished;
  insert into public.brand_test_answers (session_id, item_key, value) values (finished, 'v1', '4'), (finished, 'v2', '0');
  update public.brand_test_sessions set status = 'completed', completed_at = now() where id = finished;
  insert into public.brand_test_results (session_id, scores)
  values (finished, jsonb_build_object('dimensions', jsonb_build_object('calm', 50), 'tag', tag));
  insert into public.brand_test_sessions (user_id, instrument_id) values (who, instrument) returning id into open_test;
  insert into public.brand_test_answers (session_id, item_key, value) values (open_test, 'v1', '3');
  insert into public.brand_interview_turns (user_id, role, content) values (who, 'user', tag || ' interview');
  insert into public.brand_analyses (user_id, kind, inputs, content, model, prompt_version)
  values (who, 'archetype', '{}', jsonb_build_object('text', tag || ' analysis'), 'glm-4.7-flash', 1);
  insert into public.brand_books (user_id, title) values (who, tag || ' book') returning id into book;
  insert into public.brand_book_versions (book_id, sections, source)
  values (book, jsonb_build_array(jsonb_build_object('tag', tag)), 'generated') returning id into version_id;
  update public.brand_books set current_version_id = version_id where id = book;
  insert into public.brand_book_sections_jobs (book_id, section_key, error) values (book, 'cover', tag || ' job');
  insert into public.brand_coach_messages (user_id, role, content, in_domain) values (who, 'user', tag || ' coach', true);
  insert into public.brand_events (user_id, kind, detail) values (who, 'started', jsonb_build_object('tag', tag));
  insert into public.brand_ai_usage (user_id, purpose, model, tokens_in, tokens_out, ms, ok)
  values (who, 'coach', tag, 10, 20, 30, true);
end $$;
select pg_temp.seed_brand('00000000-0000-4000-b000-0000000001a1', 'ada');
select pg_temp.seed_brand('00000000-0000-4000-b000-0000000001a2', 'bob');
select pg_temp.seed_brand('00000000-0000-4000-b000-0000000001a3', 'cy');

create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text,
    true);
end $$;
grant execute on function pg_temp.session(text, text) to authenticated;
-- Bob's ids, read as the owner, for Ada's attempts on them.
create temporary view bob as
  select
    (select s.id from public.brand_test_sessions s
     where s.user_id = '00000000-0000-4000-b000-0000000001a2' and s.status = 'in_progress') as open_test,
    (select b.id from public.brand_books b where b.user_id = '00000000-0000-4000-b000-0000000001a2') as book,
    (select b.current_version_id from public.brand_books b
     where b.user_id = '00000000-0000-4000-b000-0000000001a2') as version_id;
grant select on bob to authenticated;

-- ── The schema ──────────────────────────────────────────────────────────────────────────────────
select is(
  (select string_agg(c.relname, ', ' order by c.relname) from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'brand\_%'
     and c.relrowsecurity),
  'brand_ai_usage, brand_analyses, brand_book_sections_jobs, brand_book_versions, brand_books, '
    || 'brand_coach_conversations, brand_coach_messages, brand_consents, brand_events, brand_instruments, brand_interview_turns, brand_kb_entries, brand_profiles, '
    || 'brand_prompts, brand_rater_forms, brand_rater_invites, brand_rater_responses, brand_rater_rounds, '
    || 'brand_report_narratives, brand_test_answers, brand_test_results, brand_test_sessions',
  'all twenty-two tables (with the raters'', #619, their rounds, #637, the consents, #622, the reports'' words, '
    || '#636, and Xomoni''s chats, #748) have Row Level Security on');
select is(
  (select string_agg(table_name || '.' || column_name || ' ' || privilege_type, ', '
     order by table_name, privilege_type, column_name)
   from information_schema.role_column_grants
   where grantee = 'authenticated' and table_schema = 'public' and table_name like 'brand\_%'
     and privilege_type <> 'SELECT'),
  'brand_books.title INSERT, brand_books.title UPDATE, brand_coach_conversations.title INSERT, '
    || 'brand_coach_conversations.title UPDATE, brand_coach_messages.content INSERT, '
    || 'brand_coach_messages.conversation_id INSERT, brand_coach_messages.in_domain INSERT, '
    || 'brand_coach_messages.role INSERT, brand_interview_turns.content INSERT, '
    || 'brand_interview_turns.role INSERT, brand_profiles.career_stage UPDATE, brand_profiles.goal UPDATE, '
    || 'brand_profiles.role UPDATE, brand_test_answers.item_key INSERT, brand_test_answers.session_id INSERT, '
    || 'brand_test_answers.value INSERT, brand_test_answers.item_key UPDATE, brand_test_answers.session_id UPDATE, '
    || 'brand_test_answers.value UPDATE',
  'a person writes only what they type: goal, role and career stage, answers, interview and coach messages, a chat '
    || 'for a message, a title');
select is(
  (select count(*)::integer from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and table_name like 'brand\_%'), 0,
  'anon has no privilege on any brand table');
select is(
  (select count(*)::integer from pg_policies
   where tablename like 'brand\_%' and permissive = 'RESTRICTIVE' and qual ~ 'mfa_satisfied'), 15,
  'each of the fifteen tables of a person''s brand (its consents too, #622, its reports'' words, #636, and its chats '
    || 'with Xomoni, #748) adds the two-step rule');

-- ── Ada reads her own rows, in every table, and none of Bob's ───────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000001a1', 'aal1');
select is((select array_agg(goal) from public.brand_profiles), array['ada goal'], 'her profile only');
select is((select array_agg(distinct user_id) from public.brand_test_sessions),
  array['00000000-0000-4000-b000-0000000001a1'::uuid], 'her tests only');
select is((select count(*)::integer from public.brand_test_sessions), 2, 'both of them');
select is((select count(*)::integer from public.brand_test_answers), 3, 'her answers only');
select is((select array_agg(scores ->> 'tag') from public.brand_test_results), array['ada'], 'her results only');
select is((select array_agg(content) from public.brand_interview_turns), array['ada interview'], 'her interview only');
select is((select array_agg(content ->> 'text') from public.brand_analyses), array['ada analysis'],
  'her analyses only');
select is((select array_agg(title) from public.brand_books), array['ada book'], 'her book only');
select is((select array_agg(sections -> 0 ->> 'tag') from public.brand_book_versions), array['ada'],
  'her book''s versions only');
select is((select array_agg(error) from public.brand_book_sections_jobs), array['ada job'], 'her book''s jobs only');
select is((select array_agg(content) from public.brand_coach_messages), array['ada coach'], 'her coach messages only');
select is((select array_agg(detail ->> 'tag') from public.brand_events), array['ada'], 'her timeline only');
select is((select array_agg(model) from public.brand_ai_usage), array['ada'], 'her AI usage only');

-- ── She writes only what she types, only into her own rows ───────────────────────────────────────
select lives_ok($$ update public.brand_profiles set goal = 'ada new goal', role = 'Editor', career_stage = 'Senior' $$,
  'she changes her goal, role and career stage');
select lives_ok(
  $$ insert into public.brand_test_answers (session_id, item_key, value)
     select s.id, 'v2', '2' from public.brand_test_sessions s where s.status = 'in_progress' $$,
  'she answers her own test in progress');
select lives_ok($$ delete from public.brand_test_answers where item_key = 'v2' and value = '2' $$,
  'and clears an answer of it');
select lives_ok($$ insert into public.brand_interview_turns (role, content) values ('user', 'ada answers') $$,
  'she adds to her interview');
select lives_ok($$ insert into public.brand_coach_messages (role, content, in_domain) values ('user', 'ada asks', true) $$,
  'and to her coach messages');
select lives_ok($$ insert into public.brand_books (title) values ('ada second book') $$, 'she starts a book');
select lives_ok($$ update public.brand_books set title = 'ada renamed' where title = 'ada book' $$, 'and renames one');
select is((select count(*)::integer from public.brand_interview_turns
           where user_id = '00000000-0000-4000-b000-0000000001a1'), 2, 'what she adds is hers');

select throws_ok(
  $$ insert into public.brand_test_answers (session_id, item_key, value) select open_test, 'v2', '2' from bob $$,
  '42501', null, 'she can''t answer Bob''s test');
select is_empty($$ update public.brand_test_answers set value = '0' where session_id = (select open_test from bob)
  returning item_key $$, 'nor change his answers');
select is_empty($$ delete from public.brand_test_answers where session_id = (select open_test from bob)
  returning item_key $$, 'nor clear them');
select is_empty($$ update public.brand_profiles set goal = 'hijacked'
  where user_id = '00000000-0000-4000-b000-0000000001a2' returning user_id $$, 'nor change his goal');
select is_empty($$ update public.brand_books set title = 'hijacked' where id = (select book from bob) returning id $$,
  'nor rename his book');
select throws_ok($$ insert into public.brand_interview_turns (user_id, role, content)
  values ('00000000-0000-4000-b000-0000000001a2', 'user', 'forged') $$, '42501', null,
  'nor write into his interview');
select throws_ok($$ insert into public.brand_coach_messages (user_id, role, content)
  values ('00000000-0000-4000-b000-0000000001a2', 'user', 'forged') $$, '42501', null, 'nor his coach messages');
select throws_ok($$ insert into public.brand_books (user_id, title)
  values ('00000000-0000-4000-b000-0000000001a2', 'forged') $$, '42501', null, 'nor start a book for him');

-- What Xomoni makes, the stage, the times and the owners: never written directly, even into her own rows.
select throws_ok($$ insert into public.brand_profiles (user_id, goal)
  values ('00000000-0000-4000-b000-0000000001a1', 'x') $$, '42501', null,
  'she can''t make a profile herself: starting does');
select throws_ok($$ update public.brand_profiles set stage = 'book_edited' $$, '42501', null, 'nor set her stage');
select throws_ok($$ update public.brand_profiles set consent_version = 'v9' $$, '42501', null, 'nor her consent');
select throws_ok($$ delete from public.brand_profiles $$, '42501', null, 'nor delete her profile directly');
select throws_ok($$ insert into public.brand_test_sessions (user_id, instrument_id)
  values ('00000000-0000-4000-b000-0000000001a1', 1) $$, '42501', null, 'nor start a test directly');
select throws_ok($$ update public.brand_test_sessions set status = 'completed', completed_at = now() $$, '42501', null,
  'nor finish one');
select throws_ok($$ insert into public.brand_test_results (session_id, scores)
  select s.id, '{"dimensions": {"calm": 100}}' from public.brand_test_sessions s where s.status = 'in_progress' $$,
  '42501', null, 'nor write a result');
select throws_ok($$ update public.brand_test_results set scores = '{}' $$, '42501', null, 'nor change one');
select throws_ok($$ insert into public.brand_analyses (user_id, kind, inputs, content, model, prompt_version)
  values ('00000000-0000-4000-b000-0000000001a1', 'archetype', '{}', '{}', 'm', 1) $$, '42501', null,
  'nor write an analysis');
select throws_ok($$ delete from public.brand_analyses $$, '42501', null, 'nor delete one');
select throws_ok($$ insert into public.brand_ai_usage (user_id, purpose, model, tokens_in, tokens_out, ms, ok)
  values ('00000000-0000-4000-b000-0000000001a1', 'coach', 'm', 0, 0, 0, true) $$, '42501', null,
  'nor log AI usage');
select throws_ok($$ delete from public.brand_ai_usage $$, '42501', null, 'nor wipe it to reset her budget');
select throws_ok($$ insert into public.brand_events (user_id, kind)
  values ('00000000-0000-4000-b000-0000000001a1', 'book_ready') $$, '42501', null, 'nor record an event');
select throws_ok($$ delete from public.brand_events $$, '42501', null, 'nor delete her timeline');
select throws_ok($$ insert into public.brand_book_versions (book_id, sections, source)
  select b.id, '[]', 'generated' from public.brand_books b $$, '42501', null, 'nor write a book''s version');
select throws_ok($$ update public.brand_books set current_version_id = (select version_id from bob) $$, '42501', null,
  'nor choose which version is shown');
select throws_ok($$ update public.brand_book_sections_jobs set status = 'done' $$, '42501', null,
  'nor move a section''s job');
select throws_ok($$ update public.brand_interview_turns set content = 'rewritten' $$, '42501', null,
  'nor rewrite her interview');
select throws_ok($$ insert into public.brand_interview_turns (role, content, created_at)
  values ('user', 'backdated', now() - interval '1 year') $$, '42501', null, 'nor backdate it');
select throws_ok($$ truncate public.brand_test_answers $$, '42501', null, 'and truncates nothing');

-- ── Bob still has all of his ─────────────────────────────────────────────────────────────────────
reset role;
select is(
  (select jsonb_build_object(
     'goal', (select goal from public.brand_profiles where user_id = '00000000-0000-4000-b000-0000000001a2'),
     'answers', (select count(*) from public.brand_test_answers where session_id = (select open_test from bob)),
     'book', (select title from public.brand_books where id = (select book from bob)),
     'interview', (select count(*) from public.brand_interview_turns
                   where user_id = '00000000-0000-4000-b000-0000000001a2'))),
  '{"goal": "bob goal", "answers": 1, "book": "bob book", "interview": 1}'::jsonb,
  'none of Ada''s attempts reached Bob''s rows');
select is((select goal from public.brand_profiles where user_id = '00000000-0000-4000-b000-0000000001a1'),
  'ada new goal', 'and hers changed as she did');

-- ── Two-step verification ────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000001a3', 'aal1');
select is(
  (select (select count(*) from public.brand_profiles) + (select count(*) from public.brand_test_sessions)
     + (select count(*) from public.brand_test_answers) + (select count(*) from public.brand_test_results)
     + (select count(*) from public.brand_interview_turns) + (select count(*) from public.brand_analyses)
     + (select count(*) from public.brand_books) + (select count(*) from public.brand_book_versions)
     + (select count(*) from public.brand_book_sections_jobs) + (select count(*) from public.brand_coach_messages)
     + (select count(*) from public.brand_events) + (select count(*) from public.brand_ai_usage))::integer,
  0, 'Cy, with an authenticator app, sees none of her brand at aal1');
select throws_ok($$ insert into public.brand_interview_turns (role, content) values ('user', 'cy answers') $$,
  '42501', null, 'and adds nothing to it');
select is_empty($$ update public.brand_profiles set goal = 'cy at aal1' returning user_id $$, 'nor changes it');
select pg_temp.session('00000000-0000-4000-b000-0000000001a3', 'aal2');
select is((select count(*)::integer from public.brand_test_sessions), 2, 'at aal2 she sees her tests');
select lives_ok($$ insert into public.brand_interview_turns (role, content) values ('user', 'cy answers') $$,
  'and adds to her interview');

-- ── anon ──────────────────────────────────────────────────────────────────────────────────────────
reset role;
set local role anon;
select throws_ok($$ select * from public.brand_profiles $$, '42501', null, 'anon reads no profile');
select throws_ok($$ select * from public.brand_test_sessions $$, '42501', null, 'no test');
select throws_ok($$ select * from public.brand_test_answers $$, '42501', null, 'no answer');
select throws_ok($$ select * from public.brand_test_results $$, '42501', null, 'no result');
select throws_ok($$ select * from public.brand_interview_turns $$, '42501', null, 'no interview');
select throws_ok($$ select * from public.brand_analyses $$, '42501', null, 'no analysis');
select throws_ok($$ select * from public.brand_books $$, '42501', null, 'no book');
select throws_ok($$ select * from public.brand_book_versions $$, '42501', null, 'no version');
select throws_ok($$ select * from public.brand_book_sections_jobs $$, '42501', null, 'no job');
select throws_ok($$ select * from public.brand_coach_messages $$, '42501', null, 'no coach message');
select throws_ok($$ select * from public.brand_events $$, '42501', null, 'no event');
select throws_ok($$ select * from public.brand_ai_usage $$, '42501', null, 'and no AI usage');

select * from finish();
rollback;
