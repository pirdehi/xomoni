-- Other people's view, invited by link, with no account (#619, ADR-0061): a rater reads nothing of the person and a
-- person never reads one rater's answer; nothing is released under three answers, nor before the round is closed
-- (#637), and groups and options under three are pooled; one answer per link; expired, revoked and withdrawn links; the
-- limits on making links; other accounts and visitors through Row Level Security; the person's delete and export; the
-- super-admin's audited view. The form is a synthetic one (apps/web/test/fixtures/brand-rater-form.json's shape): the
-- real questions are private. Closing itself is brand_rater_rounds.test.sql's. Run with `supabase test db`.
begin;
select plan(83);

insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-000000000c01', 'pia@brand-raters.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-000000000c02', 'ola@brand-raters.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-000000000c03', 'sam@brand-raters.test.xomoni.com', 'authenticated', 'authenticated');
insert into public.app_admins (user_id, role) values ('00000000-0000-4000-b000-000000000c03', 'superadmin');

-- The synthetic form, the only active one in this transaction.
update public.brand_rater_forms set active = false where key = 'perception-rater';
insert into public.brand_rater_forms (key, version, definition)
values ('perception-rater', 900001, $${
  "key": "perception-rater", "version": 900001, "title": "Fixture: how you see [name]",
  "welcome": "Fixture welcome.", "thanks": "Fixture thanks.",
  "privacy": { "title": "Fixture notice", "points": ["Fixture point."], "consent": "Fixture consent." },
  "questions": [
    { "key": "circle", "kind": "choice", "text": "Fixture circle?", "required": true, "group": true,
      "options": [{ "key": "desk", "label": "Desk" }, { "key": "market", "label": "Market" }] },
    { "key": "closeness", "kind": "scale", "text": "Fixture closeness?", "required": true,
      "scale": { "min": 1, "max": 5 } },
    { "key": "words", "kind": "pick", "text": "Fixture words?", "required": true, "min": 1, "max": 2,
      "options": [{ "key": "amber", "label": "Amber" }, { "key": "birch", "label": "Birch" },
                  { "key": "cedar", "label": "Cedar" }] },
    { "key": "marks", "kind": "rate", "text": "Fixture marks?", "required": true, "scale": { "min": 1, "max": 7 },
      "allowUnknown": true,
      "items": [{ "key": "glow", "label": "Glow", "text": "Fixture glows.", "type": "seen" },
                { "key": "hum", "label": "Hum", "text": "Fixture hums.", "type": "judged" }] },
    { "key": "moment", "kind": "text", "text": "Fixture moment?", "required": true, "maxLength": 50 },
    { "key": "extra", "kind": "text", "text": "Fixture extra?", "required": false, "maxLength": 50 }
  ] }$$::jsonb);

