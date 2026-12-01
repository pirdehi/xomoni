-- The brand AI's private content (#539, ADR-0051): nobody reads instruments, knowledge-base notes or prompts through
-- the Data API; signed-in people get only what a task needs from the readers: the active tests without their scoring
-- key, the newest version of the notes a task asks for, the active version of one prompt. A version people have
-- taken never changes. Run with `supabase test db`.
begin;
select plan(43);

insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-0000000002a1', 'kim@brand-content.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000002a2', 'lou@brand-content.test.xomoni.com', 'authenticated', 'authenticated');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-4000-f000-0000000002a2', '00000000-0000-4000-b000-0000000002a2', 'Phone', 'totp', 'verified',
  now(), now(), 'JBSWY3DPEHPK3PXP');

create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text,
    true);
end $$;
grant execute on function pg_temp.session(text, text) to authenticated;

-- Whatever is seeded steps aside; the test's own content takes its place.
update public.brand_instruments set active = false where active;
update public.brand_prompts set active = false where active;
insert into public.brand_instruments (key, version, kind, definition, active) values
  ('archetypes', 9101, 'likert', '{
    "key": "archetypes", "version": 9101, "kind": "likert", "title": "Archetypes", "intro": "Answer as you are.",
    "scale": {"min": 1, "max": 5, "labels": ["No", "-", "Maybe", "+", "Yes"]},
    "dimensions": [{"key": "sage", "name": "Sage", "description": "Seeks the truth."}],
    "items": [{"key": "a01", "text": "I look things up.", "dimension": "sage", "reverse": false},
      {"key": "a02", "text": "I avoid reading.", "dimension": "sage", "reverse": true}]}', true),
  ('archetypes', 9100, 'likert', '{
    "key": "archetypes", "version": 9100, "kind": "likert", "title": "Old archetypes", "intro": "Old.",
    "scale": {"min": 1, "max": 2, "labels": ["No", "Yes"]},
    "dimensions": [{"key": "sage", "name": "Sage", "description": "S."}],
    "items": [{"key": "a01", "text": "Old.", "dimension": "sage", "reverse": false}]}', false),
  ('professional', 9101, 'questionnaire', '{
    "key": "professional", "version": 9101, "kind": "questionnaire", "title": "Work", "intro": "About your work.",
    "notes": "A private note that is never shown.",
    "items": [{"key": "role", "text": "Role?", "type": "text", "required": true, "maxLength": 120},
      {"key": "stage", "text": "Stage?", "type": "choice", "required": false, "options": ["Early", "Late"]}]}', true),
  ('big-five', 9101, 'likert', '{
    "key": "big-five", "version": 9101, "kind": "likert", "title": "Traits", "intro": "Rate each.",
    "scale": {"min": 1, "max": 2, "labels": ["No", "Yes"]},
    "dimensions": [{"key": "open", "name": "Open", "description": "O."}],
    "items": [{"key": "b1", "text": "B1.", "dimension": "open", "reverse": true}]}', true);
insert into public.brand_kb_entries (slug, version, title, body, tags, sources) values
  ('zz-quokka', 1, 'Old quokka note', 'An older version that no reader returns.', array['topic:zz-test'], '[]'),
  ('zz-quokka', 2, 'Quokkafixture voice', 'The newest version, about tone.',
    array['topic:zz-test', 'section:voice'], '[{"cite": "Made up (2026).", "url": ""}]'),
  ('zz-lantern', 1, 'Lantern positioning', 'A note that mentions the quokkafixture once, in its body.',
    array['topic:zz-test', 'section:positioning'], '[]'),
  ('zz-other', 1, 'Unrelated', 'Nothing to find here.', array['topic:zz-elsewhere'], '[]');
insert into public.brand_prompts (key, version, body, active) values
  ('coach', 9101, 'The coach''s active prompt.', true),
  ('coach', 9100, 'An older coach prompt.', false);

-- ── The tables are closed ────────────────────────────────────────────────────────────────────────
select ok((select bool_and(relrowsecurity) from pg_class
           where oid in ('public.brand_instruments'::regclass, 'public.brand_kb_entries'::regclass,
                         'public.brand_prompts'::regclass)),
  'the three have Row Level Security on');
select is((select count(*)::integer from pg_policies where tablename in ('brand_instruments', 'brand_kb_entries',
  'brand_prompts')), 0, 'and no policy at all');
