-- Closing the raters' round (#637, ADR-0066, 20261212140000_brand_rater_rounds.sql): only the person closes their own
-- round, never another account's or a visitor; closing ends every link still waiting; a closed round takes no answer
-- and no link, whatever a link's own state says; nothing is pooled before a round closes, and then only that round's
-- answers; links made after closing open a new round, with its own ten live links; a withdrawal after closing still
-- deletes its answer; and the person's export and delete include their rounds. The form is a synthetic one with one
-- written question. Run with `supabase test db`.
begin;
select plan(45);

insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-000000000e01', 'rae@brand-rater-rounds.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-000000000e02', 'ola@brand-rater-rounds.test.xomoni.com', 'authenticated', 'authenticated');

update public.brand_rater_forms set active = false where key = 'perception-rater';
insert into public.brand_rater_forms (key, version, definition)
values ('perception-rater', 900003, $${
  "key": "perception-rater", "version": 900003, "title": "Fixture: how you see [name]",
  "welcome": "Fixture welcome.", "thanks": "Fixture thanks.",
  "privacy": { "title": "Fixture notice", "points": ["Fixture point."], "consent": "Fixture consent." },
  "questions": [{ "key": "moment", "kind": "text", "text": "Fixture moment?", "required": true, "maxLength": 50 }] }$$::jsonb);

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
-- The links made, by name, to answer as a rater later.
create temporary table links (name text primary key, token text, id uuid) on commit drop;
create function pg_temp.made(prefix text, made jsonb) returns void language sql as $$
  insert into links (name, token, id)
  select prefix || n, l ->> 'token', (l ->> 'id')::uuid from jsonb_array_elements(made) with ordinality as x (l, n)
$$;
create function pg_temp.token(which text) returns text language sql as $$ select l.token from links l where l.name = which $$;
create function pg_temp.answer(which text, moment text) returns void language sql as $$
  select public.brand_rater_submit(pg_temp.token(which), jsonb_build_object('moment', moment), true)
