-- Tests v2 (#616, ADR-0060): `brand_instruments` holds the five tests in contract v2 beside the four first tests.
-- A v2 row has `schema_version` 2, the kind `parts` and a definition in the contract's frame; a first-contract row
-- keeps its checks. A v2 test seeded active is never listed, shown or started before #617 switches the five on, and
-- a version people have taken stays frozen, its contract included. Run with `supabase test db`.
begin;
select plan(39);

insert into auth.users (id, email, aud, role)
values ('00000000-0000-4000-b000-0000000006a1', 'ada@brand-tests-v2.test.xomoni.com', 'authenticated', 'authenticated');

create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text,
    true);
end $$;
grant execute on function pg_temp.session(text, text) to authenticated;

-- A v2 test's smallest frame: one basic Likert part, and a gated section and a rater form, both advanced.
create function pg_temp.v2(key text, version integer) returns jsonb language sql as $$
  select jsonb_build_object('schema', 2, 'key', key, 'version', version, 'title', 'Fixture test', 'intro', 'Synthetic.',
    'dimensions', '[{"key": "fixture-owl", "name": "Owl", "description": "Made up."}]'::jsonb,
    'parts', '[
      {"key": "traits", "kind": "likert", "level": "basic",
       "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
       "items": [{"key": "p01", "text": "Synthetic statement.", "dimension": "fixture-owl"}]},
      {"key": "shadow", "kind": "gated", "level": "advanced", "title": "Fixture section", "minAge": 18,
       "gate": {"text": "Optional.", "confirm": [{"key": "adult", "text": "I am 18 or over."}]},
       "mood": {"scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
         "before": {"key": "mood-before", "text": "Now?"}, "after": {"key": "mood-after", "text": "And now?"}, "lowAt": 2},
       "parts": [{"key": "prompts", "kind": "written", "items": [{"key": "w1", "text": "Synthetic prompt."}]}]},
      {"key": "raters", "kind": "rater-form", "level": "advanced", "title": "Raters", "intro": "Synthetic.",
       "raters": {"min": 3, "max": 10, "showAfter": 3},
       "parts": [{"key": "words", "kind": "written", "items": [{"key": "story", "text": "Synthetic prompt."}]}]}
    ]'::jsonb)
$$;

-- Inserts a definition as a row of its own key and version, inactive, as contract `schema_version` with `kind`.
create function pg_temp.insert_v2(definition jsonb, schema_version smallint default 2, kind text default 'parts')
returns void language sql as $$
  insert into public.brand_instruments (key, version, schema_version, kind, definition, active)
  values (definition ->> 'key', (definition ->> 'version')::integer, schema_version, kind, definition, false)
$$;

update public.brand_instruments set active = false where active;

-- ── The column and the rows already there ───────────────────────────────────────────────────────
select col_type_is('public', 'brand_instruments', 'schema_version', 'smallint', 'schema_version is a smallint');
select col_default_is('public', 'brand_instruments', 'schema_version', '1', 'that says 1 unless told otherwise');
select col_not_null('public', 'brand_instruments', 'schema_version', 'and is never null');
select lives_ok($$
  insert into public.brand_instruments (key, version, kind, definition) values ('values', 9301, 'likert', '{
    "key": "values", "version": 9301, "kind": "likert", "title": "Values", "intro": "Rate each.",
    "scale": {"min": 1, "max": 2, "labels": ["No", "Yes"]},
    "dimensions": [{"key": "calm", "name": "Calm", "description": "C."}],
    "items": [{"key": "v1", "text": "v1", "dimension": "calm", "reverse": false}]}') $$,
  'a first-contract row is written as before, with no schema_version');
select is((select schema_version from public.brand_instruments where key = 'values' and version = 9301), 1::smallint,
  'and holds schema_version 1');
select ok(not exists (select 1 from public.brand_instruments where schema_version = 1 and kind = 'parts'),
  'no row of the first contract has the kind parts');

-- ── A v2 row ────────────────────────────────────────────────────────────────────────────────────
select lives_ok($$ select pg_temp.insert_v2(pg_temp.v2('personality', 9301)) $$, 'a v2 test in its frame is stored');
select lives_ok($$ select pg_temp.insert_v2(pg_temp.v2('values-why', 9301) - 'dimensions') $$,
  'with or without its dimensions');
select lives_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('archetype-shadow', 9301), '{parts,0,items,0,level}',
  '"advanced"')) $$, 'the frame leaves the questions'' levels to the seed''s checker');

select throws_ok($$ select pg_temp.insert_v2(pg_temp.v2('personality', 9302), 2::smallint, 'likert') $$, '23514', null,
  'a v2 row''s kind is parts');
select throws_ok($$ select pg_temp.insert_v2(pg_temp.v2('personality', 9303), 1::smallint, 'parts') $$, '23514', null,
  'a v2 definition can''t pass as the first contract');
select throws_ok($$ select pg_temp.insert_v2(pg_temp.v2('personality', 9304), 3::smallint) $$, '23514', null,
  'there is no contract 3');
