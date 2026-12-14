-- The five tests' reports in the brand AI's words (#636, ADR-0070): `brand_report_narratives` keeps one narrative per
-- take and level, and only `brand_save_report_narrative` writes it, as the signed-in person, for their own take of one
-- of the five tests at exactly the level `brand_result_input_v2` reports for it; writing again replaces it. The owner
-- reads their own rows, with the two-step rule; nobody writes the table directly. Withdrawing a consent drops what was
-- written from what it covered, and the person's delete and export cover the narratives. Run with `supabase test db`.
begin;
select plan(52);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-b000-0000000007c1', 'ada@brand-narratives.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000007c2', 'bo@brand-narratives.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000007c4', 'dan@brand-narratives.test.xomoni.com', 'authenticated', 'authenticated');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000007c4', '00000000-0000-4000-b000-0000000007c4', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

create function pg_temp.session(who text, aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', aal,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
-- The id of the take named `name` in ids.
create function pg_temp.take_id(name text) returns uuid language sql as $$
  select id from ids where ids.name = take_id.name
$$;
-- Saves `value` under `answer_key` in the take named `name`, as the person signed in.
create function pg_temp.answer(name text, answer_key text, value jsonb) returns void language sql as $$
  insert into public.brand_test_answers (session_id, item_key, value)
  values (pg_temp.take_id(name), answer_key, value)
  on conflict (session_id, item_key) do update set value = excluded.value
$$;
-- A digest of 64 hex digits from `seed`.
create function pg_temp.digest(seed text) returns text language sql as $$
  select encode(extensions.digest(seed, 'sha256'), 'hex')
$$;
-- Saves a narrative for the take `name` at `level`, its words `words`, as the person signed in.
create function pg_temp.save(name text, level text, words text, version integer default 1) returns void language sql as $$
  select public.brand_save_report_narrative(pg_temp.take_id(name), level, pg_temp.digest(words),
    jsonb_build_object('summary', jsonb_build_array(jsonb_build_object('text', words, 'facts', '["f1"]'::jsonb)),
      'sections', '[]'::jsonb), 'glm-4.7-flash', version)
$$;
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
-- The narratives the caller reads: each as `level:summary words`, in order.
create function pg_temp.mine() returns text[] language sql as $$
  select coalesce(array_agg(n.level || ':' || (n.content #>> '{summary,0,text}') order by n.level, n.created_at),
    array[]::text[])
  from public.brand_report_narratives n
$$;
grant execute on function pg_temp.session(text, text), pg_temp.take_id(text), pg_temp.answer(text, text, jsonb),
  pg_temp.digest(text), pg_temp.save(text, text, text, integer), pg_temp.hint_of(text), pg_temp.mine()
  to authenticated;

update public.brand_instruments set active = false where active;

-- Two synthetic v2 tests, as the seed tool writes them: one Likert part with a basic and an advanced item.
insert into public.brand_instruments (key, version, schema_version, kind, active, definition)
select k, 9801, 2, 'parts', true, jsonb_build_object(
  'schema', 2, 'key', k, 'version', 9801, 'title', 'Fixture narratives', 'intro', 'Synthetic.',
  'minutes', jsonb_build_object('basic', 2, 'advanced', 4),
  'dimensions', '[{"key": "d-a", "name": "A", "description": "Made up."}]'::jsonb,
  'parts', '[{"key": "traits", "kind": "likert", "level": "basic", "score": "dimension",
     "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
     "items": [{"key": "p1", "level": "basic", "text": "Synthetic.", "dimension": "d-a", "reverse": false},
               {"key": "p2", "level": "advanced", "text": "Synthetic.", "dimension": "d-a", "reverse": false}]}]'::jsonb)
from unnest(array['values-why', 'personality']) k;
-- One of the first contract's tests, inactive, with a finished take of Ada's.
insert into public.brand_instruments (key, version, kind, active, definition)
values ('zz-narratives-v1', 1, 'likert', false, '{
  "key": "zz-narratives-v1", "version": 1, "kind": "likert", "title": "V1", "intro": "Rate.",
  "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
  "dimensions": [{"key": "calm", "name": "Calm", "description": "C."}],
  "items": [{"key": "x1", "text": "One.", "dimension": "calm", "reverse": false}]}');
insert into public.brand_test_sessions (id, user_id, instrument_id, status, completed_at)
values ('00000000-0000-4000-b100-0000000007c1', '00000000-0000-4000-b000-0000000007c1',
  (select id from public.brand_instruments where key = 'zz-narratives-v1'), 'completed', now());
insert into ids values ('ada-v1', '00000000-0000-4000-b100-0000000007c1');

insert into public.brand_profiles (user_id, consent_at, consent_version)
select u, now(), 'v1'
from unnest(array['00000000-0000-4000-b000-0000000007c1', '00000000-0000-4000-b000-0000000007c2']::uuid[]) u;
insert into public.brand_consents (user_id, scope, version, adult)
select u, s, 'v1', true
from unnest(array['00000000-0000-4000-b000-0000000007c1', '00000000-0000-4000-b000-0000000007c2']::uuid[]) u,
  unnest(array['tests', 'mood', 'section:values-why:shadow']) s;

-- ── Who may call it, and the table ──────────────────────────────────────────────────────────────
select ok(has_function_privilege('authenticated',
    'public.brand_save_report_narrative(uuid, text, text, jsonb, text, integer)', 'execute')
  and not has_function_privilege('anon',
    'public.brand_save_report_narrative(uuid, text, text, jsonb, text, integer)', 'execute'),
  'a signed-in person calls it, a visitor doesn''t');
select ok(has_table_privilege('authenticated', 'public.brand_report_narratives', 'select')
  and not has_table_privilege('authenticated', 'public.brand_report_narratives', 'insert')
  and not has_table_privilege('authenticated', 'public.brand_report_narratives', 'update')
  and not has_table_privilege('authenticated', 'public.brand_report_narratives', 'delete')
  and not has_table_privilege('anon', 'public.brand_report_narratives', 'select'),
  'a signed-in person may only read the table; a visitor not even that');
set local role anon;
select throws_ok($$ select public.brand_save_report_narrative(gen_random_uuid(), 'basic', repeat('a', 64), '{}', 'm', 1) $$,
  '42501', null, 'and a visitor is refused');
reset role;

-- ── Before and after the basic level is finished ────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000007c1');
insert into ids values ('ada', public.brand_start_test_v2('values-why'));
select pg_temp.answer('ada', 'p1', '4');
select throws_ok($$ select pg_temp.save('ada', 'basic', 'Too soon.') $$, 'P0002', null,
  'nothing is saved while basic is in progress');
select is(pg_temp.hint_of($$ select pg_temp.save('ada', 'basic', 'Too soon.') $$), 'not_found', 'with its hint');
select is(public.brand_complete_test_v2(pg_temp.take_id('ada')), 'basic', 'basic is finished');
select lives_ok($$ select pg_temp.save('ada', 'basic', 'Your A stands out.') $$, 'then the basic narrative is saved');
select is(pg_temp.mine(), array['basic:Your A stands out.'], 'and she reads it back');
select is((select facts_digest from public.brand_report_narratives), pg_temp.digest('Your A stands out.'),
  'with the digest of its facts');
select is((select jsonb_build_array(model, prompt_version) from public.brand_report_narratives),
  '["glm-4.7-flash", 1]'::jsonb, 'and what wrote it');
select throws_ok($$ select pg_temp.save('ada', 'advanced', 'Not yet.') $$, 'P0002', null,
  'advanced isn''t finished, so nothing is saved for it');

-- ── Writing again replaces it ───────────────────────────────────────────────────────────────────
select lives_ok($$ select pg_temp.save('ada', 'basic', 'Your A leads now.', 2) $$, 'writing again for basic works');
select is(pg_temp.mine(), array['basic:Your A leads now.'], 'and replaces the words, one row still');
select is((select jsonb_build_array(facts_digest = pg_temp.digest('Your A leads now.'), prompt_version)
           from public.brand_report_narratives), '[true, 2]'::jsonb, 'its digest and prompt version too');

-- ── What isn't a narrative ──────────────────────────────────────────────────────────────────────
select is(pg_temp.hint_of($$ select public.brand_save_report_narrative(pg_temp.take_id('ada'), 'expert',
    repeat('a', 64), '{}', 'm', 1) $$), 'bad_input', 'a level that isn''t one is refused');
select throws_ok($$ select public.brand_save_report_narrative(pg_temp.take_id('ada'), 'basic', 'abc', '{}', 'm', 1) $$,
  '22023', null, 'so is a digest that isn''t SHA-256 in hex');
select is(pg_temp.hint_of($$ select public.brand_save_report_narrative(pg_temp.take_id('ada'), 'basic',
    repeat('A', 64), '{}', 'm', 1) $$), 'bad_input', 'or in capitals');
select is(pg_temp.hint_of($$ select public.brand_save_report_narrative(pg_temp.take_id('ada'), 'basic',
    repeat('a', 64), '[]', 'm', 1) $$), 'bad_input', 'content that isn''t an object');
select is(pg_temp.hint_of($$ select public.brand_save_report_narrative(pg_temp.take_id('ada'), 'basic',
    repeat('a', 64), jsonb_build_object('summary', repeat('x', 64001)), 'm', 1) $$), 'bad_input',
  'content over 64,000 bytes');
select is(pg_temp.hint_of($$ select public.brand_save_report_narrative(pg_temp.take_id('ada'), 'basic',
    repeat('a', 64), '{}', '', 1) $$), 'bad_input', 'no model');
select is(pg_temp.hint_of($$ select public.brand_save_report_narrative(pg_temp.take_id('ada'), 'basic',
    repeat('a', 64), '{}', 'm', 0) $$), 'bad_input', 'a prompt version out of range');
select is(pg_temp.mine(), array['basic:Your A leads now.'], 'and none of them changed what she had');
select is(pg_temp.hint_of($$ select pg_temp.save('ada-v1', 'basic', 'Old test.') $$), 'not_found',
  'a take of one of the first four tests has no narrative');
select is(pg_temp.hint_of($$ select public.brand_save_report_narrative(gen_random_uuid(), 'basic',
    repeat('a', 64), '{}', 'm', 1) $$), 'not_found', 'nor a take that doesn''t exist');

-- ── Advanced in progress, then finished ─────────────────────────────────────────────────────────
select lives_ok($$ select public.brand_continue_advanced(pg_temp.take_id('ada')) $$, 'she goes on to advanced');
select lives_ok($$ select pg_temp.save('ada', 'basic', 'Your A, while going on.') $$,
  'while advanced is in progress, the report is basic''s, and so is the narrative');
select throws_ok($$ select pg_temp.save('ada', 'advanced', 'Not yet.') $$, 'P0002', null, 'never advanced''s yet');
select pg_temp.answer('ada', 'p2', '2');
select is(public.brand_complete_test_v2(pg_temp.take_id('ada')), 'advanced', 'advanced is finished');
select lives_ok($$ select pg_temp.save('ada', 'advanced', 'Your A, in depth.') $$, 'then advanced''s is saved');
select throws_ok($$ select pg_temp.save('ada', 'basic', 'Back to basic.') $$, 'P0002', null,
  'and basic''s no more: the report is advanced now');
select is(pg_temp.mine(), array['advanced:Your A, in depth.', 'basic:Your A, while going on.'],
  'she has one narrative per level of the take');

-- ── Nobody writes the table directly ────────────────────────────────────────────────────────────
select throws_ok($$ insert into public.brand_report_narratives (session_id, user_id, level, facts_digest, content,
    model, prompt_version) values (pg_temp.take_id('ada'), '00000000-0000-4000-b000-0000000007c1', 'basic',
    repeat('a', 64), '{}', 'm', 1) $$, '42501', null, 'she can''t insert a narrative directly');
select throws_ok($$ update public.brand_report_narratives set content = '{}' $$, '42501', null, 'nor change one');
select throws_ok($$ delete from public.brand_report_narratives $$, '42501', null, 'nor delete one');

-- ── Another account ─────────────────────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000007c2');
select is(pg_temp.mine(), array[]::text[], 'another person reads none of hers');
select is(pg_temp.hint_of($$ select pg_temp.save('ada', 'advanced', 'Bo writes on Ada''s.') $$), 'not_found',
  'and can''t write on her take');
insert into ids values ('bo', public.brand_start_test_v2('personality'));
select pg_temp.answer('bo', 'p1', '3');
select is(public.brand_complete_test_v2(pg_temp.take_id('bo')), 'basic', 'his own basic is finished');
select lives_ok($$ select pg_temp.save('bo', 'basic', 'Bo''s words.') $$, 'and he saves his own narrative');

-- ── An account with an authenticator app, at aal1 ───────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000007c4', 'aal1');
select is(pg_temp.hint_of($$ select public.brand_save_report_narrative(gen_random_uuid(), 'basic',
    repeat('a', 64), '{}', 'm', 1) $$), 'second_factor_required',
  'with an authenticator app, nothing is saved before a code is given');

-- ── The export ──────────────────────────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000007c1');
select is(
  (select jsonb_agg(jsonb_build_array(n ->> 'test', n ->> 'level', n #>> '{content,summary,0,text}', n ->> 'model',
     (n ->> 'session_id')::uuid = pg_temp.take_id('ada')) order by n ->> 'level')
   from jsonb_array_elements(public.brand_export_my_data() -> 'report_narratives') n),
  '[["values-why", "advanced", "Your A, in depth.", "glm-4.7-flash", true],
    ["values-why", "basic", "Your A, while going on.", "glm-4.7-flash", true]]'::jsonb,
  'her export holds her narratives, each with its test, take and level');
select ok(strpos((public.brand_export_my_data() -> 'report_narratives')::text, 'Bo''s') = 0,
  'and nothing of Bo''s');

-- ── Withdrawing a consent drops what it covered ─────────────────────────────────────────────────
insert into ids values ('ada-p', public.brand_start_test_v2('personality'));
select pg_temp.answer('ada-p', 'p1', '5');
select is(public.brand_complete_test_v2(pg_temp.take_id('ada-p')), 'basic', 'she finishes a second test');
select pg_temp.save('ada-p', 'basic', 'Your personality A.');
select ok(public.brand_withdraw_consent('section:values-why:shadow'), 'she withdraws a section''s consent');
select is(pg_temp.mine(), array['basic:Your personality A.'],
  'and the narratives of that test go; the other test''s stays');
select pg_temp.save('ada', 'advanced', 'Your A, written again.');
select ok(public.brand_withdraw_consent('mood'), 'she withdraws the mood checks'' consent');
select is(pg_temp.mine(), array[]::text[], 'and every narrative of the five tests goes');
select pg_temp.session('00000000-0000-4000-b000-0000000007c2');
select is(pg_temp.mine(), array['basic:Bo''s words.'], 'Bo''s stays');
select ok(public.brand_withdraw_consent('tests'), 'he withdraws the five tests'' consent');
select is(pg_temp.mine(), array[]::text[], 'and his takes go, their narratives with them');
reset role;

-- ── A take deleted, and the person's brand data deleted ─────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000007c1');
select pg_temp.save('ada', 'advanced', 'Your A, once more.');
select pg_temp.save('ada-p', 'basic', 'Your personality A, once more.');
reset role;
delete from public.brand_test_sessions where id = pg_temp.take_id('ada-p');
select is((select array_agg(level || ':' || (session_id = pg_temp.take_id('ada'))::text)
           from public.brand_report_narratives where user_id = '00000000-0000-4000-b000-0000000007c1'),
  array['advanced:true'], 'a take deleted takes its narrative with it');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000007c1');
select lives_ok($$ select public.brand_delete_my_data() $$, 'she deletes her brand data');
reset role;
select is((select count(*)::integer from public.brand_report_narratives
           where user_id = '00000000-0000-4000-b000-0000000007c1'), 0, 'and none of her narratives is left');

select * from finish();
rollback;
