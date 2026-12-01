-- The brand book's tests (#539, ADR-0050, ADR-0052): starting needs a goal and consent; a test needs the consent,
-- resumes where it stopped, takes only answers that fit its items, finishes only once complete, and is scored in the
-- database by the same rule as apps/web/src/modules/brand/domain/scoring.ts, on the same case with the same numbers.
-- The stage moves forward through events and never back. Run with `supabase test db`.
begin;
select plan(80);

-- Tess goes through everything; Ugo never consents; Vic has an authenticator app.
insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-0000000003a1', 'tess@brand-tests.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000003a2', 'ugo@brand-tests.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000003a3', 'vic@brand-tests.test.xomoni.com', 'authenticated', 'authenticated');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000003a3', '00000000-0000-4000-b000-0000000003a3', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');

create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text,
    true);
end $$;
-- The hint a statement fails with (answers.ts's codes), or null when it succeeds.
create function pg_temp.hint_of(statement text) returns text language plpgsql as $$
declare
  found text;
begin
  execute statement;
  return null;
exception when others then
  get stacked diagnostics found = pg_exception_hint;
  return found;
end $$;
grant execute on function pg_temp.session(text, text), pg_temp.hint_of(text) to authenticated;
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

-- The four tests, as the seed would write them: the archetypes are scoring.test.ts's case. Whatever is active now
-- steps aside for the test.
update public.brand_instruments set active = false where active;
insert into public.brand_instruments (key, version, kind, definition) values
  ('archetypes', 9001, 'likert', '{
    "key": "archetypes", "version": 9001, "kind": "likert", "title": "Archetypes", "intro": "Answer as you are.",
    "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
    "dimensions": [{"key": "sage", "name": "Sage", "description": "S."}, {"key": "hero", "name": "Hero", "description": "H."},
      {"key": "outlaw", "name": "Outlaw", "description": "O."}, {"key": "creator", "name": "Creator", "description": "C."}],
    "items": [
      {"key": "a01", "text": "1", "dimension": "sage", "reverse": false},
      {"key": "a02", "text": "2", "dimension": "sage", "reverse": true},
      {"key": "a03", "text": "3", "dimension": "hero", "reverse": false},
      {"key": "a04", "text": "4", "dimension": "hero", "reverse": false},
      {"key": "a05", "text": "5", "dimension": "outlaw", "reverse": false},
      {"key": "a06", "text": "6", "dimension": "outlaw", "reverse": true},
      {"key": "a07", "text": "7", "dimension": "outlaw", "reverse": false},
      {"key": "c1", "text": "c1", "dimension": "creator", "reverse": false},
      {"key": "c2", "text": "c2", "dimension": "creator", "reverse": true},
      {"key": "c3", "text": "c3", "dimension": "creator", "reverse": false},
      {"key": "c4", "text": "c4", "dimension": "creator", "reverse": false}]}'),
  ('big-five', 9001, 'likert', '{
    "key": "big-five", "version": 9001, "kind": "likert", "title": "Traits", "intro": "Rate each.",
    "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
    "dimensions": [{"key": "open", "name": "Open", "description": "O."}, {"key": "calm", "name": "Calm", "description": "C."}],
    "items": [{"key": "b1", "text": "b1", "dimension": "open", "reverse": false},
      {"key": "b2", "text": "b2", "dimension": "calm", "reverse": true}]}'),
  ('values', 9001, 'likert', '{
    "key": "values", "version": 9001, "kind": "likert", "title": "Values", "intro": "Rate each.",
    "scale": {"min": 0, "max": 4, "labels": ["0", "1", "2", "3", "4"]},
    "dimensions": [{"key": "calm", "name": "Calm", "description": "C."}],
    "items": [{"key": "v1", "text": "v1", "dimension": "calm", "reverse": false},
      {"key": "v2", "text": "v2", "dimension": "calm", "reverse": true},
      {"key": "v3", "text": "v3", "dimension": "calm", "reverse": false}]}'),
  ('professional', 9001, 'questionnaire', '{
    "key": "professional", "version": 9001, "kind": "questionnaire", "title": "Work", "intro": "About your work.",
    "items": [
      {"key": "role", "text": "Role?", "type": "text", "required": true, "maxLength": 5},
      {"key": "story", "text": "Story?", "type": "longtext", "required": false, "maxLength": 4000},
      {"key": "stage", "text": "Stage?", "type": "choice", "required": true, "options": ["Early", "Late"]},
      {"key": "skills", "text": "Skills?", "type": "multichoice", "required": false, "options": ["Writing", "Code"]},
      {"key": "years", "text": "Years?", "type": "number", "required": true}]}');

-- ── Starting ─────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000003a2', 'aal1');
select is(pg_temp.hint_of($$ select public.brand_start_test('archetypes') $$), 'consent_required',
  'Ugo can''t start a test before he agrees to how his answers are used');
select is((select count(*)::integer from public.brand_test_sessions), 0, 'and no test was started');
select throws_ok($$ select public.brand_start(' ', 'Chef', 'Mid', 'v1') $$, '22023', null, 'a blank goal is refused');
select throws_ok($$ select public.brand_start('Be known', repeat('x', 201), 'Mid', 'v1') $$, '22023', null,
  'so is a role over 200 characters');
select throws_ok($$ select public.brand_start('Be known', 'Chef', null, 'v1') $$, '22023', null,
  'and a missing career stage');
select throws_ok($$ select public.brand_start('Be known', 'Chef', 'Mid', 'v 1; drop') $$, '22023', null,
  'and a consent version that isn''t a version');

select pg_temp.session('00000000-0000-4000-b000-0000000003a1', 'aal1');
select is(public.brand_start('Be known for clear writing', 'Technical writer', 'Mid-career', 'consent-2026-12'),
  'started', 'Tess starts, with her goal and her consent');
select is(
  (select jsonb_build_object('goal', goal, 'stage', stage, 'consent_version', consent_version,
     'consent_now', consent_at > now() - interval '1 minute')
   from public.brand_profiles),
  '{"goal": "Be known for clear writing", "stage": "started", "consent_version": "consent-2026-12",
    "consent_now": true}'::jsonb,
  'her profile holds them, the consent at the database''s time');
