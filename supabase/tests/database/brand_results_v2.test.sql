-- Tests v2's results (#621, ADR-0062): `brand_result_input_v2` gives the website's server what it scores a result
-- from. The caller's latest take of one of the five tests with a finished level, that level (basic while advanced is in
-- progress), and the version taken, whole, its scoring key, norms and report included; the answers as stored, a written
-- one with its `private` flag. Nothing before a level is finished, nothing of another account's, nothing for a key that
-- isn't a v2 test, and nothing to a visitor. Run with `supabase test db`.
begin;
select plan(31);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-b000-0000000006c1', 'ada@brand-results-v2.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000006c2', 'bo@brand-results-v2.test.xomoni.com', 'authenticated', 'authenticated');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

create function pg_temp.session(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', 'aal1')::text,
    true);
end $$;
-- Saves `value` under `answer_key` in the session named `name` in ids, as the person signed in.
create function pg_temp.answer(name text, answer_key text, value jsonb) returns void language sql as $$
  insert into public.brand_test_answers (session_id, item_key, value)
  values ((select id from ids where ids.name = answer.name), answer_key, value)
  on conflict (session_id, item_key) do update set value = excluded.value
$$;
-- The id of the session named `name` in ids.
create function pg_temp.take_id(name text) returns uuid language sql as $$
  select id from ids where ids.name = take_id.name
$$;
-- The caller's result input for values-why.
create function pg_temp.result() returns jsonb language sql as $$
  select public.brand_result_input_v2('values-why')
$$;
grant execute on function pg_temp.session(text), pg_temp.answer(text, text, jsonb), pg_temp.take_id(text),
  pg_temp.result() to authenticated;

update public.brand_instruments set active = false where active;

-- A synthetic v2 test, as the seed tool writes it: a Likert part with a basic and an advanced item, and two written
-- prompts, one private. Its scoring key, norms and report are what the person never sees while taking it.
insert into public.brand_instruments (key, version, schema_version, kind, active, definition) values
('values-why', 9701, 2, 'parts', true, $${
  "schema": 2, "key": "values-why", "version": 9701, "title": "Fixture results", "intro": "Synthetic.",
  "minutes": {"basic": 2, "advanced": 4},
  "dimensions": [{"key": "d-a", "name": "A", "description": "Made up."}, {"key": "d-b", "name": "B", "description": "Made up."}],
  "norms": {"sample": {"name": "Secret sample", "size": 10, "source": "Made up.", "licence": "None"}, "groups": [],
    "scales": [{"scale": "d-a", "tables": [{"points": [{"mean": 1, "percentile": 0}, {"mean": 5, "percentile": 100}]}]}]},
  "report": {"summary": "Synthetic report key."},
  "parts": [
    {"key": "traits", "kind": "likert", "level": "basic", "score": "dimension",
     "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
     "items": [{"key": "p1", "level": "basic", "text": "Synthetic.", "dimension": "d-a", "reverse": true},
               {"key": "p2", "level": "advanced", "text": "Synthetic.", "dimension": "d-b", "reverse": false}]},
    {"key": "w", "kind": "written", "level": "basic",
     "items": [{"key": "w1", "level": "basic", "text": "Synthetic.", "lines": "many", "maxLength": 200, "skippable": true, "private": true},
               {"key": "w2", "level": "basic", "text": "Synthetic.", "lines": "one", "maxLength": 20, "skippable": false, "private": false}]}
  ]}$$::jsonb);

insert into public.brand_profiles (user_id, consent_at, consent_version) values
  ('00000000-0000-4000-b000-0000000006c1', now(), 'v1'),
  ('00000000-0000-4000-b000-0000000006c2', now(), 'v1');
-- The five tests' own consent (#622), as the website gives it: answers are refused without it.
insert into public.brand_consents (user_id, scope, version, adult)
select u, 'tests', 'v1', true
from unnest(array['00000000-0000-4000-b000-0000000006c1', '00000000-0000-4000-b000-0000000006c2']::uuid[]) u;

-- ── Who may call it ─────────────────────────────────────────────────────────────────────────────
select ok(has_function_privilege('authenticated', 'public.brand_result_input_v2(text)', 'execute'),
  'a signed-in person calls it');
select ok(not has_function_privilege('anon', 'public.brand_result_input_v2(text)', 'execute'), 'a visitor doesn''t');
set local role anon;
select throws_ok($$ select public.brand_result_input_v2('values-why') $$, '42501', null, 'and is refused');
reset role;

-- ── Before a level is finished ──────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c1');
select is(pg_temp.result(), null, 'before a take, there is no result');
insert into ids values ('ada', public.brand_start_test_v2('values-why'));
select pg_temp.answer('ada', 'p1', '4');
select is(pg_temp.result(), null, 'nor while basic is in progress');

