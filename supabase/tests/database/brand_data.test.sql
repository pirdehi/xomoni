-- A person's own brand data (#539, ADR-0050): brand_export_my_data() gives them all of theirs as one JSON document and
-- nobody else's, with the words of the questions they answered but never the scoring key; brand_delete_my_data()
-- deletes every brand row of theirs, in every table, and nobody else's, and keeps the account. Both need a sign-in that
-- meets the two-step rule. Run with `supabase test db`.
begin;
select plan(30);

-- Ana and Bo each have something in every brand table. Cal has nothing. Dan has an authenticator app.
insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-0000000000d1', 'ana@brand-data.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000000d2', 'bo@brand-data.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000000d3', 'cal@brand-data.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000000d4', 'dan@brand-data.test.xomoni.com', 'authenticated', 'authenticated');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000000d4', '00000000-0000-4000-b000-0000000000d4', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');

-- Two instruments of this test's own, inactive so no other reader lists them.
insert into public.brand_instruments (key, version, kind, active, definition)
values
  ('zz-data-likert', 1, 'likert', false, '{
    "key": "zz-data-likert", "version": 1, "kind": "likert", "title": "Data inventory", "intro": "Rate each.",
    "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
    "dimensions": [{"key": "calm", "name": "Calm", "description": "C."}],
    "items": [
      {"key": "x1", "text": "Data item one.", "dimension": "calm", "reverse": false},
      {"key": "x2", "text": "Data item two.", "dimension": "calm", "reverse": true}]}'),
  ('zz-data-questions', 1, 'questionnaire', false, '{
    "key": "zz-data-questions", "version": 1, "kind": "questionnaire", "title": "Data questions", "intro": "About you.",
    "items": [{"key": "story", "text": "Tell your story.", "type": "longtext", "required": true, "maxLength": 4000}]}');

-- The same rows for each of Ana (d1) and Bo (d2), every value marked with their name.
create function pg_temp.seed(who uuid, name text, n integer) returns void language plpgsql as $$
declare
  likert uuid := ('00000000-0000-4000-b100-00000000' || n || 'd01')::uuid;
  questions uuid := ('00000000-0000-4000-b100-00000000' || n || 'd02')::uuid;
  book uuid := ('00000000-0000-4000-b200-00000000' || n || 'd01')::uuid;
  first_version uuid := ('00000000-0000-4000-b300-00000000' || n || 'd01')::uuid;
  second_version uuid := ('00000000-0000-4000-b300-00000000' || n || 'd02')::uuid;
begin
  insert into public.brand_profiles (user_id, goal, role, career_stage, stage, consent_at, consent_version)
  values (who, name || '-goal', name || '-role', 'Mid', 'book_edited', now(), 'v1');
  insert into public.brand_test_sessions (id, user_id, instrument_id, started_at)
  values
    (likert, who, (select id from public.brand_instruments where key = 'zz-data-likert'), now() - interval '2 days'),
    (questions, who, (select id from public.brand_instruments where key = 'zz-data-questions'), now() - interval '1 day');
  insert into public.brand_test_answers (session_id, item_key, value)
  values (likert, 'x1', '4'), (likert, 'x2', '2'), (questions, 'story', to_jsonb(name || '-story'));
  update public.brand_test_sessions set status = 'completed', completed_at = now() where id = likert;
  insert into public.brand_test_results (session_id, scores) values (likert, '{"dimensions": {"calm": 75.0}}');
  insert into public.brand_interview_turns (user_id, role, content, created_at)
  values (who, 'assistant', name || '-question', now() - interval '20 hours'),
    (who, 'user', name || '-reply', now() - interval '19 hours');
  insert into public.brand_analyses (user_id, kind, inputs, content, model, prompt_version)
  values (who, 'archetype', '{}', jsonb_build_object('text', name || '-analysis'), 'glm-4.7-flash', 1);
  insert into public.brand_books (id, user_id, title) values (book, who, name || '-book');
  insert into public.brand_book_versions (id, book_id, sections, source, created_at)
  values
    (first_version, book, jsonb_build_array(jsonb_build_object('key', 'cover', 'title', name || '-generated',
      'blocks', '[]'::jsonb)), 'generated', now() - interval '2 hours'),
    (second_version, book, jsonb_build_array(jsonb_build_object('key', 'cover', 'title', name || '-edited',
      'blocks', '[]'::jsonb)), 'edited', now() - interval '1 hour');
  update public.brand_books set current_version_id = second_version where id = book;
  insert into public.brand_book_sections_jobs (book_id, section_key, status, attempts, section)
  values (book, 'cover', 'done', 1, jsonb_build_object('key', 'cover', 'title', name || '-job', 'blocks', '[]'::jsonb));
  insert into public.brand_coach_conversations (id, user_id, title, created_at)
  values (('00000000-0000-4000-b400-00000000' || n || 'd01')::uuid, who, name || '-chat', now() - interval '3 hours');
  insert into public.brand_coach_messages (user_id, role, content, in_domain, created_at, conversation_id)
  values (who, 'user', name || '-ask', true, now() - interval '3 hours',
      ('00000000-0000-4000-b400-00000000' || n || 'd01')::uuid),
    (who, 'assistant', name || '-answer', null, now() - interval '2 hours',
      ('00000000-0000-4000-b400-00000000' || n || 'd01')::uuid);
  insert into public.brand_events (user_id, kind, detail, created_at)
  values (who, 'started', '{}', now() - interval '3 days'), (who, 'book_edited', '{}', now() - interval '1 hour');
  insert into public.brand_ai_usage (user_id, purpose, model, tokens_in, tokens_out, ms, ok)
  values (who, 'coach', 'glm-4.7-flash', 10, 5, 100, true), (who, 'interview', 'glm-4.7-flash', 12, 6, 120, false);
