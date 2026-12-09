-- Tests v2's pages (#617, ADR-0060): the five tests listed and shown without their scoring key or norms, started at
-- the basic level, every answer checked against its kind under the contract's keys (Likert values and columns,
-- choices, most and least, piles and ranks with notes, sliders and importance, written text kept private, a gated
-- section's opt-in and its mood checks), a level finished once complete, advanced while the access port says active
-- (everyone, until the payment task), and another account refused everywhere. Run with `supabase test db`.
begin;
select plan(87);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-b000-0000000006b1', 'ada@brand-v2-answers.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000006b2', 'bo@brand-v2-answers.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000006b3', 'cy@brand-v2-answers.test.xomoni.com', 'authenticated', 'authenticated');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text,
    true);
end $$;
-- The hint a statement fails with (answers-v2.ts's codes), or null when it succeeds.
create function pg_temp.hint_of(statement text) returns text language plpgsql as $$
declare
  found text;
begin
  execute statement;
  return null;
exception when others then
  get stacked diagnostics found = pg_exception_hint;
  return coalesce(found, '(no hint)');
end $$;
-- Saves `value` under `answer_key` in the session named `name` in ids, as the person signed in.
create function pg_temp.answer(name text, answer_key text, value jsonb) returns void language sql as $$
  insert into public.brand_test_answers (session_id, item_key, value)
  values ((select id from ids where ids.name = answer.name), answer_key, value)
  on conflict (session_id, item_key) do update set value = excluded.value
$$;
create function pg_temp.hint_of_answer(name text, answer_key text, value jsonb) returns text language sql as $$
  select pg_temp.hint_of(format('select pg_temp.answer(%L, %L, %L::jsonb)', name, answer_key, value))
$$;
grant execute on function pg_temp.session(text, text), pg_temp.hint_of(text), pg_temp.answer(text, text, jsonb),
  pg_temp.hint_of_answer(text, text, jsonb) to authenticated;

update public.brand_instruments set active = false where active;

-- A synthetic v2 test with every kind a person answers, as the seed tool writes it (levels filled in).
insert into public.brand_instruments (key, version, schema_version, kind, active, definition) values
('values-why', 9601, 2, 'parts', true, $${
  "schema": 2, "key": "values-why", "version": 9601, "title": "Fixture values", "intro": "Synthetic.",
  "minutes": {"basic": 3, "advanced": 9},
  "attribution": {"text": "Synthetic credit.", "urls": ["https://example.org/credit"]},
  "references": [{"cite": "Synthetic source.", "url": "https://example.org/source"}, {"cite": "Offline.", "url": ""}],
  "dimensions": [{"key": "d-a", "name": "A", "description": "Made up."}, {"key": "d-b", "name": "B", "description": "Made up."},
    {"key": "d-c", "name": "C", "description": "Made up."}],
  "norms": {"sample": {"name": "Secret sample", "size": 10, "source": "Made up.", "licence": "None"}, "groups": [],
    "scales": [{"scale": "d-a", "tables": [{"points": [{"mean": 1, "percentile": 0}, {"mean": 5, "percentile": 100}]}]}]},
  "parts": [
    {"key": "traits", "kind": "likert", "level": "basic", "score": "dimension", "unknownLabel": "Can't say",
     "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
     "items": [{"key": "p1", "level": "basic", "text": "Synthetic.", "dimension": "d-a", "reverse": true, "tags": ["secret-tag"]},
               {"key": "p2", "level": "advanced", "text": "Synthetic.", "dimension": "d-b", "reverse": false}]},
    {"key": "life", "kind": "likert", "level": "basic", "score": "none",
     "scale": {"min": 1, "max": 7, "anchors": [{"point": 1, "label": "Low"}, {"point": 7, "label": "High"}]},
     "columns": [{"key": "now", "label": "Now"}, {"key": "later", "label": "In a year"}],
     "items": [{"key": "l1", "level": "basic", "text": "Synthetic.", "reverse": false}]},
    {"key": "pick", "kind": "choice", "level": "basic",
     "options": [{"key": "o1", "text": "One", "dimension": "d-c"}, {"key": "o2", "text": "Two"}, {"key": "o3", "text": "Three"}],
     "items": [{"key": "c1", "level": "basic", "text": "Synthetic.", "pick": {"min": 1, "max": 2}, "required": true},
               {"key": "c2", "level": "basic", "text": "Synthetic.", "pick": {"min": 1, "max": 1}, "required": false}]},
    {"key": "fc", "kind": "forced-choice", "level": "basic", "labels": {"most": "Most", "least": "Least"},
     "blocks": [{"key": "b1", "level": "basic", "statements": [{"key": "s1", "text": "S1", "dimension": "d-a"},
       {"key": "s2", "text": "S2", "dimension": "d-b"}, {"key": "s3", "text": "S3", "dimension": "d-c"}]}]},
    {"key": "cards", "kind": "cards", "level": "basic",
     "piles": [{"key": "very", "label": "Very", "points": 2, "maxShare": 0.5}, {"key": "some", "label": "Some", "points": 1},
       {"key": "not", "label": "Not", "points": 0}],
     "cards": [{"key": "k1", "level": "basic", "name": "K1", "dimension": "d-a"}, {"key": "k2", "level": "basic", "name": "K2"},
       {"key": "k3", "level": "basic", "name": "K3"}, {"key": "k4", "level": "basic", "name": "K4"}],
     "rank": {"from": ["very", "some"], "basic": 1, "advanced": 2},
     "note": {"level": "advanced", "prompt": "Why?", "maxLength": 20}},
    {"key": "sl", "kind": "sliders", "level": "basic",
     "scale": {"min": -2, "max": 2, "anchors": [{"point": -2, "label": "Left"}, {"point": 2, "label": "Right"}]},
     "importance": {"max": 3, "label": "Matters"},
     "items": [{"key": "sl1", "level": "basic", "left": {"label": "L", "dimension": "d-a"}, "right": {"label": "R", "dimension": "d-b"}}]},
    {"key": "w", "kind": "written", "level": "basic",
     "items": [{"key": "w1", "level": "basic", "text": "Synthetic.", "lines": "many", "maxLength": 2000, "skippable": true, "private": true},
               {"key": "w2", "level": "basic", "text": "Synthetic.", "lines": "one", "maxLength": 10, "skippable": false, "private": false}]},
    {"key": "g", "kind": "gated", "level": "advanced", "title": "Optional", "minAge": 18,
     "gate": {"text": "Optional.", "confirm": [{"key": "ok1", "text": "I want to."}, {"key": "ok2", "text": "I can stop."}]},
     "mood": {"scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
       "before": {"key": "mb", "text": "Now?"}, "after": {"key": "ma", "text": "And now?"}, "lowAt": 2},
     "parts": [{"key": "gw", "kind": "written", "level": "advanced",
       "items": [{"key": "gw1", "level": "advanced", "text": "Synthetic.", "lines": "many", "maxLength": 2000, "skippable": true, "private": true}]}]}
  ]}$$::jsonb),
('values', 9601, 1, 'likert', true, '{
  "key": "values", "version": 9601, "kind": "likert", "title": "First values", "intro": "Rate each.",
  "scale": {"min": 1, "max": 2, "labels": ["No", "Yes"]},
  "dimensions": [{"key": "calm", "name": "Calm", "description": "C."}],
  "items": [{"key": "v1", "text": "v1", "dimension": "calm", "reverse": false}]}');

insert into public.brand_profiles (user_id, consent_at, consent_version) values
  ('00000000-0000-4000-b000-0000000006b1', now(), 'v1'),
  ('00000000-0000-4000-b000-0000000006b2', now(), 'v1');
-- The five tests' own consents (#622), the mood checks' and the opt-in section's, as the website gives them.
insert into public.brand_consents (user_id, scope, version, adult)
select u, s, 'v1', true
from unnest(array['00000000-0000-4000-b000-0000000006b1', '00000000-0000-4000-b000-0000000006b2']::uuid[]) u,
  unnest(array['tests', 'mood', 'section:values-why:g']) s;

-- ── The column and the grants ───────────────────────────────────────────────────────────────────
select col_default_is('public', 'brand_test_sessions', 'level', 'basic', 'a take starts at basic');
select ok(not has_column_privilege('authenticated', 'public.brand_test_sessions', 'level', 'UPDATE'),
  'nobody moves their own take to advanced by hand');
select ok(has_function_privilege('authenticated', 'public.brand_my_test_v2(text)', 'execute')
  and has_function_privilege('authenticated', 'public.brand_continue_advanced(uuid)', 'execute'),
  'a signed-in person calls the five tests'' functions');
select ok(not has_function_privilege('anon', 'public.brand_tests_v2()', 'execute')
  and not has_function_privilege('anon', 'public.brand_start_test_v2(text)', 'execute'), 'a visitor calls none');
select ok(not has_function_privilege('authenticated', 'public.brand_advanced_access(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.brand_public_instrument_v2(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.brand_v2_checked_answer(jsonb, text, jsonb, text, jsonb)', 'execute'),
  'nor the helpers, the access port or the public view directly');
select is(public.brand_advanced_access('00000000-0000-4000-b000-0000000006b1'), 'active',
  'until the payment task (#620), everyone has the advanced level');

-- ── Reading ─────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006b1', 'aal1');
select is((select jsonb_agg(x ->> 'key') from jsonb_array_elements(public.brand_tests_v2()) x), '["values-why"]'::jsonb,
  'the active v2 tests are listed');
select is(public.brand_tests_v2() -> 0 -> 'questions', '{"basic": 13, "advanced": 18}'::jsonb,
  'with how many questions each level asks');
select is((select jsonb_agg(x ->> 'key') from jsonb_array_elements(public.brand_active_instruments()) x),
  '["values"]'::jsonb, 'and the first tests'' list is unchanged');
select is(public.brand_my_test_v2('values-why') -> 'session', 'null'::jsonb, 'before a take, no session');
select is(public.brand_my_test_v2('values-why') #>> '{instrument,title}', 'Fixture values', 'but the test is there');
select is(public.brand_my_test_v2('values-why') #> '{instrument,references}',
  '[{"cite": "Synthetic source.", "url": "https://example.org/source"}, {"cite": "Offline.", "url": ""}]'::jsonb,
  'with its references');
select is(public.brand_my_test_v2('values-why') #>> '{instrument,attribution,text}', 'Synthetic credit.',
  'and its credit');
select ok(not (public.brand_my_test_v2('values-why')::text ~ '(norms|Secret sample|"reverse"|secret-tag|"points"|"score")'),
  'never its norms, its reverse keys, its tags, its piles'' points or its scoring mode');
select ok(not ((public.brand_my_test_v2('values-why') #> '{instrument,parts}')::text ~ '"dimension"'),
  'nor what any question scores');
select is(public.brand_my_test_v2('archetype-shadow'), null, 'a test that isn''t there is null');

-- ── Starting ────────────────────────────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000006b3', 'aal1');
select is(pg_temp.hint_of($$ select public.brand_start_test_v2('values-why') $$), 'consent_required',
  'a person who never agreed can''t start');
select pg_temp.session('00000000-0000-4000-b000-0000000006b1', 'aal1');
select throws_ok($$ select public.brand_start_test_v2('values') $$, 'P0002', 'No such test.',
  'a first-contract test isn''t started as a v2 one');
insert into ids values ('ada', public.brand_start_test_v2('values-why'));
select is(public.brand_start_test_v2('values-why'), (select id from ids where name = 'ada'),
  'starting again returns the take in progress');
select is(public.brand_my_test_v2('values-why') #>> '{session,level}', 'basic', 'at the basic level');
select is(public.brand_test_session((select id from ids where name = 'ada')), null,
  'the first contract''s reader never returns a v2 take');

-- ── Answers, kind by kind ───────────────────────────────────────────────────────────────────────
select is(pg_temp.hint_of_answer('ada', 'p1', '4'), null, 'a Likert point is saved');
select is(pg_temp.hint_of_answer('ada', 'p1', '"unknown"'), null, 'and can''t say, where the part has it');
select is(pg_temp.hint_of_answer('ada', 'p1', '6'), 'not_on_scale', 'off the scale is refused');
select is(pg_temp.hint_of_answer('ada', 'p1', '2.5'), 'not_on_scale', 'so is half a point');
select is(pg_temp.hint_of_answer('ada', 'p2', '3'), 'not_this_level', 'an advanced question is refused at basic');
select is(pg_temp.hint_of_answer('ada', 'nope', '3'), 'unknown_item', 'a key the test doesn''t have is refused');
select is(pg_temp.hint_of_answer('ada', 'l1', '{"now": 3}'), null, 'one column of a Likert item is saved');
select is(pg_temp.hint_of_answer('ada', 'l1', '{"now": 3, "later": 7}'), null, 'and both');
select is(pg_temp.hint_of_answer('ada', 'l1', '{"soon": 3}'), 'bad_shape', 'a column the part doesn''t have is refused');
select is(pg_temp.hint_of_answer('ada', 'l1', '"unknown"'), 'bad_shape', 'as is one value for two columns');
select is(pg_temp.hint_of_answer('ada', 'c1', '["o1", "o2"]'), null, 'two options, where two may be picked');
select is(pg_temp.hint_of_answer('ada', 'c1', '["o1", "o2", "o3"]'), 'too_many_options', 'three are too many');
select is(pg_temp.hint_of_answer('ada', 'c1', '["o4"]'), 'not_an_option', 'an option the question hasn''t is refused');
select is(pg_temp.hint_of_answer('ada', 'c1', '["o1", "o1"]'), 'repeated_option', 'an option twice is refused');
select is(pg_temp.hint_of_answer('ada', 'c1', '[]'), 'no_option', 'no option is refused');
select is(pg_temp.hint_of_answer('ada', 'b1', '{"most": "s1"}'), null, 'most like me alone is saved');
select is(pg_temp.hint_of_answer('ada', 'b1', '{"most": "s1", "least": "s1"}'), 'same_most_least',
  'one statement can''t be most and least');
select is(pg_temp.hint_of_answer('ada', 'b1', '{"most": "s9"}'), 'not_an_option', 'a statement of another block is refused');
select is(pg_temp.hint_of_answer('ada', 'b1', '{"most": "s1", "least": "s2", "and": "s3"}'), 'bad_shape',
  'anything but most and least is refused');
select is(pg_temp.hint_of_answer('ada', 'b1', '{"most": "s1", "least": "s2"}'), null, 'most and least are saved');
select is(pg_temp.hint_of_answer('ada', 'k1', '"very"'), null, 'a card goes in a pile');
select is(pg_temp.hint_of_answer('ada', 'k2', '"very"'), null, 'and another');
select is(pg_temp.hint_of_answer('ada', 'k3', '"very"'), 'pile_full', 'a pile holds at most its share of the cards');
select is(pg_temp.hint_of_answer('ada', 'k3', '"maybe"'), 'not_an_option', 'a pile the part hasn''t is refused');
select pg_temp.answer('ada', 'k3', '"not"');
select is(pg_temp.hint_of_answer('ada', 'cards', '{"order": ["k3"]}'), 'not_ranked_pile',
  'a card from a pile that isn''t ranked can''t be ranked');
select is(pg_temp.hint_of_answer('ada', 'cards', '{"order": ["k1", "k2"]}'), 'too_many_ranked',
  'basic ranks only its count');
select is(pg_temp.hint_of_answer('ada', 'cards', '{"order": ["k1"], "notes": {"k1": "Because."}}'), 'bad_shape',
  'notes are advanced here');
select is(pg_temp.hint_of_answer('ada', 'cards', '{"order": ["k1"]}'), null, 'a ranking is saved');
select is(pg_temp.hint_of_answer('ada', 'sl1', '{"value": -2, "importance": 3}'), null, 'a slider and its importance');
select is(pg_temp.hint_of_answer('ada', 'sl1', '{"value": 3}'), 'not_on_scale', 'a slider past its pole is refused');
select is(pg_temp.hint_of_answer('ada', 'sl1', '{"value": 0, "importance": 4}'), 'not_on_scale',
  'importance past its max is refused');
select is(pg_temp.hint_of_answer('ada', 'w1', '{"text": "Mine.", "private": false}'), null, 'a written answer is saved');
select is((select value from public.brand_test_answers where item_key = 'w1'), '{"text": "Mine.", "private": true}'::jsonb,
  'marked private as its prompt says, whatever the page sent');
select is(pg_temp.hint_of_answer('ada', 'w2', '{"skipped": true}'), 'not_skippable', 'a prompt that must be answered can''t be skipped');
select is(pg_temp.hint_of_answer('ada', 'w2', '{"text": "far too long"}'), 'too_long', 'past its length is refused');
select is(pg_temp.hint_of_answer('ada', 'w2', '{"text": "   "}'), 'blank', 'a blank answer is refused');

-- ── Finishing basic ─────────────────────────────────────────────────────────────────────────────
select is(pg_temp.hint_of($$ select public.brand_complete_test_v2((select id from ids where name = 'ada')) $$),
  'incomplete', 'basic isn''t finished with a question left');
select pg_temp.answer('ada', 'w2', '{"text": "Short."}');
select pg_temp.answer('ada', 'w1', '{"skipped": true}');
select pg_temp.answer('ada', 'k4', '"some"');
select is(public.brand_complete_test_v2((select id from ids where name = 'ada')), 'basic',
  'with every basic question answered (an optional choice left empty, a prompt skipped), basic is finished');
select is(pg_temp.hint_of_answer('ada', 'p1', '3'), 'unknown_item', 'a finished take takes no answer');

-- ── Advanced, while the access port says active (everyone, until #620) ──────────────────────────
-- The port refusing, as the payment task's will for someone without the level: the take stays at basic.
reset role;
create or replace function public.brand_advanced_access(target uuid) returns text language sql stable set search_path = ''
  as $$ select 'none'::text $$;
set local role authenticated;
select is(pg_temp.hint_of($$ select public.brand_continue_advanced((select id from ids where name = 'ada')) $$),
  'advanced_locked', 'when the access port refuses, a take stays at basic');
reset role;
create or replace function public.brand_advanced_access(target uuid) returns text language sql stable set search_path = ''
  as $$ select 'active'::text $$;
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006b1', 'aal1');
select lives_ok($$ select public.brand_continue_advanced((select id from ids where name = 'ada')) $$,
  'with it, the same take goes on to advanced');
select is((public.brand_my_test_v2('values-why') -> 'session') - 'answers'::text - 'id'::text - 'started_at'::text,
  '{"level": "advanced", "status": "in_progress", "completed_at": null}'::jsonb, 'open again, at advanced');
select is((select count(*) from public.brand_test_answers a join ids on ids.id = a.session_id), 12::bigint,
  'with every basic answer kept');
select is(pg_temp.hint_of_answer('ada', 'p2', '2'), null, 'an advanced question is now answered');
select pg_temp.session('00000000-0000-4000-b000-0000000006b2', 'aal1');
select throws_ok($$ select pg_temp.answer('ada', 'p1', '3') $$, '42501', null,
  'another person can''t answer in her take in progress');
select pg_temp.session('00000000-0000-4000-b000-0000000006b1', 'aal1');
select is((select value from public.brand_test_answers where item_key = 'p1'), '"unknown"'::jsonb,
  'and her answer is unchanged');
select is(pg_temp.hint_of_answer('ada', 'cards', '{"order": ["k1", "k4"], "notes": {"k1": "Because."}}'), null,
  'advanced ranks more, with notes');
select is(pg_temp.hint_of_answer('ada', 'cards', '{"order": ["k1"], "notes": {"k1": "This note is far too long."}}'),
  'too_long', 'a note past its length is refused');

-- ── The gated section ───────────────────────────────────────────────────────────────────────────
select is(pg_temp.hint_of_answer('ada', 'gw1', '{"text": "Mine."}'), 'gate_closed', 'nothing inside before the opt-in');
select is(pg_temp.hint_of_answer('ada', 'mb', '3'), 'gate_closed', 'nor the mood check');
select is(pg_temp.hint_of_answer('ada', 'g', '{"optIn": true, "adult": true, "confirmed": ["ok1"]}'),
  'gate_unconfirmed', 'the opt-in needs every confirmation');
select is(pg_temp.hint_of_answer('ada', 'g', '{"optIn": true, "confirmed": ["ok1", "ok2"]}'), 'gate_unconfirmed',
  'and 18 or over');
select is(pg_temp.hint_of_answer('ada', 'g', '{"optIn": true, "adult": true, "confirmed": ["ok2", "ok1"]}'), null,
  'then the person is in');
select is(pg_temp.hint_of_answer('ada', 'ma', '4'), 'gate_closed', 'the mood after needs the mood before');
select is(pg_temp.hint_of_answer('ada', 'mb', '9'), 'not_on_scale', 'a mood off its scale is refused');
select is(pg_temp.hint_of_answer('ada', 'mb', '3'), null, 'the mood before is saved');
select is(pg_temp.hint_of_answer('ada', 'gw1', '{"text": "Mine."}'), null, 'then the section''s questions');
select is(pg_temp.hint_of_answer('ada', 'g', '{"optIn": false}'), 'gate_has_answers',
  'leaving the section needs its answers cleared first');
delete from public.brand_test_answers where item_key in ('mb', 'gw1');
select is(pg_temp.hint_of_answer('ada', 'g', '{"optIn": false}'), null, 'and then it is left');
select is(public.brand_complete_test_v2((select id from ids where name = 'ada')), 'advanced',
  'a section left counts as done, and advanced is finished');

-- ── Another account ─────────────────────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000006b2', 'aal1');
select is(public.brand_my_test_v2('values-why') -> 'session', 'null'::jsonb, 'another person sees none of her take');
select is((select count(*) from public.brand_test_answers), 0::bigint, 'nor any of her answers');
select throws_ok($$ select public.brand_complete_test_v2((select id from ids where name = 'ada')) $$, 'P0002', null,
  'nor finishes it');
select throws_ok($$ select public.brand_continue_advanced((select id from ids where name = 'ada')) $$, 'P0002', null,
  'nor moves it to advanced');
select throws_ok($$ select public.brand_complete_test((select id from ids where name = 'ada')) $$, 'P0002', null,
  'and the first contract''s finishing never takes a v2 take');
reset role;

set local role anon;
select throws_ok($$ select public.brand_tests_v2() $$, '42501', null, 'a visitor lists nothing');
reset role;

select * from finish();
rollback;
