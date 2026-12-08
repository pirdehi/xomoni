-- Tests v2's consent and safety (#622, ADR-0061): the five tests' consent, the mood checks' and each opt-in section's,
-- each versioned, stored with the age confirmed and withdrawable; each needing the one before it; the database
-- refusing a take, an answer, a section's opt-in, its moods and its answers without them; a withdrawal deleting what
-- it covered and nothing else; the person's export and delete covering the consents and the five tests; and the
-- super-admin's audited view, which withholds every mood, private answer and answer inside an opt-in section. Another
-- account is refused everywhere. Run with `supabase test db`.
begin;
select plan(89);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-b000-0000000006c1', 'ada@brand-v2-consent.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000006c2', 'bo@brand-v2-consent.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000006c3', 'cy@brand-v2-consent.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000006c4', 'root@brand-v2-consent.test.xomoni.com', 'authenticated', 'authenticated');
insert into public.app_admins (user_id, role) values ('00000000-0000-4000-b000-0000000006c4', 'superadmin');
-- Cy has an authenticator app, so her session needs aal2.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000006c3', '00000000-0000-4000-b000-0000000006c3', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table views (name text primary key, body jsonb) on commit drop;
grant all on views to authenticated;

create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', aal,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
-- The hint a statement fails with, or null when it succeeds.
create function pg_temp.hint_of(statement text) returns text language plpgsql as $$
declare
  found text;
begin
  execute statement;
  return null;
exception when others then
  get stacked diagnostics found = pg_exception_hint;
  return coalesce(nullif(found, ''), '(no hint)');
end $$;
create function pg_temp.answer(name text, answer_key text, value jsonb) returns void language sql as $$
  insert into public.brand_test_answers (session_id, item_key, value)
  values ((select id from ids where ids.name = answer.name), answer_key, value)
  on conflict (session_id, item_key) do update set value = excluded.value
$$;
create function pg_temp.hint_of_answer(name text, answer_key text, value jsonb) returns text language sql as $$
  select pg_temp.hint_of(format('select pg_temp.answer(%L, %L, %L::jsonb)', name, answer_key, value))
$$;
-- The keys stored in the take named `name`, in order.
create function pg_temp.keys_of(name text) returns text[] language sql as $$
  select coalesce(array_agg(a.item_key order by a.item_key), '{}') from public.brand_test_answers a
  where a.session_id = (select id from ids where ids.name = keys_of.name)
$$;
-- `who`'s consents as `scope:end_reason` (or `scope:active`), oldest first.
create function pg_temp.consents_of(who uuid) returns text[] language sql as $$
  select coalesce(array_agg(c.scope || ':' || coalesce(c.end_reason, 'active') order by c.given_at, c.id), '{}')
  from public.brand_consents c where c.user_id = who
$$;
grant execute on function pg_temp.session(text, text), pg_temp.hint_of(text), pg_temp.answer(text, text, jsonb),
  pg_temp.hint_of_answer(text, text, jsonb), pg_temp.keys_of(text), pg_temp.consents_of(uuid) to authenticated;

update public.brand_instruments set active = false where active;

