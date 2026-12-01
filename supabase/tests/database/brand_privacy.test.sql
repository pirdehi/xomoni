-- The brand book's consent and a person's control of their brand data, as the website uses them (#547, ADR-0050):
-- brand_start keeps the consent version /brand/start sends (`brand-2026-12-01`, `BRAND_CONSENT_VERSION` in
-- modules/brand/domain/start.ts);
-- brand_delete_my_data() leaves the rest of the account as it was, and the person can start again from nothing, with
-- a new consent and none of the old timeline; the export after that holds only what is new. Run with
-- `supabase test db`.
begin;
select plan(14);

insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-0000000000e1', 'eve@brand-privacy.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000000e2', 'fay@brand-privacy.test.xomoni.com', 'authenticated', 'authenticated');

-- Eve has a browser, as an account that used the extension does.
insert into public.devices (user_id, name, extension_version)
values ('00000000-0000-4000-b000-0000000000e1', 'Chrome on macOS', '0.6.0');

-- Claims for `who`, signed in a minute ago without an authenticator app.
create function pg_temp.session(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', 'aal1',
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
grant execute on function pg_temp.session(text) to authenticated;

-- ── The consent the website sends ───────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000e1');
select is(public.brand_start('Be known for design systems', 'Product designer', 'Mid-career', 'brand-2026-12-01'),
  'started', 'Eve starts with the website''s consent version');
select is((select consent_version from public.brand_profiles), 'brand-2026-12-01', 'which her profile keeps');
select ok((select consent_at is not null from public.brand_profiles), 'with the time she gave it');
insert into public.brand_interview_turns (role, content) values ('user', 'eve-first-answer');
insert into public.brand_coach_messages (role, content, in_domain) values ('user', 'eve-first-question', true);

-- Fay has her own, which Eve's deletion never touches.
select pg_temp.session('00000000-0000-4000-b000-0000000000e2');
select is(public.brand_start('Grow my practice', 'Lawyer', 'Senior', 'brand-2026-12-01'), 'started', 'Fay starts too');

-- ── Deleting, then starting again ───────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000000e1');
select lives_ok($$ select public.brand_delete_my_data() $$, 'Eve deletes her brand data');
select is((select count(*)::integer from public.brand_profiles), 0, 'she has no brand profile, so no card shows');
select is((select count(*)::integer from public.devices), 1, 'and her browser stays: only the brand data goes');

select is(public.brand_start('Teach design to founders', 'Design coach', 'Senior', 'brand-2026-12-01'), 'started',
  'she starts again from nothing');
select is(
  (select jsonb_build_object('stage', p.stage, 'goal', p.goal, 'consent_version', p.consent_version)
   from public.brand_profiles p),
  '{"stage": "started", "goal": "Teach design to founders", "consent_version": "brand-2026-12-01"}'::jsonb,
  'with a new profile and a new consent');
select is((select array_agg(kind order by created_at) from public.brand_events), array['started'],
  'and a timeline with only the new start');
select ok(
  (select strpos(e::text, 'eve-first') = 0 and strpos(e::text, 'Be known for design systems') = 0
   from public.brand_export_my_data() e),
  'her export after it holds nothing from before');
select is((select jsonb_array_length(e -> 'interview') + jsonb_array_length(e -> 'coach')
   from public.brand_export_my_data() e), 0, 'no interview and no coach message');
reset role;

select is((select count(*)::integer from public.brand_profiles where user_id = '00000000-0000-4000-b000-0000000000e2'), 1,
  'Fay''s profile is still there');
select is((select count(*)::integer from public.brand_events where user_id = '00000000-0000-4000-b000-0000000000e2'), 1,
  'with her timeline');

select * from finish();
rollback;