end $$;
select pg_temp.seed('00000000-0000-4000-b000-0000000000d1', 'ana', 1);
select pg_temp.seed('00000000-0000-4000-b000-0000000000d2', 'bo', 2);

-- Claims for `who` at assurance level `aal`, signed in a minute ago.
create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', aal,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
-- The hint of the error a statement raises, or null when it raises none.
create function pg_temp.hint_of(statement text) returns text language plpgsql as $$
declare
  hint text;
begin
  execute statement;
  return null;
exception when others then
  get stacked diagnostics hint = pg_exception_hint;
  return hint;
end $$;
grant execute on function pg_temp.session(text, text), pg_temp.hint_of(text) to authenticated;

-- What each export returned, by name, to compare after.
create temporary table exports (name text primary key, body jsonb) on commit drop;
grant all on exports to authenticated;

-- How many brand rows of `who` each of the twelve tables holds (answers, results, versions and jobs by their test or
-- book), read as the table owner.
create function pg_temp.rows_of(who uuid) returns jsonb language sql as $$
  select jsonb_build_object(
    'profiles', (select count(*) from public.brand_profiles where user_id = who),
    'sessions', (select count(*) from public.brand_test_sessions where user_id = who),
    'answers', (select count(*) from public.brand_test_answers a
                where a.session_id::text like '00000000-0000-4000-b100-00000000'
                  || (case who when '00000000-0000-4000-b000-0000000000d1' then '1' else '2' end) || 'd0_'),
    'results', (select count(*) from public.brand_test_results r
                where r.session_id::text like '00000000-0000-4000-b100-00000000'
                  || (case who when '00000000-0000-4000-b000-0000000000d1' then '1' else '2' end) || 'd0_'),
    'interview', (select count(*) from public.brand_interview_turns where user_id = who),
    'analyses', (select count(*) from public.brand_analyses where user_id = who),
    'books', (select count(*) from public.brand_books where user_id = who),
    'versions', (select count(*) from public.brand_book_versions v
                 where v.book_id::text like '00000000-0000-4000-b200-00000000'
                   || (case who when '00000000-0000-4000-b000-0000000000d1' then '1' else '2' end) || 'd01'),
    'jobs', (select count(*) from public.brand_book_sections_jobs j
             where j.book_id::text like '00000000-0000-4000-b200-00000000'
               || (case who when '00000000-0000-4000-b000-0000000000d1' then '1' else '2' end) || 'd01'),
    'coach', (select count(*) from public.brand_coach_messages where user_id = who),
    'chats', (select count(*) from public.brand_coach_conversations where user_id = who),
    'events', (select count(*) from public.brand_events where user_id = who),
    'ai_usage', (select count(*) from public.brand_ai_usage where user_id = who))
$$;

-- ── The seed is what the test says ──────────────────────────────────────────────────────────────
select is(pg_temp.rows_of('00000000-0000-4000-b000-0000000000d1'),
  '{"profiles": 1, "sessions": 2, "answers": 3, "results": 1, "interview": 2, "analyses": 1, "books": 1, "versions": 2,
    "jobs": 1, "coach": 2, "chats": 1, "events": 2, "ai_usage": 2}'::jsonb,
  'Ana has rows in every brand table');