select throws_ok($$
  insert into public.brand_instruments (key, version, schema_version, kind, definition) values ('values', 9302, 1,
    'likert', '{"key": "values", "version": 9302, "kind": "likert", "schema": 1, "title": "V", "intro": "I.",
    "scale": {"min": 1, "max": 2}, "dimensions": [], "items": []}') $$, '23514', null,
  'a first-contract definition says no schema');
select throws_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9305), '{schema}', '1')) $$,
  '23514', null, 'a v2 definition says "schema": 2');
select throws_ok($$
  insert into public.brand_instruments (key, version, schema_version, kind, definition)
  values ('personality', 9306, 2, 'parts', pg_temp.v2('values-why', 9306)) $$, '23514', null,
  'its key is the row''s');
select throws_ok($$
  insert into public.brand_instruments (key, version, schema_version, kind, definition)
  values ('personality', 9307, 2, 'parts', pg_temp.v2('personality', 9399)) $$, '23514', null,
  'and so is its version');
select throws_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9308), '{title}', '""')) $$,
  '23514', null, 'it has a title');
select throws_ok($$ select pg_temp.insert_v2(pg_temp.v2('personality', 9309) - 'intro') $$, '23514', null,
  'and an intro');
select throws_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9310), '{parts}', '[]')) $$,
  '23514', null, 'and at least one part');
select throws_ok($$
  select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9311), '{parts}',
    (select jsonb_agg(p) from generate_series(1, 21) n, jsonb_array_elements(pg_temp.v2('x', 1) -> 'parts') p
     where p ->> 'kind' = 'likert'))) $$, '23514', null, 'and at most twenty');
select throws_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9312), '{parts,0,kind}', '"quiz"')) $$,
  '23514', null, 'each of a known kind');
select throws_ok($$ select pg_temp.insert_v2(pg_temp.v2('personality', 9313) #- '{parts,0,level}') $$, '23514', null,
  'each with a level');
select throws_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9314), '{parts,0,level}', '"pro"')) $$,
  '23514', null, 'basic or advanced');
select throws_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9315), '{parts,1,key}', '"traits"')) $$,
  '23514', null, 'each part''s key once');
select throws_ok($$
  select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9316), '{parts,0,level}', '"advanced"')) $$,
  '23514', null, 'and at least one part basic');
select throws_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9317), '{parts,0,items}', '[]')) $$,
  '23514', null, 'a Likert part has its items');

-- ── Gated sections and rater forms ──────────────────────────────────────────────────────────────
select throws_ok($$ select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9320), '{parts,1,minAge}', '16')) $$,
  '23514', null, 'a gated section is for people 18 or over');
select throws_ok($$ select pg_temp.insert_v2(pg_temp.v2('personality', 9321) #- '{parts,1,mood,after}') $$, '23514',
  null, 'it checks the mood after as well as before');
select throws_ok($$
  select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9322), '{parts,1,gate,confirm}', '[]')) $$, '23514',
  null, 'it asks for a confirmation');
select throws_ok($$
  select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9323), '{parts,1,parts,0}',
    pg_temp.v2('x', 1) #> '{parts,1}')) $$, '23514', null, 'it holds no gated section');
select throws_ok($$
  select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9324), '{parts,2,raters,showAfter}', '2')) $$,
  '23514', null, 'a rater form shows nothing until at least 3 raters answered');
select throws_ok($$
  select pg_temp.insert_v2(jsonb_set(pg_temp.v2('personality', 9325), '{parts,2,parts,0}',
    '{"key": "deck", "kind": "cards", "piles": [{}, {}], "cards": [{}, {}]}')) $$, '23514', null,
  'and holds only likert, choice and written parts');

-- ── The five aren't switched on yet ─────────────────────────────────────────────────────────────
update public.brand_instruments set active = true where key = 'personality' and version = 9301;
update public.brand_instruments set active = true where key = 'values' and version = 9301;
insert into public.brand_profiles (user_id, consent_at, consent_version)
values ('00000000-0000-4000-b000-0000000006a1', now(), 'v1');

set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006a1', 'aal1');
select is((select jsonb_agg(x ->> 'key') from jsonb_array_elements(public.brand_active_instruments()) x),
  '["values"]'::jsonb, 'an active v2 test isn''t among the active tests');
select is(public.brand_instrument('personality'), null, 'nor shown as one');
select throws_ok($$ select public.brand_start_test('personality') $$, 'P0002', 'No such test.', 'nor started');
select isnt(public.brand_instrument('values'), null, 'while the first tests are, as before');
reset role;

-- ── Frozen once taken ───────────────────────────────────────────────────────────────────────────
insert into public.brand_test_sessions (user_id, instrument_id)
values ('00000000-0000-4000-b000-0000000006a1',
  (select id from public.brand_instruments where key = 'values' and version = 9301));
select throws_ok($$ update public.brand_instruments set schema_version = 2 where key = 'values' and version = 9301 $$,
  '55000', null, 'a version someone has taken can''t change its contract');

select ok(has_function_privilege('service_role', 'public.brand_valid_instrument_v2(jsonb, text, integer)', 'execute'),
  'service_role, which seeds instruments, can run the v2 check');
select ok(not has_function_privilege('authenticated', 'public.brand_valid_instrument_v2(jsonb, text, integer)', 'execute'),
  'a signed-in person cannot call the v2 check directly');
select * from finish();
rollback;