$$;
create function pg_temp.comments() returns text[] language sql as $$
  select array_agg(c order by c) from jsonb_array_elements_text(public.brand_rater_results() #> '{questions,0,comments}') c
$$;
grant execute on function pg_temp.session(text), pg_temp.visitor(), pg_temp.made(text, jsonb), pg_temp.token(text),
  pg_temp.answer(text, text), pg_temp.comments() to authenticated, anon;
grant all on links to authenticated, anon;

-- ── Nobody but the person ───────────────────────────────────────────────────────────────────────
set local role anon;
select pg_temp.visitor();
select throws_ok($$ select public.brand_rater_close_round() $$, '42501', null, 'a visitor closes no round');
select throws_ok($$ select * from public.brand_rater_rounds $$, '42501', null, 'nor reads the rounds');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000e01');
select throws_ok($$ select * from public.brand_rater_rounds $$, '42501', null,
  'a person reads no round directly, not even their own');
select throws_ok($$ select public.brand_rater_close_round() $$, 'P0001', 'You have no open round to close.',
  'with no link made, there is no round to close');
select is(public.brand_rater_overview() -> 'round', '{"status": "none", "opened_at": null, "closed_at": null}'::jsonb,
  'and her page says so');
select is(public.brand_start('Be known for maps', 'Cartographer', 'Mid-career', 'brand-2026-12-01'), 'started',
  'Rae starts her brand book');
select lives_ok($$ select pg_temp.made('first-', public.brand_rater_invite(3, 'Rae')) $$, 'Rae makes three links');
select is(public.brand_rater_overview() #>> '{round,status}', 'open', 'which open her first round');
select is(public.brand_rater_results(), '{"round": "open", "released": false, "responses": 0, "minimum": 3}'::jsonb,
  'her results say it is open, with no answer');

-- Another account has no round of Rae's to close, and closing their own leaves hers open.
select pg_temp.session('00000000-0000-4000-b000-000000000e02');
select throws_ok($$ select public.brand_rater_close_round() $$, 'P0001', 'You have no open round to close.',
  'Ola, with no round of her own, can''t close Rae''s');
select is(public.brand_start('Grow my studio', 'Potter', 'Senior', 'brand-2026-12-01'), 'started', 'Ola starts');
select lives_ok($$ select pg_temp.made('ola-', public.brand_rater_invite(1, 'Ola')) $$, 'and makes a link');
select is(public.brand_rater_close_round() - 'closed_at', '{"answered": 0, "released": false}'::jsonb,
  'Ola closes her own round');
reset role;
select is((select count(*)::integer from public.brand_rater_rounds
           where user_id = '00000000-0000-4000-b000-000000000e01' and closed_at is null), 1,
  'and Rae''s stays open');
select is((select status from public.brand_rater_invites where id = (select id from links where name = 'first-1')),
  'open', 'with her links waiting');

-- ── Closing ─────────────────────────────────────────────────────────────────────────────────────
set local role anon;
select pg_temp.visitor();
select lives_ok($$ select pg_temp.answer('first-1', 'Calm') $$, 'a rater answers');
select lives_ok($$ select pg_temp.answer('first-2', 'Kind') $$, 'and another');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000e01');
select is(public.brand_rater_results() ->> 'responses', '2', 'Rae sees two answers counted, while it is open');
select is(public.brand_rater_close_round() - 'closed_at', '{"answered": 2, "released": false}'::jsonb,
  'Rae closes her round with two answers');
select is(public.brand_rater_overview() -> 'counts', '{"waiting": 0, "answered": 2, "expired": 0, "closed": 1}'::jsonb,
  'the link still waiting is closed at once; the answered ones stay answered');
select is(public.brand_rater_overview() #>> '{round,status}', 'closed', 'her page shows the round closed');
select is(public.brand_rater_results(), '{"round": "closed", "released": false, "responses": 2, "minimum": 3}'::jsonb,
  'and with fewer than three answers, nothing of them is shown');
select throws_ok($$ select public.brand_rater_close_round() $$, 'P0001', 'You have no open round to close.',
  'a closed round can''t be closed again');

-- ── A closed round takes no answer ──────────────────────────────────────────────────────────────
set local role anon;
select pg_temp.visitor();
select is(public.brand_rater_open(pg_temp.token('first-3')), '{"state": "closed", "name": "Rae"}'::jsonb,
  'the link that was waiting now opens as closed');
select throws_ok($$ select pg_temp.answer('first-3', 'Late') $$, 'P0001', 'This link is closed.', 'and takes no answer');
reset role;
-- Whatever a link's own state says, its round decides.
update public.brand_rater_invites set status = 'open', closed_at = null where id = (select id from links where name = 'first-3');
set local role anon;
select pg_temp.visitor();
select is(public.brand_rater_open(pg_temp.token('first-3')) ->> 'state', 'closed',
  'a link left open in a closed round opens as closed');
select throws_ok($$ select pg_temp.answer('first-3', 'Late') $$, 'P0001', 'This link is closed.',
  'and takes no answer either');
reset role;
select throws_ok(format($$ insert into public.brand_rater_invites (user_id, form_id, token_hash, shown_name, expires_at, round_id)
  values (%L, (select id from public.brand_rater_forms where version = 900003), sha256('x'::bytea), 'Rae',
          now() + interval '14 days', %L) $$,
  '00000000-0000-4000-b000-000000000e01',
  (select round_id from public.brand_rater_invites where id = (select id from links where name = 'first-1'))),
  'P0001', 'This round is closed.', 'and a closed round takes no new link');
select is((select count(*)::integer from public.brand_rater_responses where user_id = '00000000-0000-4000-b000-000000000e01'),
  2, 'still two answers');

-- ── A new round ─────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000e01');
select lives_ok($$ select pg_temp.made('second-', public.brand_rater_invite(3, 'Rae')) $$,
  'links made after closing');
select is(public.brand_rater_overview() -> 'counts', '{"waiting": 3, "answered": 0, "expired": 0, "closed": 0}'::jsonb,
  'open a new round, which her page shows on its own');
select is(public.brand_rater_results() ->> 'round', 'closed',
  'her results still read the round she closed, not the open one');
select lives_ok($$ select pg_temp.made('second-more-', public.brand_rater_invite(7, 'Rae')) $$,
  'the new round has its own ten live links: the closed round''s answers don''t count');
select throws_ok($$ select public.brand_rater_invite(1, 'Rae') $$, 'P0001',
  'You can have at most 10 links waiting or answered.', 'and no more than ten');
set local role anon;
select pg_temp.visitor();
select lives_ok($$ select pg_temp.answer('second-1', 'Bold') $$, 'three raters answer in the new round');
select lives_ok($$ select pg_temp.answer('second-2', 'Clear') $$, 'two');
select lives_ok($$ select pg_temp.answer('second-3', 'Warm') $$, 'three');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000e01');
select is(public.brand_rater_results() ->> 'responses', '2',
  'while it is open, nothing of the new answers reaches the view');
select is(public.brand_rater_close_round() - 'closed_at', '{"answered": 3, "released": true}'::jsonb,
  'Rae closes the new round with three answers');
select is(pg_temp.comments(), array['Bold', 'Clear', 'Warm'],
  'and its view pools its own answers only, never the earlier round''s');

-- ── A withdrawal after closing, the export, delete ──────────────────────────────────────────────
set local role anon;
select pg_temp.visitor();
select ok(public.brand_rater_withdraw(pg_temp.token('second-2')), 'a rater withdraws after the round closed');
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000e01');
select is(public.brand_rater_results(), '{"round": "closed", "released": false, "responses": 2, "minimum": 3}'::jsonb,
  'their answer is gone, and under three nothing is shown');
select ok((select jsonb_array_length(e #> '{raters,rounds}') = 2
             and (select bool_and(r ->> 'closed_at' is not null) from jsonb_array_elements(e #> '{raters,rounds}') r)
           from public.brand_export_my_data() e),
  'her export has both rounds, each with when it closed');
select lives_ok($$ select public.brand_delete_my_data() $$, 'Rae deletes her brand data');
reset role;
select is((select count(*)::integer from public.brand_rater_rounds where user_id = '00000000-0000-4000-b000-000000000e01'),
  0, 'her rounds go with it');

select * from finish();
rollback;