-- Claims for `who`, signed in a minute ago without an authenticator app; a visitor has none.
create function pg_temp.session(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', 'aal1',
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
create function pg_temp.visitor() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
end $$;
-- The links made, by name, to use as a rater later.
create temporary table links (name text primary key, token text, id uuid) on commit drop;
create function pg_temp.token(which text) returns text language sql as $$ select l.token from links l where l.name = which $$;
create function pg_temp.answer(circle text, glow integer, hum integer, moment text) returns jsonb language sql as $$
  select jsonb_build_object('circle', circle, 'closeness', 4, 'words', jsonb_build_array('amber'),
    'marks', jsonb_build_object('glow', glow, 'hum', hum), 'moment', moment)
$$;
grant execute on function pg_temp.session(text), pg_temp.visitor(), pg_temp.token(text),
  pg_temp.answer(text, integer, integer, text) to authenticated, anon;
grant all on links to authenticated, anon;

-- ── Nobody reads the tables directly ────────────────────────────────────────────────────────────
set local role anon;
select pg_temp.visitor();
select throws_ok($$ select * from public.brand_rater_invites $$, '42501', null, 'a visitor can''t read the links');
select throws_ok($$ select * from public.brand_rater_responses $$, '42501', null, 'nor the answers');
select throws_ok($$ select * from public.brand_rater_forms $$, '42501', null, 'nor the form');
select throws_ok($$ select public.brand_rater_overview() $$, '42501', null, 'nor any person''s overview');
select throws_ok($$ select public.brand_rater_invite(3, 'Pia') $$, '42501', null, 'and makes no link');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c01');
select throws_ok($$ select * from public.brand_rater_responses $$, '42501', null,
  'a person can''t read any answer directly, not even to them');
select throws_ok($$ select * from public.brand_rater_invites $$, '42501', null, 'nor the links, hashes included');
select throws_ok($$ select public.brand_rater_aggregate('00000000-0000-4000-b000-000000000c01') $$, '42501', null,
  'nor call the pooling for any id');

-- ── Making links ────────────────────────────────────────────────────────────────────────────────
select throws_ok($$ select public.brand_rater_invite(3, 'Pia') $$, 'P0001', 'Agree to how your answers are used first.',
  'no link before the brand book''s consent');
select is(public.brand_start('Be known for maps', 'Cartographer', 'Mid-career', 'brand-2026-12-01'), 'started',
  'Pia starts her brand book');
select throws_ok($$ select public.brand_rater_invite(0, 'Pia') $$, '22023', null, 'no fewer than one link');
select throws_ok($$ select public.brand_rater_invite(11, 'Pia') $$, '22023', null, 'no more than ten at once');
select throws_ok($$ select public.brand_rater_invite(3, '   ') $$, '22023', null, 'a name the raters know her by');
select throws_ok($$ select public.brand_rater_invite(1, 'Pia', array['a', 'b']) $$, '22023', null,
  'no more labels than links');
insert into links (name, token, id)
select 'pia-' || n, l ->> 'token', (l ->> 'id')::uuid
from jsonb_array_elements(public.brand_rater_invite(5, ' Pia ', array['Ana', null, 'Ben'])) with ordinality as x (l, n);
select is((select count(*)::integer from links where token ~ '^[A-Za-z0-9_-]{43}$'), 5,
  'five links, each a 43-character base64url token');
select is((select count(distinct token)::integer from links), 5, 'all different');
select throws_ok($$ select public.brand_rater_invite(6, 'Pia') $$, 'P0001',
  'You can have at most 10 links waiting or answered.', 'never more than ten live');
select is(jsonb_array_length(public.brand_rater_overview() -> 'links'), 5, 'the refused batch made none');
select is((select array_agg(l ->> 'label' order by l ->> 'label') from jsonb_array_elements(public.brand_rater_overview() -> 'links') l),
  array['Ana', 'Ben', null, null, null], 'each with her own label, or none');
select is((select array_agg(distinct l ->> 'shown_name') from jsonb_array_elements(public.brand_rater_overview() -> 'links') l),
  array['Pia'], 'the name trimmed');
select is(public.brand_rater_overview() -> 'counts', '{"waiting": 5, "answered": 0, "expired": 0, "closed": 0}'::jsonb,
  'all waiting');
reset role;
select is((select count(*)::integer from public.brand_rater_invites i join links l on l.id = i.id
           where i.token_hash = sha256(convert_to(l.token, 'UTF8'))), 5, 'the database keeps each token''s SHA-256');
select is((select count(*)::integer from information_schema.columns
           where table_schema = 'public' and table_name = 'brand_rater_invites' and column_name ~ 'token'), 1,
  'and nothing else of it: only token_hash');

-- ── Another account ─────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c02');
select is(public.brand_rater_overview() -> 'links', '[]'::jsonb, 'Ola sees none of Pia''s links');
select is(public.brand_rater_results() ->> 'responses', '0', 'nor her answers'' count');
select throws_ok(format('select public.brand_rater_revoke(%L)', (select id from links where name = 'pia-1')),
  'P0002', null, 'and can''t revoke one: it is as if it didn''t exist');

-- ── A rater opens a link ────────────────────────────────────────────────────────────────────────
set local role anon;
select pg_temp.visitor();
select is((select array_agg(k order by k) from jsonb_object_keys(public.brand_rater_open(pg_temp.token('pia-1'))) k),
  array['expires_at', 'form', 'name', 'state'], 'a link opens the form, the name and its date, and nothing else');
select is(public.brand_rater_open(pg_temp.token('pia-1')) ->> 'name', 'Pia', 'the name Pia chose');
select ok(strpos(public.brand_rater_open(pg_temp.token('pia-1'))::text, 'brand-raters.test') = 0
  and strpos(public.brand_rater_open(pg_temp.token('pia-1'))::text, '00000000-0000-4000-b000') = 0,
  'never her email or her account''s id');
select ok(strpos(public.brand_rater_open(pg_temp.token('pia-1')) ->> 'form', '"type"') = 0,
  'and the form without what an item scores');
select is(public.brand_rater_open('A' || repeat('b', 42)), null, 'a token that names no link opens nothing');
select is(public.brand_rater_open('not a token'), null, 'nor does one of the wrong shape');

-- ── Answering ───────────────────────────────────────────────────────────────────────────────────
select throws_ok(format('select public.brand_rater_submit(%L, %L, false)', pg_temp.token('pia-1'),
  pg_temp.answer('desk', 5, 4, 'Calm')), '22023', 'Confirm you are 18 or older and agree to take part.',
  'refused without the 18+ confirmation');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-1'),
  pg_temp.answer('desk', 5, 4, 'Calm') - 'moment'), '22023', 'required:moment', 'refused with a required answer left out');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-1'),
  pg_temp.answer('desk', 8, 4, 'Calm')), '22023', 'invalid:marks', 'refused off the scale');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-1'),
  pg_temp.answer('nowhere', 5, 4, 'Calm')), '22023', 'invalid:circle', 'refused with no such option');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-1'),
  pg_temp.answer('desk', 5, 4, 'Calm') || '{"score": 99}'), '22023', 'unknown:score', 'refused with anything extra');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-1'),
  pg_temp.answer('desk', 5, 4, repeat('x', 51))), '22023', 'too_long:moment', 'refused too long');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', 'A' || repeat('b', 42),
  pg_temp.answer('desk', 5, 4, 'Calm')), 'P0002', null, 'refused for a link that doesn''t exist');
