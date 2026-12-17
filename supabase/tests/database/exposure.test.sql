-- What the Data API roles can reach (#149), checked over the whole schema so a later migration can't widen it
-- by accident: every public table has Row Level Security, anon has no table privilege at all, authenticated has
-- only what was granted by name, each role calls only its own functions, and nothing new is exposed by itself.
-- Also: a job's reason never reaches the cloud, and a device token expires after 90 days without a report.
-- Run with `supabase test db`.
begin;
select plan(14);

-- Objects that belong to an extension (pgTAP among them) are not the schema's own.
create temporary view own_tables as
  select c.oid, c.relname::text as name, c.relrowsecurity as rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
    and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e');
create temporary view own_functions as
  select p.oid, p.proname::text as name
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');

-- ── The schema as the migrations leave it ────────────────────────────────────────────────────────
select is_empty($$ select name from own_tables where not rls $$, 'every public table has Row Level Security on');
select is_empty(
  $$ select table_name || ' ' || privilege_type from information_schema.role_table_grants
     where grantee = 'anon' and table_schema = 'public' $$,
  'anon has no privilege on any public table');
-- Compared as one line of text: information_schema's columns and literals don't share a collation.
select is(
  (select string_agg(table_name || ' ' || privilege_type, ', ' order by table_name, privilege_type)::text
   from information_schema.role_table_grants where grantee = 'authenticated' and table_schema = 'public'),
  'admin_audit SELECT, brand_ai_usage SELECT, brand_analyses SELECT, brand_book_sections_jobs SELECT, '
    || 'brand_book_versions SELECT, brand_books SELECT, brand_coach_conversations DELETE, '
    || 'brand_coach_conversations SELECT, brand_coach_messages SELECT, brand_consents SELECT, '
    || 'brand_events SELECT, '
    || 'brand_interview_turns SELECT, brand_profiles SELECT, brand_report_narratives SELECT, '
    || 'brand_test_answers DELETE, brand_test_answers SELECT, '
    || 'brand_test_results SELECT, brand_test_sessions SELECT, daily_stats SELECT, daily_stats_choices SELECT, '
    || 'devices DELETE, devices INSERT, devices SELECT, devices UPDATE, entitlements SELECT, jobs DELETE, jobs INSERT, '
    || 'jobs SELECT, jobs UPDATE, my_cloud_sessions DELETE, my_cloud_sessions SELECT, product_documents INSERT, '
    || 'product_documents SELECT, product_plan SELECT',
  'authenticated has exactly what was granted by name: no TRUNCATE, nothing on the secret tables, only reads of '
    || 'the daily numbers (#250) and of the plan (#420), reading and adding product documents (ADR-0048), reading '
    || 'the console''s log and the product plan (#516), which Row Level Security keeps to super-admins, and reading '
    || 'their own brand data and clearing an answer (#539), their consents too (#622), whose writes are column grants (brand_rls.test.sql), '
    || 'their reports'' words (#636), which only a function writes (brand_report_narratives.test.sql), '
    || 'reading and deleting their own chats with Xomoni (#748), whose writes are column grants (brand_coach_chats.test.sql), '
    || 'and reading and removing their own sealed My Cloud session (#698), whose writes are column grants (my_cloud.test.sql)');
select is(
  (select string_agg(name, ', ' order by name) from own_functions where has_function_privilege('anon', oid, 'execute')),
  'billing_live, brand_rater_open, brand_rater_submit, brand_rater_withdraw, device_report, device_report_stats, '
    || 'device_set_daily_stats, pair_device, public_product_document, stop_health_alert, stop_weekly_email, '
    || 'unpair_device',
  'anon calls only the extension''s functions: pairing, reports, and the daily numbers with their choice (#250), '
    || 'stopping the weekly email (ADR-0031) and the health alert (ADR-0047) from their links, asking whether sales '
    || 'are open (#422), reading the published product document (ADR-0049), and opening, answering and withdrawing '
    || 'from a rater''s link, by its token alone (#619, ADR-0061)');
select is(
  (select string_agg(name, ', ' order by name) from own_functions
   where has_function_privilege('authenticated', oid, 'execute')),
  'admin_audit_log, admin_brand_answers, admin_brand_funnel, admin_brand_raters, admin_brand_user, admin_brand_users, '
    || 'admin_delete_user, admin_overview, admin_set_banned, admin_sign_out_user, admin_user, admin_users, '
    || 'billing_live, brand_active_instruments, brand_ai_calls_today, brand_complete_test, brand_complete_test_v2, '
    || 'brand_continue_advanced, brand_delete_my_data, brand_export_my_data, brand_finish_book, brand_give_consent, '
    || 'brand_instrument, brand_kb_search, brand_log_ai_usage, brand_my_consents, brand_my_test_v2, brand_prompt, '
    || 'brand_queue_book, brand_rater_close_round, brand_rater_invite, brand_rater_open, brand_rater_overview, '
    || 'brand_rater_results, brand_rater_revoke, brand_rater_submit, brand_rater_withdraw, brand_record_event, '
    || 'brand_restore_book_version, '
    || 'brand_result_input_v2, brand_save_analysis, brand_save_book_version, brand_save_report_narrative, '
    || 'brand_start, brand_start_test, '
    || 'brand_start_test_v2, brand_test_session, brand_tests_v2, brand_update_section_job, brand_withdraw_consent, '
    || 'create_pairing_code, delete_account, device_report, device_report_stats, device_set_daily_stats, '
    || 'health_alert_status, is_superadmin, mfa_satisfied, my_cloud_take_unlock, my_entitlement, pair_device, '
    || 'public_product_document, '
    || 'set_daily_stats, set_health_alert, set_weekly_email, stop_health_alert, stop_weekly_email, unpair_device',
  'a signed-in person calls only those, plus making a code, deleting their account, choosing the daily numbers, '
    || 'the weekly email and the health alert (#407), asking whether their session verified a code where the account '
    || 'needs one (#173), reading their own plan (#420), asking whether they are a super-admin (ADR-0048), the '
    || 'console''s functions (#516), which refuse anyone but a super-admin at the right level, and the brand book''s '
    || '(#539) with its five tests (#617), their results (#621), their consents (#622), closing the raters'' round '
    || '(#637) and saving their reports'' words (#636), each on the caller''s own data, and the super-admin''s view of it, and counting an unlock of their '
    || 'own My Cloud session (#698)');

-- ── Something created from now on is exposed to nobody ────────────────────────────────────────────
create table public.exposure_probe (id integer primary key);
create sequence public.exposure_probe_seq;
create function public.exposure_probe_fn() returns integer language sql as 'select 1';
select ok(
  not has_table_privilege('anon', 'public.exposure_probe', 'select')
    and not has_table_privilege('authenticated', 'public.exposure_probe', 'select'),
  'a new table is reachable by neither anon nor authenticated');
select ok(
  not has_sequence_privilege('anon', 'public.exposure_probe_seq', 'usage')
    and not has_sequence_privilege('authenticated', 'public.exposure_probe_seq', 'usage'),
  'nor is a new sequence');
select ok(
  not has_function_privilege('anon', 'public.exposure_probe_fn()', 'execute')
    and not has_function_privilege('authenticated', 'public.exposure_probe_fn()', 'execute'),
  'nor is a new function');

-- ── A job's reason never reaches the cloud ────────────────────────────────────────────────────────
insert into auth.users (id, email, aud, role)
values ('00000000-0000-4000-a000-00000000006a', 'jo@exposure.test.xomoni.com', 'authenticated', 'authenticated');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-00000000006a", "role": "authenticated"}';
create temporary table codes (code text, expires_at timestamptz) on commit drop;
grant all on codes to anon, authenticated;
insert into codes select * from public.create_pairing_code();
set local role anon;
create temporary table paired (device_id uuid, token text) on commit drop;
grant all on paired to anon, authenticated;
insert into paired select device_id, token from public.pair_device((select code from codes), 'Chrome', '0.1.0');

select lives_ok(format($$ select public.device_report(%L, '0.1.0', %L) $$, (select token from paired),
  '[{"local_id": "job-1", "x_handle": "jo", "kind": "cleanup", "title": "Delete posts", "state": "blocked",
     "state_reason": "X says: your account is temporarily limited"}]'),
  'a report that carries a reason is taken');
reset role;
select is((select state_reason from public.jobs where local_id = 'job-1'), '', 'but the reason is not stored');
select throws_ok(
  $$ update public.jobs set state_reason = 'X says: limited' where local_id = 'job-1' $$, '23514', null,
  'and no other way can store one');

-- ── A token unused for 90 days stops working ──────────────────────────────────────────────────────
update public.device_tokens set last_used_at = now() - interval '89 days' where device_id = (select device_id from paired);
set local role anon;
select lives_ok(format($$ select public.device_report(%L, '0.1.0', '[]') $$, (select token from paired)),
  'a token last used 89 days ago still reports');
reset role;
select ok((select last_used_at > now() - interval '1 minute' from public.device_tokens
  where device_id = (select device_id from paired)), 'and the report keeps it alive');
update public.device_tokens set last_used_at = now() - interval '91 days' where device_id = (select device_id from paired);
set local role anon;
select throws_ok(format($$ select public.device_report(%L, '0.1.0', '[]') $$, (select token from paired)),
  'P0001', 'This browser is not connected to a Xomoni account.', 'a token unused for 91 days is unknown');

select * from finish();
rollback;
