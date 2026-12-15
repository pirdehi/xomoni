-- The five tests' reports in the brand AI's words (#636, ADR-0071): the narrative the brand AI writes of a report,
-- kept per take and level, so a report opened again shows the same words and costs no call. The website builds the
-- report deterministically from the scores on every read (ADR-0062); the AI is given that report's facts and writes a
-- summary and a few sentences for its sections, every sentence naming the facts it rests on. The website checks the
-- words against the facts before it saves them and again whenever it reads them back; this table only keeps them.
--
-- The rules:
--   - `brand_report_narratives`: one row per take and level, the words (`content`, a JSON object of at most 64,000
--     bytes), the SHA-256 of the facts they were written from (`facts_digest`: when the report's facts change, the
--     website writes them again), and the model and prompt version that wrote them. Row Level Security: the owner
--     reads their own rows, with the two-step rule (ADR-0036); nobody writes them through the Data API.
--   - `brand_save_report_narrative(...)`: the only writer, as the signed-in person, for their own take of one of the
--     five tests and exactly the level `brand_result_input_v2` reports for it (a take going on at advanced reports
--     basic). Writing again for the same take and level replaces the row.
--   - Withdrawing a consent drops what was written from what it covered (ADR-0063: a report saved before a withdrawal
--     must be made again or dropped): `tests` deletes the takes, and their narratives with them by cascade; `mood`
--     deletes the narratives of every take of the five tests; a section's, those of that test's takes. The website
--     writes them again from the report as it is now.
--   - *Delete my brand data* deletes them, and the export holds them. The super-admin's view never shows them.

-- ── The narratives ──────────────────────────────────────────────────────────────────────────────
create table public.brand_report_narratives (
  session_id uuid not null references public.brand_test_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  level text not null check (level in ('basic', 'advanced')),
  facts_digest text not null check (facts_digest ~ '^[0-9a-f]{64}$'),
  content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 64000),
  model text not null check (char_length(model) between 1 and 100),
  prompt_version integer not null check (prompt_version between 1 and 1000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (session_id, level)
);

create index brand_report_narratives_user on public.brand_report_narratives (user_id);

comment on table public.brand_report_narratives is
  'The five tests'' reports in the brand AI''s words (#636, ADR-0071): one row per take and level, checked by the '
  'website against the report''s facts before it is saved and whenever it is read. Owner reads; only '
  'brand_save_report_narrative() writes.';

create trigger brand_report_narratives_touch_updated_at before update on public.brand_report_narratives
  for each row execute function public.touch_updated_at();

alter table public.brand_report_narratives enable row level security;

create policy "People read their own reports' words" on public.brand_report_narratives
  for select to authenticated using (user_id = (select auth.uid()));
-- As for the account's other data (ADR-0036): with an authenticator app, only at aal2.
create policy "Accounts with an authenticator app need aal2" on public.brand_report_narratives
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- Grants by name (#149): reading only; the function below is the one writer.
revoke all on public.brand_report_narratives from anon, authenticated;
grant select on public.brand_report_narratives to authenticated;
grant all on public.brand_report_narratives to service_role;

-- Saves the caller's narrative of their take `session_id` at `level`, written from facts whose SHA-256 is
-- `facts_digest`, by `model` with the prompt's `prompt_version`; replaces the one there is. The take must be the
-- caller's, of one of the five tests, and `level` the level brand_result_input_v2 reports for it.
create function public.brand_save_report_narrative(
  session_id uuid, level text, facts_digest text, content jsonb, model text, prompt_version integer
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  if brand_save_report_narrative.level is null or brand_save_report_narrative.level not in ('basic', 'advanced')
     or brand_save_report_narrative.facts_digest is null
     or brand_save_report_narrative.facts_digest !~ '^[0-9a-f]{64}$'
     or brand_save_report_narrative.content is null or jsonb_typeof(brand_save_report_narrative.content) <> 'object'
     or octet_length(brand_save_report_narrative.content::text) > 64000
     or brand_save_report_narrative.model is null or char_length(brand_save_report_narrative.model) not between 1 and 100
     or brand_save_report_narrative.prompt_version is null
     or brand_save_report_narrative.prompt_version not between 1 and 1000000 then
    raise exception 'That isn''t a report''s narrative.' using errcode = '22023', hint = 'bad_input';
  end if;
  if not exists (
    select 1 from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
    where s.id = brand_save_report_narrative.session_id and s.user_id = caller and i.schema_version = 2
      and (s.status = 'completed' or s.level = 'advanced')
      and brand_save_report_narrative.level = case when s.status = 'completed' then s.level else 'basic' end) then
    raise exception 'No such finished level of yours.' using errcode = 'P0002', hint = 'not_found';
  end if;
  insert into public.brand_report_narratives (session_id, user_id, level, facts_digest, content, model, prompt_version)
  values (brand_save_report_narrative.session_id, caller, brand_save_report_narrative.level,
    brand_save_report_narrative.facts_digest, brand_save_report_narrative.content, brand_save_report_narrative.model,
    brand_save_report_narrative.prompt_version)
  on conflict on constraint brand_report_narratives_pkey do update
  set facts_digest = excluded.facts_digest, content = excluded.content, model = excluded.model,
    prompt_version = excluded.prompt_version, updated_at = now();
end;
$$;

comment on function public.brand_save_report_narrative(uuid, text, text, jsonb, text, integer) is
  'Tests v2 (#636, ADR-0071): saves the caller''s narrative of their own take at the level brand_result_input_v2 '
  'reports for it, replacing the one there is. Signed-in callers only, at aal2 with an authenticator app.';

revoke execute on function public.brand_save_report_narrative(uuid, text, text, jsonb, text, integer)
  from public, anon;
grant execute on function public.brand_save_report_narrative(uuid, text, text, jsonb, text, integer)
  to authenticated;

-- ── Withdrawing a consent, now with the narratives ────────────────────────────────────────────────
-- As 20261208120000_brand_tests_v2_consent.sql's, and the narratives written from what the consent covered:
-- `tests` deletes the takes, whose narratives go with them by cascade; `mood` deletes the narratives of every take of
-- the five tests; a section's, those of that test's takes.
create or replace function public.brand_withdraw_consent(scope text) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  parts text[];
begin
  if not public.brand_consent_scope_ok(brand_withdraw_consent.scope) then
    raise exception 'No such consent.' using errcode = '22023', hint = 'bad_scope';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text || '/consent/' || brand_withdraw_consent.scope, 0));
  if not public.brand_consent_active(caller, brand_withdraw_consent.scope) then
    return false;
  end if;

  if brand_withdraw_consent.scope = 'tests' then
    perform public.brand_end_consents(caller, 'withdrawn', 'tests', 'section:');
    perform public.brand_end_consents(caller, 'withdrawn', 'mood');
    -- The takes' narratives go with them (on delete cascade).
    delete from public.brand_test_sessions s
    using public.brand_instruments i
    where i.id = s.instrument_id and s.user_id = caller and i.schema_version = 2;
  elsif brand_withdraw_consent.scope = 'mood' then
    perform public.brand_end_consents(caller, 'withdrawn', 'mood', 'section:');
    delete from public.brand_test_answers a
    using public.brand_test_sessions s, public.brand_instruments i
    where a.session_id = s.id and i.id = s.instrument_id and s.user_id = caller and i.schema_version = 2
      and a.item_key = any (public.brand_v2_gated_keys(i.definition));
    delete from public.brand_report_narratives n
    using public.brand_test_sessions s, public.brand_instruments i
    where n.session_id = s.id and i.id = s.instrument_id and s.user_id = caller and i.schema_version = 2;
  else
    parts := string_to_array(brand_withdraw_consent.scope, ':');
    perform public.brand_end_consents(caller, 'withdrawn', brand_withdraw_consent.scope);
    delete from public.brand_test_answers a
    using public.brand_test_sessions s, public.brand_instruments i
    where a.session_id = s.id and i.id = s.instrument_id and s.user_id = caller and i.schema_version = 2
      and i.key = parts[2] and a.item_key = any (public.brand_v2_gated_keys(i.definition, parts[3]));
    delete from public.brand_report_narratives n
    using public.brand_test_sessions s, public.brand_instruments i
    where n.session_id = s.id and i.id = s.instrument_id and s.user_id = caller and i.schema_version = 2
      and i.key = parts[2];
  end if;
  return true;
end;
$$;

-- ── The person's own data: delete and export, now with the narratives ─────────────────────────────
-- As 20261213120000_my_cloud_sessions.sql's, and the narratives (also gone with the takes, by cascade).
create or replace function public.brand_delete_my_data() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  delete from public.brand_rater_invites i where i.user_id = caller;
  delete from public.brand_rater_rounds r where r.user_id = caller;
  delete from public.brand_report_narratives n where n.user_id = caller;
  delete from public.brand_test_sessions s where s.user_id = caller;
  delete from public.brand_books b where b.user_id = caller;
  delete from public.brand_interview_turns t where t.user_id = caller;
  delete from public.brand_analyses a where a.user_id = caller;
  delete from public.brand_coach_messages m where m.user_id = caller;
  delete from public.brand_events e where e.user_id = caller;
  delete from public.brand_ai_usage u where u.user_id = caller;
  delete from public.brand_consents c where c.user_id = caller;
  delete from public.brand_profiles p where p.user_id = caller;
  delete from public.my_cloud_sessions c where c.user_id = caller;
  delete from public.my_cloud_unlocks u where u.user_id = caller;
end;
$$;

-- As 20261212140000_brand_rater_rounds.sql's, and `report_narratives`: each narrative with its test, take and level,
-- its words, the model and prompt version that wrote it, and when (oldest first).
create or replace function public.brand_export_my_data() returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  return jsonb_build_object(
    'format', 'xomoni-brand-export',
    'version', 1,
    'exported_at', now(),
    'profile', (
      select jsonb_build_object('goal', p.goal, 'role', p.role, 'career_stage', p.career_stage, 'stage', p.stage,
        'consent_at', p.consent_at, 'consent_version', p.consent_version, 'updated_at', p.updated_at)
      from public.brand_profiles p where p.user_id = caller),
    'consents', coalesce((
      select jsonb_agg(jsonb_build_object('scope', c.scope, 'version', c.version, 'adult', c.adult,
          'given_at', c.given_at, 'ended_at', c.ended_at, 'end_reason', c.end_reason)
        order by c.given_at, c.id)
      from public.brand_consents c where c.user_id = caller), '[]'::jsonb),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'instrument', jsonb_build_object('key', i.key, 'version', i.version, 'kind', i.kind,
            'title', i.definition -> 'title'),
          'level', case when i.schema_version = 2 then s.level end,
          'status', s.status, 'started_at', s.started_at, 'completed_at', s.completed_at,
          'answers', coalesce((
            select jsonb_agg(jsonb_build_object(
                'item_key', a.item_key,
                'text', case when i.schema_version = 2 then public.brand_v2_key_words(i.definition, a.item_key)
                             else (select it -> 'text' from jsonb_array_elements(i.definition -> 'items') it
                                   where it ->> 'key' = a.item_key) end,
                'value', a.value, 'answered_at', a.answered_at)
              order by a.answered_at, a.item_key)
            from public.brand_test_answers a where a.session_id = s.id), '[]'::jsonb),
          'result', (select jsonb_build_object('scores', r.scores, 'computed_at', r.computed_at)
                     from public.brand_test_results r where r.session_id = s.id))
        order by s.started_at, s.id)
      from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
      where s.user_id = caller), '[]'::jsonb),
    'interview', coalesce((
      select jsonb_agg(jsonb_build_object('role', t.role, 'content', t.content, 'created_at', t.created_at)
        order by t.created_at, t.id)
      from public.brand_interview_turns t where t.user_id = caller), '[]'::jsonb),
    'analyses', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'inputs', a.inputs, 'content', a.content,
          'model', a.model, 'prompt_version', a.prompt_version, 'created_at', a.created_at)
        order by a.created_at, a.id)
      from public.brand_analyses a where a.user_id = caller), '[]'::jsonb),
    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', b.id, 'title', b.title, 'current_version_id', b.current_version_id, 'created_at', b.created_at,
          'updated_at', b.updated_at,
          'versions', coalesce((
            select jsonb_agg(jsonb_build_object('id', v.id, 'source', v.source, 'created_at', v.created_at,
                'sections', v.sections)
              order by v.created_at, v.id)
            from public.brand_book_versions v where v.book_id = b.id), '[]'::jsonb))
        order by b.created_at, b.id)
      from public.brand_books b where b.user_id = caller), '[]'::jsonb),
    'coach', coalesce((
      select jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content, 'in_domain', m.in_domain,
          'created_at', m.created_at)
        order by m.created_at, m.id)
      from public.brand_coach_messages m where m.user_id = caller), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'detail', e.detail, 'created_at', e.created_at)
        order by e.created_at, e.id)
      from public.brand_events e where e.user_id = caller), '[]'::jsonb),
    'ai_usage', coalesce((
      select jsonb_agg(jsonb_build_object('purpose', u.purpose, 'model', u.model, 'tokens_in', u.tokens_in,
          'tokens_out', u.tokens_out, 'ms', u.ms, 'ok', u.ok, 'created_at', u.created_at)
        order by u.created_at, u.id)
      from public.brand_ai_usage u where u.user_id = caller), '[]'::jsonb),
    'report_narratives', coalesce((
      select jsonb_agg(jsonb_build_object('test', i.key, 'session_id', n.session_id, 'level', n.level,
          'content', n.content, 'model', n.model, 'prompt_version', n.prompt_version, 'created_at', n.created_at,
          'updated_at', n.updated_at)
        order by n.created_at, n.session_id, n.level)
      from public.brand_report_narratives n
      join public.brand_test_sessions s on s.id = n.session_id
      join public.brand_instruments i on i.id = s.instrument_id
      where n.user_id = caller), '[]'::jsonb),
    'raters', jsonb_build_object(
      'links', public.brand_rater_links(caller),
      'rounds', coalesce((
        select jsonb_agg(jsonb_build_object('opened_at', r.opened_at, 'closed_at', r.closed_at)
          order by r.seq)
        from public.brand_rater_rounds r where r.user_id = caller), '[]'::jsonb),
      'results', public.brand_rater_aggregate(caller)));
end;
$$;