-- A synthetic v2 test: a statement, a private and a shared written prompt, and two opt-in sections at basic, each with
-- its mood checks and a private prompt inside.
insert into public.brand_instruments (key, version, schema_version, kind, active, definition) values
('archetype-shadow', 9622, 2, 'parts', true, $${
  "schema": 2, "key": "archetype-shadow", "version": 9622, "title": "Fixture shadow", "intro": "Synthetic.",
  "references": [],
  "dimensions": [{"key": "d-a", "name": "A", "description": "Made up."}],
  "parts": [
    {"key": "traits", "kind": "likert", "level": "basic", "score": "dimension",
     "scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
     "items": [{"key": "p1", "level": "basic", "text": "I plan ahead.", "dimension": "d-a", "reverse": false}]},
    {"key": "w", "kind": "written", "level": "basic",
     "items": [{"key": "w1", "level": "basic", "text": "Private prompt.", "lines": "many", "maxLength": 2000, "skippable": true, "private": true},
               {"key": "w2", "level": "basic", "text": "Shared prompt.", "lines": "one", "maxLength": 40, "skippable": true, "private": false}]},
    {"key": "g", "kind": "gated", "level": "basic", "title": "The shadow", "minAge": 18,
     "gate": {"text": "Optional.", "confirm": [{"key": "ok1", "text": "I want to."}]},
     "mood": {"scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
       "before": {"key": "mb", "text": "Now?"}, "after": {"key": "ma", "text": "And now?"}, "lowAt": 2},
     "parts": [{"key": "gw", "kind": "written", "level": "basic",
       "items": [{"key": "gw1", "level": "basic", "text": "Shadow prompt.", "lines": "many", "maxLength": 2000, "skippable": true, "private": true}]}]},
    {"key": "h", "kind": "gated", "level": "basic", "title": "The unlived life", "minAge": 18,
     "gate": {"text": "Optional.", "confirm": [{"key": "ok1", "text": "I want to."}]},
     "mood": {"scale": {"min": 1, "max": 5, "labels": ["1", "2", "3", "4", "5"]},
       "before": {"key": "hb", "text": "Now?"}, "after": {"key": "ha", "text": "And now?"}, "lowAt": 2},
     "parts": [{"key": "hw", "kind": "written", "level": "basic",
       "items": [{"key": "hw1", "level": "basic", "text": "Unlived prompt.", "lines": "many", "maxLength": 2000, "skippable": true, "private": false}]}]}
  ]}$$::jsonb),
('values', 9622, 1, 'likert', true, '{
  "key": "values", "version": 9622, "kind": "likert", "title": "First values", "intro": "Rate each.",
  "scale": {"min": 1, "max": 2, "labels": ["No", "Yes"]},
  "dimensions": [{"key": "calm", "name": "Calm", "description": "C."}],
  "items": [{"key": "v1", "text": "v1", "dimension": "calm", "reverse": false}]}');

-- Ada and Bo agreed to the brand book; Cy too, with her authenticator app. Ada has a first-contract test as well.
insert into public.brand_profiles (user_id, consent_at, consent_version) values
  ('00000000-0000-4000-b000-0000000006c1', now(), 'v1'),
  ('00000000-0000-4000-b000-0000000006c2', now(), 'v1'),
  ('00000000-0000-4000-b000-0000000006c3', now(), 'v1');
insert into public.brand_test_sessions (id, user_id, instrument_id)
select '00000000-0000-4000-c000-0000000006c1', '00000000-0000-4000-b000-0000000006c1', i.id
from public.brand_instruments i where i.key = 'values' and i.version = 9622;

-- ── The table ───────────────────────────────────────────────────────────────────────────────────
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.brand_consents'::regclass),
  'consents have Row Level Security on');
select ok(has_table_privilege('authenticated', 'public.brand_consents', 'select')
  and not has_table_privilege('authenticated', 'public.brand_consents', 'insert')
  and not has_table_privilege('authenticated', 'public.brand_consents', 'update')
  and not has_table_privilege('authenticated', 'public.brand_consents', 'delete'),
  'a person reads consents and writes none directly');
select ok(not has_table_privilege('anon', 'public.brand_consents', 'select'), 'a visitor reads none');
select ok(not has_function_privilege('anon', 'public.brand_give_consent(text, text, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.brand_withdraw_consent(text)', 'execute')
  and not has_function_privilege('anon', 'public.brand_my_consents()', 'execute'), 'nor calls the functions');
select ok(not has_function_privilege('authenticated', 'public.brand_consent_active(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.brand_v2_withheld(jsonb, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.brand_end_consents(uuid, text, text, text)', 'execute'),
  'the helpers are the functions'' own');
select throws_ok($$ insert into public.brand_consents (user_id, scope, version, adult)
  values ('00000000-0000-4000-b000-0000000006c2', 'tests', 'v1', false) $$, '23514', null,
  'a consent is never stored without the age confirmed');
select throws_ok($$ insert into public.brand_consents (user_id, scope, version, adult)
  values ('00000000-0000-4000-b000-0000000006c2', 'section:x', 'v1', true) $$, '23514', null,
  'nor with a scope that isn''t one');