select ok(not has_table_privilege('authenticated', 'public.brand_instruments', 'select')
    and not has_table_privilege('authenticated', 'public.brand_kb_entries', 'select')
    and not has_table_privilege('authenticated', 'public.brand_prompts', 'select')
    and not has_table_privilege('anon', 'public.brand_instruments', 'select')
    and not has_table_privilege('anon', 'public.brand_kb_entries', 'select')
    and not has_table_privilege('anon', 'public.brand_prompts', 'select'),
  'neither anon nor a signed-in person may read them');

set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000002a1', 'aal1');
select throws_ok($$ select * from public.brand_instruments $$, '42501', null, 'Kim can''t read the instruments');
select throws_ok($$ select * from public.brand_kb_entries $$, '42501', null, 'nor the knowledge base');
select throws_ok($$ select * from public.brand_prompts $$, '42501', null, 'nor the prompts');
select throws_ok($$ insert into public.brand_prompts (key, version, body) values ('coach', 1, 'Mine') $$, '42501', null,
  'nor write a prompt');

-- ── The instruments, without their scoring key ───────────────────────────────────────────────────
select is(public.brand_active_instruments(),
  '[{"key": "archetypes", "version": 9101, "kind": "likert", "title": "Archetypes", "intro": "Answer as you are.",
     "items": 2},
    {"key": "big-five", "version": 9101, "kind": "likert", "title": "Traits", "intro": "Rate each.", "items": 1},
    {"key": "professional", "version": 9101, "kind": "questionnaire", "title": "Work", "intro": "About your work.",
     "items": 2}]'::jsonb,
  'she lists the active tests in the order they are taken, without their items');
select is(public.brand_instrument('archetypes'),
  '{"key": "archetypes", "version": 9101, "kind": "likert", "title": "Archetypes", "intro": "Answer as you are.",
    "scale": {"min": 1, "max": 5, "labels": ["No", "-", "Maybe", "+", "Yes"]},
    "dimensions": [{"key": "sage", "name": "Sage", "description": "Seeks the truth."}],
    "items": [{"key": "a01", "text": "I look things up."}, {"key": "a02", "text": "I avoid reading."}]}'::jsonb,
  'she reads the active version of a test, every question''s words but not which dimension or keying it has');
select is(public.brand_instrument('professional'),
  '{"key": "professional", "version": 9101, "kind": "questionnaire", "title": "Work", "intro": "About your work.",
    "items": [{"key": "role", "text": "Role?", "type": "text", "required": true, "maxLength": 120},
      {"key": "stage", "text": "Stage?", "type": "choice", "required": false, "options": ["Early", "Late"]}]}'::jsonb,
  'a questionnaire whole, but no field the contract doesn''t name');
select is(public.brand_instrument('values'), null, 'a test with no active version is null');
select is(public.brand_instrument('nope'), null, 'so is one that doesn''t exist');

-- ── The knowledge base, by tags and by question ──────────────────────────────────────────────────
select is(
  (select jsonb_agg(jsonb_build_array(n ->> 'slug', n -> 'version') order by i)
   from jsonb_array_elements(public.brand_kb_search(tags => array['topic:zz-test'])) with ordinality as x (n, i)),
  '[["zz-lantern", 1], ["zz-quokka", 2]]'::jsonb, 'by tag, the newest version of each note, by slug');
select is(
  (select n from jsonb_array_elements(public.brand_kb_search(tags => array['section:voice'], max_entries => 20)) n
   where n ->> 'slug' = 'zz-quokka'),
  '{"slug": "zz-quokka", "version": 2, "title": "Quokkafixture voice", "body": "The newest version, about tone.",
    "tags": ["topic:zz-test", "section:voice"], "sources": [{"cite": "Made up (2026).", "url": ""}]}'::jsonb,
  'with its title, body, tags and sources');
select is(
  (select jsonb_agg(n ->> 'slug' order by n ->> 'slug') from jsonb_array_elements(
     public.brand_kb_search(tags => array['section:voice', 'section:positioning'], max_entries => 20)) n
   where n ->> 'slug' like 'zz-%'),
  '["zz-lantern", "zz-quokka"]'::jsonb, 'any of the tags matches');
select is(
  (select jsonb_agg(n ->> 'slug' order by i)
   from jsonb_array_elements(public.brand_kb_search('quokkafixture')) with ordinality as x (n, i)),
  '["zz-quokka", "zz-lantern"]'::jsonb, 'by question, a match in the title before one in the body');
select is(jsonb_array_length(public.brand_kb_search('old quokka older')), 0,
  'an older version is never searched');
select is(
  (select jsonb_agg(n ->> 'slug') from jsonb_array_elements(
     public.brand_kb_search('quokkafixture', array['section:positioning'])) n),
  '["zz-lantern"]'::jsonb, 'a question and tags together');
