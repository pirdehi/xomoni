-- Tests v2's consent and safety (#622, ADR-0063): the five tests' own consent, versioned, stored and withdrawable, with
-- the person's age confirmed; a separate, explicit consent for the mood checks and one for each opt-in section (the
-- shadow, the unlived life); the super-admin's audited view of the new takes, which never shows a mood, a private
-- answer or what was written inside an opt-in section; and the person's export and delete covering it all.
--
-- The rules (ADR-0063):
--   - `brand_consents` keeps every consent a person gave, one row each: its scope, the version of the words they read,
--     that they confirmed they are 18 or over, when it was given and when it ended (withdrawn, or renewed by agreeing
--     to a newer version). At most one is active per scope. Scopes: `tests` (the five tests at all), `mood` (the mood
--     checks before and after an opt-in section) and `section:<test>:<section>` (one opt-in section). A person reads
--     their own rows; only the functions below write them.
--   - Each needs the one before it: the brand book's consent (`brand_profiles.consent_at`), then `tests`, then `mood`,
--     then a section's. The database refuses a take of the five tests without `tests`, any answer to them without
--     it, and a section's opt-in, mood checks or answers without `mood` and that section's consent. Which version is
--     current is the website's (`modules/brand/domain/consent-v2.ts`), which asks again when the words change.
--   - Withdrawing deletes what the consent covered, at once: `tests` ends every consent of the five tests and deletes
--     every take of them; `mood` ends every section's consent too and deletes every answer given in an opt-in
--     section (its opt-in, its moods and its answers) in every take; a section's deletes that section's answers.
--   - Nothing records that the support card was shown, or what a mood means: the card is the website's, worked out
--     from the two moods on the page (`answers-v2.ts`'s `supportFor`), and no mental-health inference is stored.
--   - The super-admin's view (`admin_brand_user`, `admin_brand_answers`) shows each take's level and the person's
--     consents, and a take's answers with their words, but withholds every mood, every private written answer and
--     every answer inside an opt-in section: the audit row is written either way.

-- ── The consents ─────────────────────────────────────────────────────────────────────────────────
-- A scope as the website names it: `tests`, `mood`, or `section:<test key>:<section key>` (the contract's patterns).
create function public.brand_consent_scope_ok(scope text) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(scope ~ '^(tests|mood|section:[a-z0-9][a-z0-9-]{0,39}:[a-z0-9][a-z0-9_-]{0,39})$', false)
$$;

create table public.brand_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  scope text not null check (public.brand_consent_scope_ok(scope)),
  version text not null check (version ~ '^[A-Za-z0-9._-]{1,40}$'),
  adult boolean not null check (adult),
  given_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  end_reason text check (end_reason in ('withdrawn', 'renewed')),
  check ((ended_at is null) = (end_reason is null)),
  check (ended_at is null or ended_at >= given_at)
);

create unique index brand_consents_one_active on public.brand_consents (user_id, scope) where ended_at is null;
create index brand_consents_user on public.brand_consents (user_id, given_at desc);

alter table public.brand_consents enable row level security;

create policy "People read their own consents" on public.brand_consents
  for select to authenticated using (user_id = (select auth.uid()));
-- As for the account's other data (ADR-0036): with an authenticator app, only at aal2.
create policy "Accounts with an authenticator app need aal2" on public.brand_consents
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

revoke all on public.brand_consents from anon, authenticated;
grant select on public.brand_consents to authenticated;
-- The maintainer's tools and the browser tests' set-up write as service_role, like every brand table (#539).
grant all on public.brand_consents to service_role;

-- Whether `target` has an active consent of `scope`.
create function public.brand_consent_active(target uuid, scope text) returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.brand_consents c
                 where c.user_id = target and c.scope = brand_consent_active.scope and c.ended_at is null)
$$;

-- Every key of one gated section of a v2 test (`section_key`), or of all of them when it is null, at the advanced
-- level (which asks everything): its own key (the opt-in), its moods, and its parts' questions and rankings.
create function public.brand_v2_gated_keys(definition jsonb, section_key text default null) returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  part jsonb;
  inner_part jsonb;
  keys text[] := array[]::text[];
begin
  for part in select p from jsonb_array_elements(definition -> 'parts') p loop
    continue when part ->> 'kind' <> 'gated' or (section_key is not null and part ->> 'key' <> section_key);
    keys := keys || (part ->> 'key') || (part #>> '{mood,before,key}') || (part #>> '{mood,after,key}');
    for inner_part in select p from jsonb_array_elements(part -> 'parts') p loop
      keys := keys || public.brand_v2_simple_keys(inner_part, part ->> 'level', 'advanced');
    end loop;
  end loop;
  return keys;
end;
$$;

-- Ends `target`'s active consents whose scope is `scope`, or starts with `prefix`, as `reason`.
create function public.brand_end_consents(target uuid, reason text, scope text default null, prefix text default null)
returns void
language sql
set search_path = ''
as $$
  update public.brand_consents c set ended_at = clock_timestamp(), end_reason = reason
  where c.user_id = target and c.ended_at is null
    and (c.scope = brand_end_consents.scope or (prefix is not null and starts_with(c.scope, prefix)))
$$;

revoke execute on function public.brand_consent_scope_ok(text), public.brand_consent_active(uuid, text),
  public.brand_v2_gated_keys(jsonb, text), public.brand_end_consents(uuid, text, text, text)
  from public, anon, authenticated;
-- The table's check calls it with the writer's rights, and service_role writes consents in the browser tests' set-up.
grant execute on function public.brand_consent_scope_ok(text) to service_role;

-- Gives the caller's consent of `scope` to the words of `version`, with their age confirmed (`adult`). The brand
-- book's consent comes first, then `tests`, then `mood`, then a section's, which must be an opt-in section of one of
-- the five tests. Agreeing again to the same version keeps the consent as it is; to another version renews it (the old
-- one ends, `renewed`). At most 60 consents a day. Returns the active consent's id.
create function public.brand_give_consent(scope text, version text, adult boolean) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  parts text[];
  found public.brand_consents;
  given uuid;
begin
  if not public.brand_consent_scope_ok(brand_give_consent.scope) then
    raise exception 'No such consent.' using errcode = '22023', hint = 'bad_scope';
  end if;
  if brand_give_consent.version is null or brand_give_consent.version !~ '^[A-Za-z0-9._-]{1,40}$' then
    raise exception 'Name the version of the words you agreed to.' using errcode = '22023', hint = 'bad_version';
  end if;
  if brand_give_consent.adult is not true then
    raise exception 'The five tests are for people 18 or over.' using errcode = '22023', hint = 'adult_required';
  end if;
  if not exists (select 1 from public.brand_profiles p where p.user_id = caller and p.consent_at is not null) then
    raise exception 'Agree to how your answers are used first.' using errcode = 'P0001', hint = 'consent_required';
  end if;
  if brand_give_consent.scope <> 'tests' and not public.brand_consent_active(caller, 'tests') then
    raise exception 'Agree to the five tests first.' using errcode = 'P0001', hint = 'tests_consent_required';
  end if;
  if starts_with(brand_give_consent.scope, 'section:') then
    if not public.brand_consent_active(caller, 'mood') then
      raise exception 'Agree to the mood checks first.' using errcode = 'P0001', hint = 'mood_consent_required';
    end if;
    parts := string_to_array(brand_give_consent.scope, ':');
    if not exists (
      select 1 from public.brand_instruments i
      where i.key = parts[2] and i.schema_version = 2
        and (i.active or exists (select 1 from public.brand_test_sessions s
                                 where s.instrument_id = i.id and s.user_id = caller))
        and parts[3] = any (public.brand_v2_gated_keys(i.definition, parts[3]))) then
      raise exception 'No such section.' using errcode = 'P0002';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(caller::text || '/consent/' || brand_give_consent.scope, 0));
  select c.* into found from public.brand_consents c
  where c.user_id = caller and c.scope = brand_give_consent.scope and c.ended_at is null;
  if found.id is not null and found.version = brand_give_consent.version then
    return found.id;
  end if;
  if (select count(*) from public.brand_consents c
      where c.user_id = caller and c.given_at > now() - interval '1 day') >= 60 then
    raise exception 'Too many changes today. Try again tomorrow.' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  perform public.brand_end_consents(caller, 'renewed', brand_give_consent.scope);
  insert into public.brand_consents (user_id, scope, version, adult)
  values (caller, brand_give_consent.scope, brand_give_consent.version, true)
  returning id into given;
  return given;
end;
$$;

-- Withdraws the caller's consent of `scope` and deletes what it covered, at once (see the rules above). Returns
-- whether there was one to withdraw; withdrawing again changes nothing.
create function public.brand_withdraw_consent(scope text) returns boolean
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
    delete from public.brand_test_sessions s
    using public.brand_instruments i
    where i.id = s.instrument_id and s.user_id = caller and i.schema_version = 2;
  elsif brand_withdraw_consent.scope = 'mood' then
    perform public.brand_end_consents(caller, 'withdrawn', 'mood', 'section:');
    delete from public.brand_test_answers a
    using public.brand_test_sessions s, public.brand_instruments i
    where a.session_id = s.id and i.id = s.instrument_id and s.user_id = caller and i.schema_version = 2
      and a.item_key = any (public.brand_v2_gated_keys(i.definition));
  else
    parts := string_to_array(brand_withdraw_consent.scope, ':');
    perform public.brand_end_consents(caller, 'withdrawn', brand_withdraw_consent.scope);
    delete from public.brand_test_answers a
    using public.brand_test_sessions s, public.brand_instruments i
    where a.session_id = s.id and i.id = s.instrument_id and s.user_id = caller and i.schema_version = 2
      and i.key = parts[2] and a.item_key = any (public.brand_v2_gated_keys(i.definition, parts[3]));
  end if;
  return true;
end;
$$;

-- The words a person read for one key of a v2 test, as plain JSON: a question's text, a card's name, a slider's two
-- poles, a block's statements, a ranking's part title, a section's opt-in text or a mood question. Never what it
-- scores. Null for a key the test doesn't have.
create function public.brand_v2_key_words(definition jsonb, answer_key text) returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  located jsonb := public.brand_v2_locate(definition, answer_key);
  entry jsonb := located -> 'entry';
begin
  case located ->> 'role'
    when 'gate' then return located #> '{part,gate,text}';
    when 'mood-before' then return located #> '{part,mood,before,text}';
    when 'mood-after' then return located #> '{part,mood,after,text}';
    when 'rank' then return coalesce(located #> '{part,title}', to_jsonb('Ranking'::text));
    when 'item' then
      return coalesce(entry -> 'text', entry -> 'name',
        case when entry ? 'left' then to_jsonb((entry #>> '{left,label}') || ' / ' || (entry #>> '{right,label}')) end,
        case when entry ? 'statements' then (select jsonb_agg(st -> 'text') from jsonb_array_elements(entry -> 'statements') st) end);
    else return null;
  end case;
end;
$$;

-- Why the super-admin doesn't see an answer of a v2 test (ADR-0063): `mood` for a mood check, `section` for anything
-- inside an opt-in section (its opt-in itself is shown), `private` for a private written answer; null when shown.
create function public.brand_v2_withheld(definition jsonb, answer_key text, value jsonb) returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  located jsonb := public.brand_v2_locate(definition, answer_key);
begin
  if located ->> 'role' in ('mood-before', 'mood-after') then
    return 'mood';
  end if;
  if located -> 'gated' is not null and jsonb_typeof(located -> 'gated') = 'object' then
    return 'section';
  end if;
  if jsonb_typeof(value) = 'object' and value -> 'private' = 'true'::jsonb then
    return 'private';
  end if;
  return null;
end;
$$;

revoke execute on function public.brand_v2_key_words(jsonb, text), public.brand_v2_withheld(jsonb, text, jsonb)
  from public, anon, authenticated;

-- Every consent the caller gave, newest first, active or ended, each with the test and the section it is for (their
-- titles from the version of the test the person last took, else the active one).
create function public.brand_my_consents() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', c.id, 'scope', c.scope, 'version', c.version, 'adult', c.adult, 'given_at', c.given_at,
        'ended_at', c.ended_at, 'end_reason', c.end_reason,
        'test_title', t.definition -> 'title',
        'section_title', (select p -> 'title' from jsonb_array_elements(t.definition -> 'parts') p
                          where p ->> 'kind' = 'gated' and p ->> 'key' = split_part(c.scope, ':', 3)))
      order by c.given_at desc, c.id)
    from public.brand_consents c
    left join lateral (
      select i.definition from public.brand_instruments i
      where starts_with(c.scope, 'section:') and i.key = split_part(c.scope, ':', 2) and i.schema_version = 2
      order by exists (select 1 from public.brand_test_sessions s where s.instrument_id = i.id and s.user_id = caller)
        desc, i.active desc, i.version desc
      limit 1) t on true
    where c.user_id = caller), '[]'::jsonb);
