-- Tests v2's results (#621, ADR-0061): what the website's server scores a person's result from. For one of the five
-- tests, the caller's latest take with a finished level, the level that is finished, and the version of the test it
-- was taken on, whole: its scoring key, norms and optional `report` included, because the website scores it with the
-- brand module's TypeScript scorers (apps/web/src/modules/brand) rather than in the database. A take in progress at
-- advanced counts: its basic level is finished, so it reads as basic (and has no `completed_at`, which going on to
-- advanced cleared) until advanced is finished too. Null when the person has no such take.
--
-- The limit of this, as ADR-0051 point 4 says for the prompts: the website's server reads with the person's session,
-- so a person who finished a level could call this themselves and read that version's scoring key. Only their own
-- finished take, only the version they took, never another account's and never a version they haven't taken. That is
-- ADR-0061's decision. The answers come back as they are stored, a written answer with its prompt's `private` flag:
-- the website keeps private ones out of every report.
create function public.brand_result_input_v2(key text) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  return (
    select jsonb_build_object(
      'session_id', s.id,
      'level', case when s.status = 'completed' then s.level else 'basic' end,
      'completed_at', s.completed_at,
      'definition', i.definition,
      'answers', coalesce((
        select jsonb_object_agg(a.item_key, a.value) from public.brand_test_answers a where a.session_id = s.id),
        '{}'::jsonb))
    from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
    where s.user_id = caller and i.key = brand_result_input_v2.key and i.schema_version = 2
      and (s.status = 'completed' or s.level = 'advanced')
    order by s.started_at desc
    limit 1);
end;
$$;

revoke execute on function public.brand_result_input_v2(text) from public, anon;
grant execute on function public.brand_result_input_v2(text) to authenticated;