select is(jsonb_array_length(public.brand_kb_search(tags => array['topic:zz-test'], max_entries => 1)), 1,
  'at most as many as asked');
select is(public.brand_kb_search('nothing matches this zzyzx'), '[]'::jsonb, 'nothing found is an empty list');
select throws_ok($$ select public.brand_kb_search() $$, '22023', null, 'a search needs a question or tags');
select throws_ok($$ select public.brand_kb_search('  ', array[]::text[]) $$, '22023', null,
  'a blank question and no tags aren''t one');
select throws_ok($$ select public.brand_kb_search('tone', max_entries => 0) $$, '22023', null, 'ask for at least one');
select throws_ok($$ select public.brand_kb_search('tone', max_entries => 21) $$, '22023', null, 'and at most 20');
select throws_ok($$ select public.brand_kb_search(repeat('tone ', 101)) $$, '22023', null,
  'a question over 500 characters is refused');
select throws_ok(
  $$ select public.brand_kb_search(tags => array['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k']) $$, '22023',
  null, 'so are more than 10 tags');

-- ── A prompt, its active version ─────────────────────────────────────────────────────────────────
select is(public.brand_prompt('coach'), '{"key": "coach", "version": 9101, "body": "The coach''s active prompt."}'::jsonb,
  'she reads the active version of one prompt');
select is(public.brand_prompt('interview'), null, 'a prompt with no active version is null');

-- ── Two-step verification and anon ───────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000002a2', 'aal1');
select throws_ok($$ select public.brand_prompt('coach') $$, 'P0001', null,
  'Lou, with an authenticator app, reads no prompt at aal1');
select throws_ok($$ select public.brand_kb_search('tone') $$, 'P0001', null, 'nor the knowledge base');
select throws_ok($$ select public.brand_instrument('archetypes') $$, 'P0001', null, 'nor a test');
select pg_temp.session('00000000-0000-4000-b000-0000000002a2', 'aal2');
select is(public.brand_prompt('coach') ->> 'version', '9101', 'at aal2 she does');
reset role;
set local role anon;
select throws_ok($$ select public.brand_active_instruments() $$, '42501', null, 'anon lists no test');
select throws_ok($$ select public.brand_instrument('archetypes') $$, '42501', null, 'reads none');
select throws_ok($$ select public.brand_kb_search('tone') $$, '42501', null, 'searches nothing');
select throws_ok($$ select public.brand_prompt('coach') $$, '42501', null, 'and reads no prompt');

-- ── Versions ─────────────────────────────────────────────────────────────────────────────────────
reset role;
select throws_ok(
  $$ insert into public.brand_prompts (key, version, body, active) values ('coach', 9102, 'Another.', true) $$,
  '23505', null, 'one active version per prompt');
select throws_ok(
  $$ insert into public.brand_instruments (key, version, kind, definition) values ('big-five', 9102, 'likert',
     '{"key": "big-five", "version": 9102, "kind": "likert", "items": [], "dimensions": [],
       "scale": {"min": 1, "max": 2}}') $$,
  '23505', null, 'and per test');
select throws_ok(
  $$ insert into public.brand_instruments (key, version, kind, definition, active) values ('values', 1, 'likert',
     '{"key": "values", "version": 2, "kind": "likert", "items": [], "dimensions": [], "scale": {"min": 1, "max": 2}}',
     true) $$,
  '23514', null, 'a definition names its own key, version and kind');
select ok((select indexdef ~ 'USING gin \(fts\)' from pg_indexes where indexname = 'brand_kb_entries_fts'),
  'the knowledge base''s full-text search has its GIN index');

insert into auth.users (id, email, aud, role)
values ('00000000-0000-4000-b000-0000000002a3', 'max@brand-content.test.xomoni.com', 'authenticated', 'authenticated');
insert into public.brand_test_sessions (user_id, instrument_id)
values ('00000000-0000-4000-b000-0000000002a3',
  (select id from public.brand_instruments where key = 'big-five' and version = 9101));
select throws_ok(
  $$ update public.brand_instruments set definition = jsonb_set(definition, '{title}', '"Changed"')
     where key = 'big-five' and version = 9101 $$,
  '55000', null, 'a version someone has taken can''t change');
select lives_ok($$ update public.brand_instruments set active = false where key = 'big-five' and version = 9101 $$,
  'though it can be retired');
select lives_ok(
  $$ update public.brand_instruments set definition = jsonb_set(definition, '{title}', '"Changed"')
     where key = 'archetypes' and version = 9100 $$,
  'and a version nobody has taken can still be corrected');

select * from finish();
rollback;