end;
$$;

revoke execute on function public.brand_give_consent(text, text, boolean), public.brand_withdraw_consent(text),
  public.brand_my_consents() from public, anon;
grant execute on function public.brand_give_consent(text, text, boolean), public.brand_withdraw_consent(text),
  public.brand_my_consents() to authenticated;

-- ── The consents the five tests need ─────────────────────────────────────────────────────────────
-- Starting one of the five tests: as #617's, after the brand book's consent and the five tests' own.
create or replace function public.brand_start_test_v2(key text) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  instrument public.brand_instruments;
  found_session uuid;
begin
  if not exists (select 1 from public.brand_profiles p where p.user_id = caller and p.consent_at is not null) then
    raise exception 'Agree to how your answers are used first.' using errcode = 'P0001', hint = 'consent_required';
  end if;
  if not public.brand_consent_active(caller, 'tests') then
    raise exception 'Agree to the five tests first.' using errcode = 'P0001', hint = 'tests_consent_required';
  end if;
  select i.* into instrument from public.brand_instruments i
  where i.key = brand_start_test_v2.key and i.active and i.schema_version = 2;
  if instrument.id is null then
    raise exception 'No such test.' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text || '/' || instrument.key, 0));
  select s.id into found_session
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.user_id = caller and i.key = instrument.key and s.status = 'in_progress'
  order by s.started_at desc
  limit 1;
  if found_session is not null then
    return found_session;
  end if;
  insert into public.brand_test_sessions (user_id, instrument_id) values (caller, instrument.id)
  returning id into found_session;
  perform public.brand_log_event(caller, 'test_started', jsonb_build_object(
    'instrument', instrument.key, 'version', instrument.version, 'session_id', found_session, 'level', 'basic'));
  return found_session;