select is((select jsonb_agg(jsonb_build_array(kind, detail)) from public.brand_events),
  '[["started", {"consent_version": "consent-2026-12"}]]'::jsonb, 'and her timeline says she started');
select throws_ok($$ select public.brand_start_test('mbti') $$, 'P0002', 'No such test.', 'a test that isn''t there');

-- ── A test: start, resume, answers ───────────────────────────────────────────────────────────────
insert into ids values ('archetypes-1', public.brand_start_test('archetypes'));
select is((select stage from public.brand_profiles), 'testing', 'starting a test moves her to testing');
select is(public.brand_start_test('archetypes'), (select id from ids where name = 'archetypes-1'),
  'starting it again resumes the same test');
select is((select count(*)::integer from public.brand_events where kind = 'test_started'), 1,
  'and records nothing new');
select is((select detail - 'session_id' from public.brand_events where kind = 'test_started'),
  '{"instrument": "archetypes", "version": 9001, "retake": false}'::jsonb, 'the event names the test');
select is(public.brand_test_session((select id from ids where name = 'archetypes-1')) -> 'instrument' -> 'items' -> 1,
  '{"key": "a02", "text": "2"}'::jsonb, 'she sees each question''s words');
select ok(public.brand_test_session((select id from ids where name = 'archetypes-1'))::text !~ 'reverse|"dimension"',
  'but never the scoring key');

select lives_ok(format($$ insert into public.brand_test_answers (session_id, item_key, value) values (%L, 'a01', '5') $$,
  (select id from ids where name = 'archetypes-1')), 'she answers a question');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'a02', '6') $$, (select id from ids where name = 'archetypes-1'))), 'not_on_scale',
  'a point off the scale is refused');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'a02', '2.5') $$, (select id from ids where name = 'archetypes-1'))), 'not_on_scale', 'so is a fraction');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'a02', '"2"') $$, (select id from ids where name = 'archetypes-1'))), 'not_on_scale', 'and text');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'zz', '2') $$, (select id from ids where name = 'archetypes-1'))), 'unknown_item',
  'and a question the test doesn''t have');
select throws_ok(format($$ insert into public.brand_test_answers (session_id, item_key, value, answered_at)
  values (%L, 'a02', '2', now() - interval '1 year') $$, (select id from ids where name = 'archetypes-1')), '42501', null,
  'she can''t set when she answered');