select lives_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-1'),
  pg_temp.answer('desk', 5, null, 'Calm under pressure')), 'a rater answers, with "can''t say" where it is offered');
select is(public.brand_rater_open(pg_temp.token('pia-1')), '{"state": "answered", "name": "Pia"}'::jsonb,
  'the link then says it was answered, and never shows the answer, to the rater or to anyone holding it');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-1'),
  pg_temp.answer('desk', 1, 1, 'Again')), 'P0001', 'This link was answered already.', 'one answer per link');

-- The person herself, signed in, can't answer her own link.
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c01');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-2'),
  pg_temp.answer('desk', 7, 7, 'Me')), 'P0001', 'This link is for other people''s view of you.',
  'Pia can''t rate herself through her own link');

-- ── Under three: nothing but a count ────────────────────────────────────────────────────────────
select is(public.brand_rater_results(), '{"round": "open", "released": false, "responses": 1, "minimum": 3}'::jsonb,
  'with one answer, Pia gets its count and nothing of it');
select is(public.brand_rater_overview() -> 'counts', '{"waiting": 4, "answered": 1, "expired": 0, "closed": 0}'::jsonb,
  'and sees one link answered');
select ok(strpos(public.brand_rater_overview()::text, 'Calm') = 0, 'her overview never holds an answer');
set local role anon;
select pg_temp.visitor();
select lives_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-2'),
  pg_temp.answer('desk', 6, null, 'Kind to newcomers')), 'a second rater answers');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c01');
select is(public.brand_rater_results() ->> 'released', 'false', 'two answers still release nothing');

