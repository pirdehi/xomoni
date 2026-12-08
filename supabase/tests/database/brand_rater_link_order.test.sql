-- A person's rater links in the order they were made (#619, 20261208180000_brand_rater_link_order.sql): oldest first,
-- a batch in the order of its labels, on their page, in their export and in the super-admin's view; the number that
-- orders them never leaves the database. The form is a synthetic one. Run with `supabase test db`.
begin;
select plan(7);

insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-000000000d01', 'rae@brand-rater-order.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-000000000d02', 'max@brand-rater-order.test.xomoni.com', 'authenticated', 'authenticated');
insert into public.app_admins (user_id, role) values ('00000000-0000-4000-b000-000000000d02', 'superadmin');

update public.brand_rater_forms set active = false where key = 'perception-rater';
insert into public.brand_rater_forms (key, version, definition)
values ('perception-rater', 900002, $${
  "key": "perception-rater", "version": 900002, "title": "Fixture: how you see [name]",
  "welcome": "Fixture welcome.", "thanks": "Fixture thanks.",
  "privacy": { "title": "Fixture notice", "points": ["Fixture point."], "consent": "Fixture consent." },
  "questions": [{ "key": "moment", "kind": "text", "text": "Fixture moment?", "required": true, "maxLength": 50 }] }$$::jsonb);

create function pg_temp.session(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', 'aal1',
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
-- The labels of `links`, a person's links as a function lists them, in that order.
create function pg_temp.labels(links jsonb) returns text[] language sql as $$
  select array_agg(l ->> 'label' order by n) from jsonb_array_elements(links) with ordinality as x (l, n)
$$;
grant execute on function pg_temp.session(text), pg_temp.labels(jsonb) to authenticated;

set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000d01');
select is(public.brand_start('Be known for maps', 'Cartographer', 'Mid-career', 'brand-2026-12-01'), 'started',
  'Rae starts her brand book');
-- Five links in one call share one created_at: only the order they were made tells them apart.
select lives_ok($$ select public.brand_rater_invite(5, 'Rae', array['Ana', 'Ben', 'Cy', 'Dan', 'Eve']) $$,
  'Rae makes five links at once');
select is(pg_temp.labels(public.brand_rater_overview() -> 'links'), array['Ana', 'Ben', 'Cy', 'Dan', 'Eve'],
  'listed in the order she named them');

-- An hour later, three more.
reset role;
update public.brand_rater_invites set created_at = created_at - interval '1 hour'
where user_id = '00000000-0000-4000-b000-000000000d01';
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-000000000d01');
select lives_ok($$ select public.brand_rater_invite(3, 'Rae', array['Fay', 'Gus', 'Hal']) $$, 'and three more later');
select is(pg_temp.labels(public.brand_rater_overview() -> 'links'),
  array['Ana', 'Ben', 'Cy', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'], 'oldest first, each batch in its own order');
select ok((select pg_temp.labels(e #> '{raters,links}') = pg_temp.labels(public.brand_rater_overview() -> 'links')
             and strpos(e::text, 'made_seq') = 0
             and strpos(public.brand_rater_overview()::text, 'made_seq') = 0
           from public.brand_export_my_data() e),
  'her export lists them the same way, and neither says how they are numbered');

select pg_temp.session('00000000-0000-4000-b000-000000000d02');
select is(pg_temp.labels(public.admin_brand_raters('00000000-0000-4000-b000-000000000d01') -> 'links'),
  array['Ana', 'Ben', 'Cy', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'], 'and so does the super-admin''s view');

select * from finish();
rollback;