select lives_ok(format($$ insert into public.brand_test_answers as a (session_id, item_key, value) values (%L, 'a01', '4')
  on conflict (session_id, item_key) do update set session_id = excluded.session_id, item_key = excluded.item_key,
    value = excluded.value $$, (select id from ids where name = 'archetypes-1')),
  'an upsert through the Data API changes her answer');
select is((select value from public.brand_test_answers where item_key = 'a01'), '4'::jsonb, 'to the new one');
select is(pg_temp.hint_of($$ update public.brand_test_answers set item_key = 'a03' where item_key = 'a01' $$),
  'unknown_item', 'an answer can''t move to another question');
select is(pg_temp.hint_of(format($$ select public.brand_complete_test(%L) $$,
  (select id from ids where name = 'archetypes-1'))), 'incomplete', 'a test can''t finish before every answer');

-- The shared case: sage 87.5, hero 87.5, outlaw 58.3, creator 6.3; sage first by the listed order.
insert into public.brand_test_answers (session_id, item_key, value)
select (select id from ids where name = 'archetypes-1'), a.key, a.value
from (values ('a02', '2'::jsonb), ('a03', '4'), ('a04', '5'), ('a05', '3'), ('a06', '1'), ('a07', '2'), ('c1', '2'),
  ('c2', '5'), ('c3', '1'), ('c4', '1')) as a (key, value);
update public.brand_test_answers set value = '5' where item_key = 'a01';
select is(public.brand_complete_test((select id from ids where name = 'archetypes-1')),
  '{"dimensions": {"sage": 87.5, "hero": 87.5, "outlaw": 58.3, "creator": 6.3}, "primary": "sage",
    "secondary": "hero"}'::jsonb,
  'finishing scores it here, as scoring.ts does: means scaled to 0-100, a half rounding up, a tie to the first listed');
select is((select scores::text from public.brand_test_results),
  '{"primary": "sage", "secondary": "hero", "dimensions": {"hero": 87.5, "sage": 87.5, "outlaw": 58.3, "creator": 6.3}}',
  'the result is stored with one decimal');
select is((select status from public.brand_test_sessions where id = (select id from ids where name = 'archetypes-1')),
  'completed', 'the test is finished');
select ok((select completed_at is not null from public.brand_test_sessions), 'with its time');
select is((select detail - 'session_id' from public.brand_events where kind = 'test_completed'),
  '{"instrument": "archetypes", "version": 9001}'::jsonb, 'and recorded');
select is((select stage from public.brand_profiles), 'testing', 'one test of four keeps her at testing');
select throws_ok(format($$ insert into public.brand_test_answers (session_id, item_key, value) values (%L, 'a01', '1')
  $$, (select id from ids where name = 'archetypes-1')), '22023', 'This test is finished or doesn''t exist.',
  'a finished test takes no new answer');
select is_empty(format($$ update public.brand_test_answers set value = '1' where session_id = %L returning item_key $$,
  (select id from ids where name = 'archetypes-1')), 'nor a changed one');
select is_empty(format($$ delete from public.brand_test_answers where session_id = %L returning item_key $$,
  (select id from ids where name = 'archetypes-1')), 'nor loses one');
select throws_ok(format($$ select public.brand_complete_test(%L) $$, (select id from ids where name = 'archetypes-1')),
  'P0002', null, 'and can''t be finished twice');

-- ── The other three ──────────────────────────────────────────────────────────────────────────────
insert into ids values ('big-five', public.brand_start_test('big-five'));
insert into public.brand_test_answers (session_id, item_key, value)
values ((select id from ids where name = 'big-five'), 'b1', '4'), ((select id from ids where name = 'big-five'), 'b2', '2');
select is(public.brand_complete_test((select id from ids where name = 'big-five')),
  '{"dimensions": {"open": 75.0, "calm": 75.0}}'::jsonb, 'traits are scored without a primary or a secondary');

insert into ids values ('values', public.brand_start_test('values'));
insert into public.brand_test_answers (session_id, item_key, value)
values ((select id from ids where name = 'values'), 'v1', '3'), ((select id from ids where name = 'values'), 'v2', '0'),
  ((select id from ids where name = 'values'), 'v3', '1');