end;
$$;

-- An answer to one of the five tests needs the five tests' consent; a section's opt-in (not a decline), its moods and
-- its answers need the mood checks' consent and the section's. Runs after `brand_test_answers_check` (triggers run in
-- name order), which has checked the answer's shape and its take.
create function public.brand_check_answer_consent() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
  found_schema smallint;
  test_key text;
  definition jsonb;
  located jsonb;
  gated jsonb;
begin
  select s.user_id, i.schema_version, i.key, i.definition into owner, found_schema, test_key, definition
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = new.session_id;
  if found_schema is distinct from 2 then
    return new;
  end if;
  if not public.brand_consent_active(owner, 'tests') then
    raise exception 'Agree to the five tests first.' using errcode = 'P0001', hint = 'tests_consent_required';
  end if;
  located := public.brand_v2_locate(definition, new.item_key);
  gated := case when located ->> 'role' in ('gate', 'mood-before', 'mood-after') then located -> 'part'
                else located -> 'gated' end;
  if gated is null or jsonb_typeof(gated) <> 'object' then
    return new;
  end if;
  if located ->> 'role' = 'gate' and new.value -> 'optIn' is distinct from 'true'::jsonb then
    return new;
  end if;
  if not public.brand_consent_active(owner, 'mood') then
    raise exception 'Agree to the mood checks first.' using errcode = 'P0001', hint = 'mood_consent_required';
  end if;
  if not public.brand_consent_active(owner, 'section:' || test_key || ':' || (gated ->> 'key')) then
    raise exception 'Agree to this section first.' using errcode = 'P0001', hint = 'section_consent_required';
  end if;
  return new;