-- ── From three, while the round is open: still a count (#637) ───────────────────────────────────
set local role anon;
select pg_temp.visitor();
select lives_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-3'),
  pg_temp.answer('desk', 4, 2, 'Shipped the atlas')), 'a third rater answers');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c01');
select is(public.brand_rater_results(), '{"round": "open", "released": false, "responses": 3, "minimum": 3}'::jsonb,
  'three answers release nothing while the round is open: the view would change answer by answer');
set local role anon;
select pg_temp.visitor();
select lives_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-4'),
  pg_temp.answer('market', 2, 3, 'Late to meetings')), 'a fourth rater answers, from another circle');

-- ── Closed: pooled ──────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c01');
select is(public.brand_rater_close_round() - 'closed_at', '{"answered": 4, "released": true}'::jsonb,
  'Pia closes her round with four answers');
select is(public.brand_rater_results() ->> 'released', 'true', 'and only then is the pooled view released');
select is(public.brand_rater_results() ->> 'round', 'closed', 'from the closed round');
select is(public.brand_rater_results() #> '{questions,0}',
  '{"key": "circle", "kind": "choice", "answered": 4, "options": [{"key": "desk", "count": 3}], "pooled": 1}'::jsonb,
  'a group of three is named, a group of one pooled with no label');
select is(public.brand_rater_results() ->> 'group_key', 'circle', 'the form''s relationship question is named');
select is(public.brand_rater_results() #> '{questions,3,items,0}',
  '{"key": "glow", "rated": 4, "unknown": 0, "mean": 4.3, "lowest": 2, "highest": 6, "groups": [{"group": "desk", "rated": 3, "mean": 5.0}]}'::jsonb,
  'a rating rated four times has its mean, range and the group of three''s mean, and the group of one none');
select is(public.brand_rater_results() #> '{questions,3,items,1}',
  '{"key": "hum", "rated": 2, "unknown": 2, "groups": []}'::jsonb,
  'one rated twice and twice "can''t say" has no mean: fewer than three ratings are never shown');