select is(public.brand_complete_test((select id from ids where name = 'values')),
  '{"dimensions": {"calm": 66.7}}'::jsonb, 'a scale from 0 scales the same way: 8 over 3 of 4 is 66.7');

insert into ids values ('professional', public.brand_start_test('professional'));
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'role', '"Writer"') $$, (select id from ids where name = 'professional'))), 'too_long',
  'a text over its maxLength is refused');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'role', '"  "') $$, (select id from ids where name = 'professional'))), 'blank', 'so is a blank one');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'role', '5') $$, (select id from ids where name = 'professional'))), 'not_text', 'and a number for text');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'stage', '"early"') $$, (select id from ids where name = 'professional'))), 'not_an_option',
  'a choice takes only its options');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'skills', '[]') $$, (select id from ids where name = 'professional'))), 'no_option',
  'a multiple choice takes at least one');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'skills', '["Code", "Code"]') $$, (select id from ids where name = 'professional'))), 'repeated_option',
  'each once');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'skills', '["Code", "Cooking"]') $$, (select id from ids where name = 'professional'))), 'not_an_option',
  'and only its options');
select is(pg_temp.hint_of(format($$ insert into public.brand_test_answers (session_id, item_key, value)
  values (%L, 'years', '"12"') $$, (select id from ids where name = 'professional'))), 'not_a_number',
  'a number item takes a number');
insert into public.brand_test_answers (session_id, item_key, value)
values ((select id from ids where name = 'professional'), 'role', '"Chef"'),
  ((select id from ids where name = 'professional'), 'skills', '["Code", "Writing"]');
select is(pg_temp.hint_of(format($$ select public.brand_complete_test(%L) $$,
  (select id from ids where name = 'professional'))), 'incomplete', 'a required question still unanswered');
insert into public.brand_test_answers (session_id, item_key, value)
values ((select id from ids where name = 'professional'), 'stage', '"Late"'),
  ((select id from ids where name = 'professional'), 'years', '12.5');
select is(public.brand_complete_test((select id from ids where name = 'professional')), '{}'::jsonb,
  'the questionnaire finishes with its optional story unanswered, and has no scores');
select is((select stage from public.brand_profiles), 'tested', 'all four done: she is tested');
select is((select count(*)::integer from public.brand_events where kind = 'tests_completed'), 1, 'recorded once');

-- ── A retake keeps the history and the stage ─────────────────────────────────────────────────────
insert into ids values ('archetypes-2', public.brand_start_test('archetypes'));
select isnt((select id from ids where name = 'archetypes-2'), (select id from ids where name = 'archetypes-1'),
  'retaking a finished test starts a new one');
select is((select detail ->> 'retake' from public.brand_events where kind = 'test_started'
           and detail ->> 'session_id' = (select id::text from ids where name = 'archetypes-2')), 'true',
  'recorded as a retake');
select is((select stage from public.brand_profiles), 'tested', 'and the stage stays: it never goes back');
insert into public.brand_test_answers (session_id, item_key, value)
select (select id from ids where name = 'archetypes-2'), k, '3'
from unnest(array['a01', 'a02', 'a03', 'a04', 'a05', 'a06', 'a07', 'c1', 'c2', 'c3', 'c4']) k;
select is(public.brand_complete_test((select id from ids where name = 'archetypes-2')),
  '{"dimensions": {"sage": 50.0, "hero": 50.0, "outlaw": 50.0, "creator": 50.0}, "primary": "sage",
    "secondary": "hero"}'::jsonb, 'everything neutral: every dimension at 50, the first two listed first');
select is((select count(*)::integer from public.brand_test_results r
           where r.session_id in (select id from ids where name like 'archetypes-%')), 2,
  'both archetype results are kept');
select is((select count(*)::integer from public.brand_events where kind = 'tests_completed'), 1,
  'and "all four done" isn''t recorded again');

-- ── Events: forward only ─────────────────────────────────────────────────────────────────────────
select is(public.brand_record_event('signed_up'), 'tested', 'a later sign-up event doesn''t move her back');
select is(public.brand_start('Be known for clear writing', 'Technical writer', 'Mid-career', 'consent-2027-01'),
  'tested', 'nor does agreeing to a newer consent');