end;
$$;

revoke execute on function public.brand_check_answer_consent() from public, anon, authenticated;

create trigger brand_test_answers_consent before insert or update on public.brand_test_answers
  for each row execute function public.brand_check_answer_consent();

-- ── The person's own data: delete and download, now with the five tests ──────────────────────────
-- As before (#547, and #619's: the person's rater links with their answers), and every consent the person gave. The
-- five tests' takes are tests like the others.
create or replace function public.brand_delete_my_data() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  delete from public.brand_rater_invites i where i.user_id = caller;
  delete from public.brand_test_sessions s where s.user_id = caller;
  delete from public.brand_books b where b.user_id = caller;
  delete from public.brand_interview_turns t where t.user_id = caller;
  delete from public.brand_analyses a where a.user_id = caller;
  delete from public.brand_coach_messages m where m.user_id = caller;
  delete from public.brand_events e where e.user_id = caller;
  delete from public.brand_ai_usage u where u.user_id = caller;
  delete from public.brand_consents c where c.user_id = caller;
  delete from public.brand_profiles p where p.user_id = caller;
end;
$$;

-- As before (#547, and #619's `raters`: the person's links with their states and what their raters said, pooled, never
-- one rater's answer; not `stable`, since the pooled comments are shuffled on every read), and the five tests: each
-- take with its level (null for one of the four first tests) and the words of every key answered (a question, a card,
-- a slider's poles, a block's statements, a section's opt-in or a mood question; never what it scores), every mood
-- and private answer included, since they are the person's own; and `consents`, every consent given, with its
-- version, its age confirmation and when it began and ended.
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
    'raters', jsonb_build_object(
      'links', public.brand_rater_links(caller),
      'results', public.brand_rater_aggregate(caller)));
end;
$$;

-- ── The super-admin's view (ADR-0050, ADR-0063) ──────────────────────────────────────────────────
-- One person's brand, as before (#545), and each test's level (null for one of the four first tests) and every consent the
-- person gave, active or ended. Audited as before.
create or replace function public.admin_brand_user(target uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not coalesce(public.is_superadmin() and public.mfa_satisfied(), false) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'created_at', u.created_at,
    'stage', coalesce(p.stage, 'signed_up'),
    'profile', case when p.user_id is null then null else jsonb_build_object(
      'goal', p.goal, 'role', p.role, 'career_stage', p.career_stage, 'stage', p.stage, 'consent_at', p.consent_at,
      'consent_version', p.consent_version, 'updated_at', p.updated_at) end,
    'consents', coalesce((
      select jsonb_agg(jsonb_build_object('scope', c.scope, 'version', c.version, 'adult', c.adult,
          'given_at', c.given_at, 'ended_at', c.ended_at, 'end_reason', c.end_reason)
        order by c.given_at desc, c.id)
      from public.brand_consents c where c.user_id = u.id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'detail', e.detail, 'created_at', e.created_at)
        order by e.created_at desc, e.id desc)
      from (select * from public.brand_events e where e.user_id = u.id
            order by e.created_at desc, e.id desc limit 500) e), '[]'::jsonb),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id,
          'instrument', jsonb_build_object('key', i.key, 'version', i.version, 'kind', i.kind,
            'title', i.definition -> 'title'),
          'level', case when i.schema_version = 2 then s.level end,
          'status', s.status, 'started_at', s.started_at, 'completed_at', s.completed_at,
          'answers', (select count(*)::integer from public.brand_test_answers a where a.session_id = s.id),
          'scores', r.scores, 'computed_at', r.computed_at)
        order by s.started_at desc, s.id)
      from public.brand_test_sessions s
      join public.brand_instruments i on i.id = s.instrument_id
      left join public.brand_test_results r on r.session_id = s.id
      where s.user_id = u.id), '[]'::jsonb),
    'interview', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'role', t.role, 'content', t.content, 'created_at', t.created_at)
        order by t.created_at, t.id)
      from public.brand_interview_turns t where t.user_id = u.id), '[]'::jsonb),
    'analyses', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'inputs', a.inputs, 'content', a.content,
          'model', a.model, 'prompt_version', a.prompt_version, 'created_at', a.created_at)
        order by a.created_at desc, a.id)
      from public.brand_analyses a where a.user_id = u.id), '[]'::jsonb),
    'coach', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'content', m.content, 'in_domain', m.in_domain,
          'created_at', m.created_at)
        order by m.created_at, m.id)
      from public.brand_coach_messages m where m.user_id = u.id), '[]'::jsonb),
    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', b.id, 'title', b.title, 'created_at', b.created_at, 'updated_at', b.updated_at,
          'current', (
            select jsonb_build_object('id', v.id, 'source', v.source, 'created_at', v.created_at, 'sections', v.sections)
            from public.brand_book_versions v where v.id = b.current_version_id),
          'versions', coalesce((
            select jsonb_agg(jsonb_build_object('id', v.id, 'source', v.source, 'created_at', v.created_at)
              order by v.created_at desc, v.id)
            from public.brand_book_versions v where v.book_id = b.id), '[]'::jsonb),
          'jobs', coalesce((
            select jsonb_agg(jsonb_build_object('section_key', j.section_key, 'status', j.status,
                'attempts', j.attempts, 'error', j.error, 'updated_at', j.updated_at)
              order by array_position(public.brand_book_section_keys(), j.section_key))
            from public.brand_book_sections_jobs j where j.book_id = b.id), '[]'::jsonb))
        order by b.created_at desc, b.id)
      from public.brand_books b where b.user_id = u.id), '[]'::jsonb),
    'ai_usage', (
      select jsonb_build_object(
        'calls', count(*)::integer,
        'failed', (count(*) filter (where not x.ok))::integer,
        'today', (count(*) filter (
          where x.created_at >= (now() at time zone 'utc')::date::timestamp at time zone 'utc'))::integer,
        'tokens_in', coalesce(sum(x.tokens_in), 0)::bigint,
        'tokens_out', coalesce(sum(x.tokens_out), 0)::bigint,
        'last_at', max(x.created_at))
      from public.brand_ai_usage x where x.user_id = u.id))
  into result
  from auth.users u
  left join public.brand_profiles p on p.user_id = u.id
  where u.id = admin_brand_user.target;

  insert into public.admin_audit (actor, action, target)
  values ((select auth.uid()), 'view_brand', admin_brand_user.target);
  return result;