-- ── Basic finished ──────────────────────────────────────────────────────────────────────────────
select pg_temp.answer('ada', 'w1', '{"text": "Mine."}');
select pg_temp.answer('ada', 'w2', '{"text": "Open."}');
select is(public.brand_complete_test_v2(pg_temp.take_id('ada')), 'basic', 'basic is finished');
select is(pg_temp.result() ->> 'level', 'basic', 'then the result is at basic');
select is((pg_temp.result() ->> 'session_id')::uuid, pg_temp.take_id('ada'), 'of her take');
select isnt(pg_temp.result() -> 'completed_at', 'null'::jsonb, 'with when it was finished');
select is(pg_temp.result() #>> '{definition,version}', '9701', 'and the version taken');
select is(pg_temp.result() #>> '{definition,parts,0,items,0,dimension}', 'd-a',
  'whole: what each question scores');
select is(pg_temp.result() #>> '{definition,parts,0,items,0,reverse}', 'true', 'its reverse keys');
select is(pg_temp.result() #>> '{definition,norms,sample,name}', 'Secret sample', 'its norms');
select is(pg_temp.result() #> '{definition,report}', '{"summary": "Synthetic report key."}'::jsonb, 'and its report');
select is(pg_temp.result() -> 'answers',
  '{"p1": 4, "w1": {"text": "Mine.", "private": true}, "w2": {"text": "Open.", "private": false}}'::jsonb,
  'with her answers, a written one marked private as its prompt says');

-- ── Advanced in progress, then finished ─────────────────────────────────────────────────────────
select lives_ok($$ select public.brand_continue_advanced(pg_temp.take_id('ada')) $$, 'she goes on to advanced');
select is(pg_temp.result() ->> 'level', 'basic', 'while advanced is in progress, the result is basic''s');
select is((pg_temp.result() ->> 'session_id')::uuid, pg_temp.take_id('ada'), 'of the same take');
select pg_temp.answer('ada', 'p2', '2');
select is(public.brand_complete_test_v2(pg_temp.take_id('ada')), 'advanced', 'advanced is finished');
select is(pg_temp.result() ->> 'level', 'advanced', 'then the result is at advanced');
select is(pg_temp.result() #> '{answers,p2}', '2'::jsonb, 'with the advanced answers');

-- ── Another account, another key ───────────────────────────────────────────────────────────────
select is(public.brand_result_input_v2('archetype-shadow'), null, 'a key that isn''t a test is null');
select pg_temp.session('00000000-0000-4000-b000-0000000006c2');
select is(pg_temp.result(), null, 'another person never gets her take');
insert into ids values ('bo', public.brand_start_test_v2('values-why'));
select is(pg_temp.result(), null, 'not even once they have one in progress');
reset role;

-- ── A second take, of a newer version ───────────────────────────────────────────────────────────
-- Inside one transaction now() doesn't move: her first take is dated a day back, as it would be.
update public.brand_test_sessions set started_at = started_at - interval '1 day' where id = pg_temp.take_id('ada');
update public.brand_instruments set active = false where key = 'values-why';
insert into public.brand_instruments (key, version, schema_version, kind, active, definition)
select key, 9702, 2, kind, true, jsonb_set(definition, '{version}', '9702')
from public.brand_instruments where key = 'values-why' and version = 9701;

set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c1');
insert into ids values ('ada2', public.brand_start_test_v2('values-why'));
select isnt(pg_temp.take_id('ada2'), pg_temp.take_id('ada'), 'starting again after a finished take is a new take');
select is((pg_temp.result() ->> 'session_id')::uuid, pg_temp.take_id('ada'),
  'while it is in progress, the finished one is still the result');
select is(pg_temp.result() #>> '{definition,version}', '9701', 'on the version it was taken on');
select pg_temp.answer('ada2', 'p1', '1');
select pg_temp.answer('ada2', 'w1', '{"skipped": true}');
select pg_temp.answer('ada2', 'w2', '{"text": "Again."}');
select is(public.brand_complete_test_v2(pg_temp.take_id('ada2')), 'basic', 'the new take''s basic is finished');
select is((pg_temp.result() ->> 'session_id')::uuid, pg_temp.take_id('ada2'),
  'then the latest finished take is the result, though the earlier one went further');
select is(pg_temp.result() - 'completed_at'::text - 'session_id'::text - 'definition'::text,
  '{"level": "basic", "answers": {"p1": 1, "w1": {"skipped": true}, "w2": {"text": "Again.", "private": false}}}'::jsonb,
  'at its level, with its own answers only');
select is(pg_temp.result() #>> '{definition,version}', '9702', 'and the version it was taken on');
reset role;

select * from finish();
rollback;