select is((select consent_version from public.brand_profiles), 'consent-2027-01', 'which is kept');
select throws_ok($$ select public.brand_record_event('tests_completed') $$, '22023', null,
  'an event that work proves can''t be reported');
select throws_ok($$ select public.brand_record_event('book_ready') $$, '22023', null, 'nor can a book');
select throws_ok($$ select public.brand_record_event('book_exported', '[]') $$, '22023', null,
  'a detail is an object');
select throws_ok($$ select public.brand_record_event('book_exported', jsonb_build_object('x', repeat('y', 4001))) $$,
  '22023', null, 'of at most 4,000 bytes');
select is(public.brand_record_event('interview_done', '{"turns": 6}'), 'interviewed',
  'the interview, reported, moves her on');
select throws_ok($$ update public.brand_profiles set stage = 'signed_up' $$, '42501', null,
  'she can''t set her stage herself');
select throws_ok($$ update public.brand_profiles set consent_at = now() - interval '1 year' $$, '42501', null,
  'nor her consent''s time');
select lives_ok($$ update public.brand_profiles set goal = 'Be known for kind writing' $$, 'but can change her goal');

reset role;
select is(public.brand_log_event('00000000-0000-4000-b000-0000000003a1', 'started'), 'interviewed',
  'brand_log_event itself never moves a stage back');
select is(public.brand_log_event('00000000-0000-4000-b000-0000000003a1', 'book_exported'), 'book_edited',
  'and may skip stages forward');
select is(public.brand_log_event('00000000-0000-4000-b000-0000000003a2', 'analysis_saved'), 'signed_up',
  'an event for someone without a profile makes one at signed_up');

-- ── Two-step verification ────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000003a3', 'aal1');
select is(pg_temp.hint_of($$ select public.brand_start('Goal', 'Role', 'Stage', 'v1') $$), 'second_factor_required',
  'Vic, with an authenticator app, can''t start at aal1');
select is(pg_temp.hint_of($$ select public.brand_start_test('archetypes') $$), 'second_factor_required',
  'nor start a test');
select pg_temp.session('00000000-0000-4000-b000-0000000003a3', 'aal2');
select is(public.brand_start('Goal', 'Role', 'Stage', 'v1'), 'started', 'at aal2 he can');

-- ── anon ──────────────────────────────────────────────────────────────────────────────────────────
reset role;
set local role anon;
select throws_ok($$ select public.brand_start('Goal', 'Role', 'Stage', 'v1') $$, '42501', null,
  'anon can''t start');
select throws_ok($$ select public.brand_start_test('archetypes') $$, '42501', null, 'nor start a test');
select throws_ok($$ select public.brand_complete_test(gen_random_uuid()) $$, '42501', null, 'nor finish one');
select throws_ok($$ select public.brand_record_event('signed_up') $$, '42501', null, 'nor record an event');

-- ── Inside: the helpers are nobody's to call ─────────────────────────────────────────────────────
reset role;
select ok(not has_function_privilege('authenticated', 'public.brand_log_event(uuid, text, jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public.brand_score_session(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.brand_caller()', 'execute'),
  'a signed-in person can''t record an event, score a session or pass as the caller directly');
select is(public.brand_stages(),
  array['signed_up', 'started', 'testing', 'tested', 'interviewed', 'analysed', 'book_ready', 'book_edited'],
  'the stages are stages.ts''s, in order');
select is(
  (select jsonb_object_agg(k, public.brand_event_stage(k))
   from unnest(array['signed_up', 'started', 'test_started', 'test_completed', 'tests_completed', 'interview_done',
     'analysis_saved', 'analysed', 'book_queued', 'book_ready', 'book_edited', 'book_restored', 'book_exported']) k),
  '{"signed_up": "signed_up", "started": "started", "test_started": "testing", "test_completed": "testing",
    "tests_completed": "tested", "interview_done": "interviewed", "analysis_saved": null, "analysed": "analysed",
    "book_queued": null, "book_ready": "book_ready", "book_edited": "book_edited", "book_restored": "book_edited",
    "book_exported": "book_edited"}'::jsonb,
  'each event moves to stages.ts''s stage');

select * from finish();
rollback;