-- ── Giving ──────────────────────────────────────────────────────────────────────────────────────
set local role anon;
select throws_ok($$ select public.brand_give_consent('tests', 'v1', true) $$, '42501', null,
  'a visitor gives nothing');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c4', 'aal1');
select is(pg_temp.hint_of($$ select public.brand_give_consent('tests', 'v1', true) $$), 'consent_required',
  'the brand book''s consent comes first');
select pg_temp.session('00000000-0000-4000-b000-0000000006c3', 'aal1');
select throws_ok($$ select public.brand_give_consent('tests', 'v1', true) $$, 'P0001',
  'Enter a code from your authenticator app first.', 'an account with an authenticator app gives nothing at aal1');
select pg_temp.session('00000000-0000-4000-b000-0000000006c1', 'aal1');
select is(pg_temp.hint_of($$ select public.brand_give_consent('tests', 'v1', false) $$), 'adult_required',
  'the age must be confirmed');
select is(pg_temp.hint_of($$ select public.brand_give_consent('tests', 'v1', null) $$), 'adult_required',
  'and not left out');
select is(pg_temp.hint_of($$ select public.brand_give_consent('everything', 'v1', true) $$), 'bad_scope',
  'a scope that isn''t one is refused');
select is(pg_temp.hint_of($$ select public.brand_give_consent('tests', 'a b', true) $$), 'bad_version',
  'so is a version that isn''t one');
select is(pg_temp.hint_of($$ select public.brand_give_consent('mood', 'v1', true) $$), 'tests_consent_required',
  'the mood checks need the five tests'' consent first');
select is(pg_temp.hint_of($$ select public.brand_start_test_v2('archetype-shadow') $$), 'tests_consent_required',
  'and so does a take');
select is((select count(*)::integer from public.brand_consents), 0, 'nothing refused was stored');

insert into ids values ('tests_v1', public.brand_give_consent('tests', 'v1', true));
select is(public.brand_give_consent('tests', 'v1', true), (select id from ids where name = 'tests_v1'),
  'agreeing again to the same words keeps the consent');
select is(pg_temp.hint_of($$ select public.brand_give_consent('section:archetype-shadow:g', 'v1', true) $$),
  'mood_consent_required', 'a section needs the mood checks'' consent first');
insert into ids values ('mood', public.brand_give_consent('mood', 'v1', true));
select throws_ok($$ select public.brand_give_consent('section:archetype-shadow:nope', 'v1', true) $$, 'P0002',
  'No such section.', 'a section the test doesn''t have is refused');
select throws_ok($$ select public.brand_give_consent('section:personality:g', 'v1', true) $$, 'P0002',
  'No such section.', 'so is a test that isn''t there');
select throws_ok($$ select public.brand_give_consent('section:archetype-shadow:traits', 'v1', true) $$, 'P0002',
  'No such section.', 'and a part that isn''t an opt-in section');
insert into ids values ('tests_v2', public.brand_give_consent('tests', 'v2', true));
select isnt((select id from ids where name = 'tests_v2'), (select id from ids where name = 'tests_v1'),
  'agreeing to newer words renews the consent');
select is(pg_temp.consents_of('00000000-0000-4000-b000-0000000006c1'), array['tests:renewed', 'mood:active',
  'tests:active'], 'the old one ended as renewed, one active per scope');
select is((select version || ' ' || adult::text from public.brand_consents where id = (select id from ids where name = 'tests_v2')),
  'v2 true', 'with its version and the age confirmed');

-- ── Reading ─────────────────────────────────────────────────────────────────────────────────────
select is((select count(*)::integer from public.brand_consents), 3, 'Ada reads her own consents');
select is(jsonb_array_length(public.brand_my_consents()), 3, 'and lists them');
select is(public.brand_my_consents() -> 0 ->> 'scope', 'tests', 'newest first');
select throws_ok($$ insert into public.brand_consents (user_id, scope, version, adult)
  values ('00000000-0000-4000-b000-0000000006c1', 'section:archetype-shadow:g', 'v1', true) $$, '42501', null,
  'she can''t write a consent directly');