select is(pg_temp.rows_of('00000000-0000-4000-b000-0000000000d2'), pg_temp.rows_of('00000000-0000-4000-b000-0000000000d1'),
  'and Bo the same');

-- ── Signed out, or below aal2 with an app ───────────────────────────────────────────────────────
set local role anon;
select throws_ok($$ select public.brand_export_my_data() $$, '42501', null, 'anon can''t export');
select throws_ok($$ select public.brand_delete_my_data() $$, '42501', null, 'nor delete');

set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000d4', 'aal1');
select throws_ok($$ select public.brand_export_my_data() $$, 'P0001',
  'Enter a code from your authenticator app first.', 'Dan, with an app, can''t export at aal1');
select is(pg_temp.hint_of('select public.brand_export_my_data()'), 'second_factor_required',
  'and is told to give a code');
select throws_ok($$ select public.brand_delete_my_data() $$, 'P0001',
  'Enter a code from your authenticator app first.', 'nor delete at aal1');
select is(pg_temp.hint_of('select public.brand_delete_my_data()'), 'second_factor_required', 'for the same reason');
select pg_temp.session('00000000-0000-4000-b000-0000000000d4', 'aal2');
select lives_ok($$ select public.brand_export_my_data() $$, 'at aal2 he exports');

-- ── The export ──────────────────────────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000000d1', 'aal1');
insert into exports select 'ana', public.brand_export_my_data();
select pg_temp.session('00000000-0000-4000-b000-0000000000d2', 'aal1');
insert into exports select 'bo_before', public.brand_export_my_data();
select pg_temp.session('00000000-0000-4000-b000-0000000000d3', 'aal1');
insert into exports select 'cal', public.brand_export_my_data();
reset role;

select is((select array_agg(k order by k) from exports e, jsonb_object_keys(e.body) k where e.name = 'ana'),
  array['ai_usage', 'analyses', 'books', 'coach', 'coach_chats', 'consents', 'events', 'exported_at', 'format',
    'interview', 'profile',
    'raters', 'report_narratives', 'tests', 'version'],
  'an export has every part of the brand data');
select is((select jsonb_build_array(body -> 'format', body -> 'version') from exports where name = 'ana'),
  '["xomoni-brand-export", 1]'::jsonb, 'with its format and version');
select is((select (body -> 'profile') - 'consent_at' - 'updated_at' from exports where name = 'ana'),
  '{"goal": "ana-goal", "role": "ana-role", "career_stage": "Mid", "stage": "book_edited", "consent_version": "v1"}'::jsonb,
  'Ana''s profile');