end;
$$;

-- One test's answers, on demand, as before (#545) for the four first tests. For one of the five, the take's level
-- and each answer with the words the person read, in the order the test asks them, but never a mood, a private
-- written answer or anything inside an opt-in section: those say only that they are withheld and why
-- (`brand_v2_withheld`). Null when there is no such test; the view is audited either way, against the test's owner.
create or replace function public.admin_brand_answers(session_id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_owner uuid;
  found_schema smallint;
  result jsonb;
begin
  if not coalesce(public.is_superadmin() and public.mfa_satisfied(), false) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  select s.user_id, i.schema_version into session_owner, found_schema
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = admin_brand_answers.session_id;

  if found_schema = 2 then
    select jsonb_build_object(
      'session', jsonb_build_object('id', s.id, 'user_id', s.user_id, 'status', s.status, 'level', s.level,
        'started_at', s.started_at, 'completed_at', s.completed_at),
      'instrument', jsonb_build_object('key', i.key, 'version', i.version, 'kind', i.kind,
        'title', i.definition -> 'title'),
      'answers', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'item_key', a.item_key, 'text', public.brand_v2_key_words(i.definition, a.item_key),
            'value', case when w.reason is null then a.value end, 'withheld', w.reason,
            'answered_at', a.answered_at))
          order by array_position(public.brand_v2_level_keys(i.definition, 'advanced'), a.item_key) nulls last,
            a.item_key)
        from public.brand_test_answers a
        cross join lateral (select public.brand_v2_withheld(i.definition, a.item_key, a.value) as reason) w
        where a.session_id = s.id), '[]'::jsonb))
    into result
    from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
    where s.id = admin_brand_answers.session_id;
  elsif found_schema is not null then
    select jsonb_build_object(
      'session', jsonb_build_object('id', s.id, 'user_id', s.user_id, 'status', s.status, 'started_at', s.started_at,
        'completed_at', s.completed_at),
      'instrument', jsonb_build_object('key', i.key, 'version', i.version, 'kind', i.kind,
        'title', i.definition -> 'title'),
      'answers', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'item_key', a.item_key, 'text', it.item -> 'text', 'dimension', it.item -> 'dimension',
            'reverse', it.item -> 'reverse', 'value', a.value, 'answered_at', a.answered_at))
          order by it.place nulls last, a.item_key)
        from public.brand_test_answers a
        left join lateral (
          select x.item, x.place from jsonb_array_elements(i.definition -> 'items') with ordinality as x (item, place)
          where x.item ->> 'key' = a.item_key) it on true
        where a.session_id = s.id), '[]'::jsonb))
    into result
    from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
    where s.id = admin_brand_answers.session_id;
  end if;

  insert into public.admin_audit (actor, action, target, detail)
  values ((select auth.uid()), 'view_brand_answers', session_owner,
    jsonb_build_object('session_id', admin_brand_answers.session_id));
  return result;
end;
$$;