select throws_ok($$ update public.brand_consents set version = 'forged' $$, '42501', null, 'nor change one');
select throws_ok($$ delete from public.brand_consents $$, '42501', null, 'nor delete one');
select pg_temp.session('00000000-0000-4000-b000-0000000006c2', 'aal1');
select is((select count(*)::integer from public.brand_consents), 0, 'Bo reads none of Ada''s consents');
select is(public.brand_my_consents(), '[]'::jsonb, 'nor lists them');
select is(public.brand_withdraw_consent('tests'), false, 'and withdrawing has nothing of his to end');
reset role;
select is(pg_temp.consents_of('00000000-0000-4000-b000-0000000006c1'), array['tests:renewed', 'mood:active',
  'tests:active'], 'Ada''s stay as they were');

-- ── The answers they allow ──────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c1', 'aal1');
insert into ids values ('ada', public.brand_start_test_v2('archetype-shadow'));
select is(pg_temp.hint_of_answer('ada', 'p1', '4'), null, 'with the five tests'' consent, a statement is answered');
select is(pg_temp.hint_of_answer('ada', 'w1', '{"text": "Mine alone."}'), null, 'and a private prompt');
select is(pg_temp.hint_of_answer('ada', 'w2', '{"text": "Shared."}'), null, 'and a shared one');
select is(pg_temp.hint_of_answer('ada', 'g', '{"optIn": false}'), null, 'a section is declined with no consent');
select is(pg_temp.hint_of_answer('ada', 'g', '{"optIn": true, "adult": true, "confirmed": ["ok1"]}'),
  'section_consent_required', 'but opening it needs its own');
insert into ids values ('g', public.brand_give_consent('section:archetype-shadow:g', 'v1', true));
select is(pg_temp.hint_of_answer('ada', 'g', '{"optIn": true, "adult": true, "confirmed": ["ok1"]}'), null,
  'with it, the section opens');
select is(pg_temp.hint_of_answer('ada', 'mb', '4'), null, 'the mood before is kept');
select is(pg_temp.hint_of_answer('ada', 'gw1', '{"text": "A reflection."}'), null, 'and the reflection');
select is(pg_temp.hint_of_answer('ada', 'ma', '2'), null, 'and the mood after');
insert into ids values ('h', public.brand_give_consent('section:archetype-shadow:h', 'v1', true));
select is(pg_temp.hint_of_answer('ada', 'h', '{"optIn": true, "adult": true, "confirmed": ["ok1"]}'), null,
  'the other section opens with its consent');
select is(pg_temp.hint_of_answer('ada', 'hb', '3'), null, 'its mood before is kept');
select is(pg_temp.hint_of_answer('ada', 'hw1', '{"text": "A door."}'), null, 'and its writing');

-- Bo agreed to the five tests and the mood checks, but not to the section.
select pg_temp.session('00000000-0000-4000-b000-0000000006c2', 'aal1');
select lives_ok($$ select public.brand_give_consent('tests', 'v1', true), public.brand_give_consent('mood', 'v1', true) $$,
  'Bo agrees to the five tests and the mood checks');
insert into ids values ('bo', public.brand_start_test_v2('archetype-shadow'));
select is(pg_temp.hint_of_answer('bo', 'g', '{"optIn": true, "adult": true, "confirmed": ["ok1"]}'),
  'section_consent_required', 'Bo''s section stays shut without its consent, though Ada gave hers');
select is(pg_temp.hint_of_answer('bo', 'p1', '2'), null, 'his statement is answered');
select is(pg_temp.hint_of_answer('ada', 'p1', '1'), '(no hint)', 'and he can''t answer in Ada''s take');
reset role;

-- ── Withdrawing ─────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c1', 'aal1');
select is(pg_temp.hint_of($$ select public.brand_withdraw_consent('section:x') $$), 'bad_scope',
  'a scope that isn''t one can''t be withdrawn');
select is(public.brand_withdraw_consent('section:archetype-shadow:h'), true, 'Ada withdraws one section''s consent');
select is(pg_temp.keys_of('ada'), array['g', 'gw1', 'ma', 'mb', 'p1', 'w1', 'w2'],
  'which deletes that section''s opt-in, mood and writing, and nothing else');