select is(
  (select jsonb_agg(jsonb_build_array(t #>> '{instrument,key}', t ->> 'status', t -> 'result' -> 'scores') order by i)
   from exports e, jsonb_array_elements(e.body -> 'tests') with ordinality as x (t, i) where e.name = 'ana'),
  '[["zz-data-likert", "completed", {"dimensions": {"calm": 75.0}}], ["zz-data-questions", "in_progress", null]]'::jsonb,
  'her tests, oldest first, with their results');
select is(
  (select jsonb_agg(a - 'answered_at' order by a ->> 'item_key')
   from exports e, jsonb_array_elements(e.body -> 'tests') t, jsonb_array_elements(t -> 'answers') a
   where e.name = 'ana'),
  '[{"item_key": "story", "text": "Tell your story.", "value": "ana-story"},
    {"item_key": "x1", "text": "Data item one.", "value": 4},
    {"item_key": "x2", "text": "Data item two.", "value": 2}]'::jsonb,
  'her answers, each with the words of its question');
select ok(
  (select strpos(body::text, '"dimension"') = 0 and strpos(body::text, '"reverse"') = 0 from exports where name = 'ana'),
  'but never the scoring key');
select is(
  (select jsonb_build_object(
     'interview', (select jsonb_agg(t ->> 'content') from jsonb_array_elements(body -> 'interview') t),
     'analyses', (select jsonb_agg(a #>> '{content,text}') from jsonb_array_elements(body -> 'analyses') a),
     'coach', (select jsonb_agg(m ->> 'content') from jsonb_array_elements(body -> 'coach') m),
     'events', (select jsonb_agg(v ->> 'kind') from jsonb_array_elements(body -> 'events') v),
     'ai_usage', (select jsonb_agg(u ->> 'purpose') from jsonb_array_elements(body -> 'ai_usage') u))
   from exports where name = 'ana'),
  '{"interview": ["ana-question", "ana-reply"], "analyses": ["ana-analysis"], "coach": ["ana-ask", "ana-answer"],
    "events": ["started", "book_edited"], "ai_usage": ["coach", "interview"]}'::jsonb,
  'her interview, analyses, coach messages, timeline and AI usage, in order');
select is(
  (select jsonb_build_object(
     'chats', (select jsonb_agg(c ->> 'title') from jsonb_array_elements(body -> 'coach_chats') c),
     'in_chat', (select bool_and(m ->> 'conversation_id' = body #>> '{coach_chats,0,id}')
                 from jsonb_array_elements(body -> 'coach') m))
   from exports where name = 'ana'),
  '{"chats": ["ana-chat"], "in_chat": true}'::jsonb,
  'her chats with Xomoni (#748), each message in its chat');
select is(
  (select jsonb_build_object('title', b -> 'title', 'current', b -> 'current_version_id',
     'versions', (select jsonb_agg(jsonb_build_array(v ->> 'source', v #>> '{sections,0,title}'))
                  from jsonb_array_elements(b -> 'versions') v))
   from exports e, jsonb_array_elements(e.body -> 'books') b where e.name = 'ana'),
  '{"title": "ana-book", "current": "00000000-0000-4000-b300-000000001d02",
    "versions": [["generated", "ana-generated"], ["edited", "ana-edited"]]}'::jsonb,
  'her book with every version, whole');
select ok(
  (select strpos(body::text, 'bo-') = 0 and strpos(body::text, '-000000002d0') = 0 from exports where name = 'ana'),
  'and nothing of Bo''s: no text and no id');
select ok(
  (select strpos(body::text, 'ana-') = 0 and strpos(body::text, '-000000001d0') = 0 from exports where name = 'bo_before'),
  'as Bo''s holds nothing of Ana''s');
select is((select body - 'exported_at' from exports where name = 'cal'),
  '{"format": "xomoni-brand-export", "version": 1, "profile": null, "tests": [], "interview": [], "analyses": [],
    "books": [], "coach": [], "coach_chats": [], "events": [], "ai_usage": [], "consents": [], "report_narratives": [],
    "raters": {"links": [], "rounds": [], "results": {"released": false, "responses": 0, "minimum": 3}}}'::jsonb,
  'someone with no brand data gets an empty export');

-- ── Deleting ────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000d1', 'aal1');
select lives_ok($$ select public.brand_delete_my_data() $$, 'Ana deletes her brand data');
select is(public.brand_export_my_data() - 'exported_at',
  '{"format": "xomoni-brand-export", "version": 1, "profile": null, "tests": [], "interview": [], "analyses": [],
    "books": [], "coach": [], "coach_chats": [], "events": [], "ai_usage": [], "consents": [], "report_narratives": [],
    "raters": {"links": [], "rounds": [], "results": {"released": false, "responses": 0, "minimum": 3}}}'::jsonb,
  'and her export is empty');
select is((select count(*)::integer from public.brand_profiles), 0, 'she reads no profile');
select lives_ok($$ select public.brand_delete_my_data() $$, 'deleting again, with nothing left, is fine');
select pg_temp.session('00000000-0000-4000-b000-0000000000d2', 'aal1');
insert into exports select 'bo_after', public.brand_export_my_data();
reset role;

select is(pg_temp.rows_of('00000000-0000-4000-b000-0000000000d1'),
  '{"profiles": 0, "sessions": 0, "answers": 0, "results": 0, "interview": 0, "analyses": 0, "books": 0, "versions": 0,
    "jobs": 0, "coach": 0, "chats": 0, "events": 0, "ai_usage": 0}'::jsonb,
  'every brand row of Ana''s is gone, in all thirteen tables');
select is(pg_temp.rows_of('00000000-0000-4000-b000-0000000000d2'),
  '{"profiles": 1, "sessions": 2, "answers": 3, "results": 1, "interview": 2, "analyses": 1, "books": 1, "versions": 2,
    "jobs": 1, "coach": 2, "chats": 1, "events": 2, "ai_usage": 2}'::jsonb,
  'and none of Bo''s');
select is((select body from exports where name = 'bo_after'), (select body from exports where name = 'bo_before'),
  'Bo''s export is just as it was');
select is((select count(*)::integer from auth.users where id = '00000000-0000-4000-b000-0000000000d1'), 1,
  'Ana''s account stays');
select is((select count(*)::integer from public.brand_instruments where key in ('zz-data-likert', 'zz-data-questions')),
  2, 'and the instruments she took stay');

select * from finish();
rollback;