select is((select array_agg(c order by c) from jsonb_array_elements_text(public.brand_rater_results() #> '{questions,4,comments}') c),
  array['Calm under pressure', 'Kind to newcomers', 'Late to meetings', 'Shipped the atlas'],
  'the written answers, and nothing with them: no time, no link, no group');
select is((select array_agg(k order by k) from jsonb_object_keys(public.brand_rater_results() #> '{questions,4}') k),
  array['comments', 'key', 'kind'], 'a written question carries only its comments');

-- ── Revoking, expiring, withdrawing ─────────────────────────────────────────────────────────────
select throws_ok(format('select public.brand_rater_revoke(%L)', (select id from links where name = 'pia-1')), 'P0001',
  'This link was answered. Only the person who answered can withdraw it.', 'an answered link can''t be revoked');
select lives_ok(format('select public.brand_rater_revoke(%L)', (select id from links where name = 'pia-5')),
  'revoking a link the closing ended already changes nothing');
reset role;
update public.brand_rater_invites set created_at = now() - interval '20 days', expires_at = now() - interval '6 days'
where id = (select id from links where name = 'pia-2');
set local role anon;
select pg_temp.visitor();
select is(public.brand_rater_open(pg_temp.token('pia-5')), '{"state": "closed", "name": "Pia"}'::jsonb,
  'a revoked link says it is closed');
select throws_ok(format('select public.brand_rater_submit(%L, %L, true)', pg_temp.token('pia-5'),
  pg_temp.answer('desk', 5, 4, 'Late')), 'P0001', 'This link is closed.', 'and takes no answer');
select ok(public.brand_rater_withdraw(pg_temp.token('pia-2')), 'a rater withdraws, even after the link expired');
select ok(public.brand_rater_withdraw(pg_temp.token('pia-1')), 'and another');
select is(public.brand_rater_withdraw('A' || repeat('b', 42)), false, 'a token that names no link withdraws nothing');
reset role;
select is((select count(*)::integer from public.brand_rater_responses r join links l on l.id = r.invite_id
           where l.name in ('pia-1', 'pia-2')), 0, 'their answers are deleted');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c01');
select is(public.brand_rater_overview() -> 'counts', '{"waiting": 0, "answered": 2, "expired": 0, "closed": 3}'::jsonb,
  'a withdrawal and a revocation look the same to Pia: closed');
select is(public.brand_rater_results(), '{"round": "closed", "released": false, "responses": 2, "minimum": 3}'::jsonb,
  'and below three again, nothing is shown');

-- ── The limit a day, the form frozen, the form's shape ──────────────────────────────────────────
reset role;
insert into public.brand_rater_invites (user_id, form_id, token_hash, shown_name, status, created_at, expires_at, closed_at)
select '00000000-0000-4000-b000-000000000c02', (select id from public.brand_rater_forms where version = 900001),
  sha256(convert_to('ola-' || n, 'UTF8')), 'Ola', 'revoked', now() - interval '1 hour', now() + interval '13 days', now()
from generate_series(1, 28) n;
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c02');
select is(public.brand_start('Grow my studio', 'Potter', 'Senior', 'brand-2026-12-01'), 'started', 'Ola starts');
select throws_ok($$ select public.brand_rater_invite(3, 'Ola') $$, 'P0001', 'You made many links today. Try again tomorrow.',
  'thirty links a day at most, revoked ones counted');
reset role;
select throws_ok($$ update public.brand_rater_forms set definition = jsonb_set(definition, '{title}', '"Changed"')
  where version = 900001 $$, '55000', null, 'a form people were invited to is frozen');
select throws_ok($$ insert into public.brand_rater_forms (key, version, definition) values ('broken', 1,
  '{"key": "broken", "version": 1, "title": "x", "welcome": "x", "thanks": "x",
    "privacy": {"title": "x", "points": ["x"], "consent": "x"},
    "questions": [{"key": "q", "kind": "choice", "text": "x", "required": true, "options": [{"key": "a", "label": "A"}]}]}') $$,
  '23514', null, 'a form whose choice has one option is refused');

-- ── Export, the super-admin, delete ─────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c01');
select is((select jsonb_array_length(e #> '{raters,links}') from public.brand_export_my_data() e), 5,
  'Pia''s export has her links');
select ok((select strpos(e::text, 'token') = 0 and strpos(e::text, 'Shipped the atlas') = 0
           and e #>> '{raters,results,released}' = 'false' from public.brand_export_my_data() e),
  'with no token or hash, and her raters'' answers only as her page would pool them: under three, none');
select throws_ok($$ select public.admin_brand_raters('00000000-0000-4000-b000-000000000c01') $$, '42501', null,
  'only a super-admin sees another person''s raters');
select pg_temp.session('00000000-0000-4000-b000-000000000c03');
select is(jsonb_array_length(public.admin_brand_raters('00000000-0000-4000-b000-000000000c01') -> 'links'), 5,
  'the super-admin sees Pia''s links');
reset role;
select is((select count(*)::integer from public.admin_audit where action = 'view_brand_raters'
           and target = '00000000-0000-4000-b000-000000000c01'), 1, 'and the look is audited');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000c01');
select lives_ok($$ select public.brand_delete_my_data() $$, 'Pia deletes her brand data');
reset role;
select is((select count(*)::integer from public.brand_rater_invites where user_id = '00000000-0000-4000-b000-000000000c01')
  + (select count(*)::integer from public.brand_rater_responses where user_id = '00000000-0000-4000-b000-000000000c01'),
  0, 'her links and their answers go with it');
select is((select count(*)::integer from public.brand_rater_invites where user_id = '00000000-0000-4000-b000-000000000c02'),
  28, 'and Ola''s stay');
set local role anon;
select pg_temp.visitor();
select is(public.brand_rater_open(pg_temp.token('pia-3')), null, 'a deleted link opens nothing');

select * from finish();
rollback;