select is(public.brand_withdraw_consent('section:archetype-shadow:h'), false, 'withdrawing again changes nothing');
select is(pg_temp.hint_of_answer('ada', 'h', '{"optIn": true, "adult": true, "confirmed": ["ok1"]}'),
  'section_consent_required', 'and the section is shut again');
select is(public.brand_withdraw_consent('mood'), true, 'she withdraws the mood checks'' consent');
select is(pg_temp.keys_of('ada'), array['p1', 'w1', 'w2'],
  'which deletes every answer in every opt-in section');
reset role;
select is(pg_temp.consents_of('00000000-0000-4000-b000-0000000006c1'), array['tests:renewed', 'mood:withdrawn',
  'tests:active', 'section:archetype-shadow:g:withdrawn', 'section:archetype-shadow:h:withdrawn'],
  'and ends every section''s consent with it');
select is(pg_temp.keys_of('bo'), array['p1'], 'Bo''s answers are untouched');
select is(pg_temp.consents_of('00000000-0000-4000-b000-0000000006c2'), array['tests:active', 'mood:active'],
  'and so are his consents');

-- ── Downloading ─────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c1', 'aal1');
select public.brand_give_consent('mood', 'v1', true);
select public.brand_give_consent('section:archetype-shadow:g', 'v1', true);
select pg_temp.answer('ada', 'g', '{"optIn": true, "adult": true, "confirmed": ["ok1"]}');
select pg_temp.answer('ada', 'mb', '1');
insert into views values ('ada', public.brand_export_my_data());
select is(jsonb_array_length((select body from views where name = 'ada') -> 'consents'), 7,
  'Ada''s export has every consent she gave, ended ones too');
select is(((select body from views where name = 'ada') #> '{consents,0}') - 'given_at'::text - 'ended_at'::text,
  '{"scope": "tests", "version": "v1", "adult": true, "end_reason": "renewed"}'::jsonb,
  'each with its version, the age confirmed and how it ended');
select is((select t ->> 'level' from views, jsonb_array_elements(body -> 'tests') t
           where name = 'ada' and t #>> '{instrument,key}' = 'archetype-shadow'), 'basic',
  'her take of the five tests with its level');
select is((select jsonb_object_agg(a ->> 'item_key', jsonb_build_array(a -> 'text', a -> 'value'))
           from views, jsonb_array_elements(body -> 'tests') t, jsonb_array_elements(t -> 'answers') a
           where name = 'ada' and t #>> '{instrument,key}' = 'archetype-shadow'),
  '{"p1": ["I plan ahead.", 4], "w1": ["Private prompt.", {"text": "Mine alone.", "private": true}],
    "w2": ["Shared prompt.", {"text": "Shared.", "private": false}],
    "g": ["Optional.", {"optIn": true, "adult": true, "confirmed": ["ok1"]}], "mb": ["Now?", 1]}'::jsonb,
  'every answer with the words she read, her mood and her private writing included');
select ok(strpos((select body::text from views where name = 'ada'), 'd-a') = 0,
  'and never what an answer scores');
select is((select t ->> 'level' from views, jsonb_array_elements(body -> 'tests') t
           where name = 'ada' and t #>> '{instrument,key}' = 'values'), null,
  'a first-contract test has no level');
select ok(strpos((select body::text from views where name = 'ada'), '6c2') = 0, 'nothing of Bo''s');
select pg_temp.session('00000000-0000-4000-b000-0000000006c2', 'aal1');
insert into views values ('bo', public.brand_export_my_data());
select ok(strpos((select body::text from views where name = 'bo'), 'Mine alone') = 0
  and strpos((select body::text from views where name = 'bo'), '6c1') = 0, 'and Bo''s holds nothing of Ada''s');
reset role;

-- ── The super-admin's view ──────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c2', 'aal1');
select throws_ok(format('select public.admin_brand_answers(%L)', (select id from ids where name = 'ada')), '42501',
  'Not allowed.', 'someone who isn''t a super-admin reads no answers');
select throws_ok($$ select public.admin_brand_user('00000000-0000-4000-b000-0000000006c1') $$, '42501',
  'Not allowed.', 'nor anyone''s consents');
select pg_temp.session('00000000-0000-4000-b000-0000000006c4', 'aal1');
insert into views values ('root_user', public.admin_brand_user('00000000-0000-4000-b000-0000000006c1'));
insert into views values ('root_answers', public.admin_brand_answers((select id from ids where name = 'ada')));
reset role;
select is(jsonb_array_length((select body from views where name = 'root_user') -> 'consents'), 7,
  'the super-admin sees every consent Ada gave');
select is((select t ->> 'level' from views, jsonb_array_elements(body -> 'tests') t
           where name = 'root_user' and t #>> '{instrument,key}' = 'archetype-shadow'), 'basic',
  'and her take''s level');
select is((select body #>> '{session,level}' from views where name = 'root_answers'), 'basic',
  'a take''s answers come with its level');
select is((select jsonb_agg(jsonb_build_array(a ->> 'item_key', a -> 'value', a ->> 'withheld') order by i)
           from views, jsonb_array_elements(body -> 'answers') with ordinality as x (a, i)
           where name = 'root_answers'),
  '[["p1", 4, null], ["w1", null, "private"], ["w2", {"text": "Shared.", "private": false}, null],
    ["g", {"optIn": true, "adult": true, "confirmed": ["ok1"]}, null], ["mb", null, "mood"]]'::jsonb,
  'in the test''s order, every mood and private answer withheld, the opt-in shown');
select ok(strpos((select body::text from views where name = 'root_answers'), 'Mine alone') = 0,
  'so no private writing reaches the console');
select is((select array_agg(a.action order by a.created_at, a.id) from public.admin_audit a
           where a.actor = '00000000-0000-4000-b000-0000000006c4'),
  array['view_brand', 'view_brand_answers'], 'and both looks are in the audit log');
select is((select count(*)::integer from public.admin_audit a where a.actor = '00000000-0000-4000-b000-0000000006c2'),
  0, 'a refused look writes nothing');
-- Inside an opt-in section, everything is withheld, even writing that isn't private.
select is(public.brand_v2_withheld((select definition from public.brand_instruments where version = 9622 and schema_version = 2),
  'hw1', '{"text": "A door.", "private": false}'), 'section', 'writing inside a section is withheld as the section''s');
select is(public.brand_v2_key_words((select definition from public.brand_instruments where version = 9622 and schema_version = 2),
  'ma'), '"And now?"'::jsonb, 'and a mood question''s words are what the person read');

-- ── Withdrawing the five tests, then deleting ───────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c1', 'aal1');
select is(public.brand_withdraw_consent('tests'), true, 'Ada withdraws the five tests'' consent');
reset role;
select is((select count(*)::integer from public.brand_test_sessions s join public.brand_instruments i
           on i.id = s.instrument_id where s.user_id = '00000000-0000-4000-b000-0000000006c1' and i.schema_version = 2),
  0, 'which deletes every take of the five tests');
select is((select count(*)::integer from public.brand_test_sessions
           where id = '00000000-0000-4000-c000-0000000006c1'), 1, 'but not a first-contract test');
select is((select count(*)::integer from public.brand_consents
           where user_id = '00000000-0000-4000-b000-0000000006c1' and ended_at is null), 0,
  'and ends every consent of the five tests');
select is((select count(*)::integer from public.brand_test_sessions where user_id = '00000000-0000-4000-b000-0000000006c2'),
  1, 'Bo''s take stays');

set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000006c1', 'aal1');
select lives_ok($$ select public.brand_delete_my_data() $$, 'Ada deletes her brand data');
select is(public.brand_export_my_data() -> 'consents', '[]'::jsonb, 'and her export has no consent left');
reset role;
select is((select count(*)::integer from public.brand_consents where user_id = '00000000-0000-4000-b000-0000000006c1'),
  0, 'every consent of hers is gone from the database');
select is((select count(*)::integer from public.brand_consents where user_id = '00000000-0000-4000-b000-0000000006c2'),
  2, 'and Bo''s are all there');

select * from finish();
rollback;
